import { prisma } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { CreateBookingInput } from './bookings.schemas.js';
import { StallStatus, BookingStatus, PaymentStatus, BookingPaymentStatus, BookingSource, PaymentMode, Payment } from '@prisma/client';
import { Prisma, Stall } from '@prisma/client';
import { AuthenticatedRequest } from '../../middlewares/auth.js';
import { razorpay } from '../../config/razorpay.js';
import { env } from '../../config/env.js';
import { normalizePagination } from '../../utils/pagination.js';
import { generateReference } from '../../utils/reference.js';
import { updateBookingPaymentReminder } from '../../services/paymentReminder.service.js'
import { PaymentNotificationService } from '../../services/paymentNotification.service.js';
import { formatDateDMY } from '../../utils/dateHelper.js';
import { extractRazorpayPaymentDetails } from '../../utils/razorpayDetails.js';
import { canStaffAccessBooking } from '../../config/permissions.js';
import { generateNextInvoiceNumber } from '../../utils/invoiceNumber.js';
import { claimPendingInitialCredentials } from '../../utils/initialCredentials.js';
export class BookingsService {
  /**
   * CREATE BOOKING WITH STRICT CONCURRENCY & AUTHORITATIVE SERVER PRICING
   */

  /*
  Booking Calculation 
  */
  private static async claimStallsForOfflineBooking(
    tx: Prisma.TransactionClient,
    input: CreateBookingInput,
    user: AuthenticatedRequest['user'],
    companyId: string,
    exhibitionId: string,
    bookingUserId: string | null
  ): Promise<void> {
    const allowedRoles = ['ADMIN', 'SUPERADMIN', 'STAFF'];

    const canBookBlockedStalls = allowedRoles.includes(
      user?.role ?? ''
    );

    // 1. Re-fetch the latest stall data inside the transaction.
    const currentStalls = await tx.stall.findMany({
      where: {
        id: {
          in: input.stallIds,
        },
      },
      include: {
        floorPlan: true,
      },
    });

    if (currentStalls.length !== input.stallIds.length) {
      throw ApiError.notFound(
        'One or more selected stalls no longer exist.'
      );
    }

    // 2. Verify every stall belongs to the selected exhibition.
    for (const stall of currentStalls) {
      if (stall.floorPlan.exhibitionId !== exhibitionId) {
        throw ApiError.badRequest(
          `Stall ${stall.id} does not belong to the selected exhibition.`
        );
      }
    }

    // 3. Get users belonging to the selected company.
    const companyUsers = await tx.user.findMany({
      where: {
        companyId,
      },
      select: {
        id: true,
      },
    });

    // 4. Determine whose active holds can be reused.
    const holdOwnerIds = [
      ...new Set([
        ...(user?.userId ? [user.userId] : []),
        ...(bookingUserId ? [bookingUserId] : []),
        ...companyUsers.map((companyUser) => companyUser.id),
      ]),
    ];

    const holdStatuses = [
      StallStatus.TEMPORARILY_HELD,
      StallStatus.PAYMENT_PENDING,
    ];

    const now = new Date();

    // 5. Validate the current stall statuses.
    for (const stall of currentStalls) {
      const isAvailable =
        stall.status === StallStatus.AVAILABLE;

      const isBlocked =
        stall.status === StallStatus.BLOCKED;

      const isHeld =
        holdStatuses.includes(
          stall.status as (typeof holdStatuses)[number]
        );

      const isHeldBySameUserOrCompany =
        isHeld &&
        !!stall.heldByUserId &&
        holdOwnerIds.includes(stall.heldByUserId);

      const isExpiredHold =
        isHeld &&
        !!stall.heldUntil &&
        stall.heldUntil.getTime() <= now.getTime();

      if (
        isAvailable ||
        isHeldBySameUserOrCompany ||
        isExpiredHold ||
        (isBlocked && canBookBlockedStalls)
      ) {
        continue;
      }

      throw ApiError.conflict(
        `Stall ${stall.name || stall.stallNumber || stall.id} is no longer available for booking.`
      );
    }

    // 6. Atomically claim the stalls.
    // The WHERE condition is essential for concurrency protection.
    const allowedStatuses: Prisma.StallWhereInput[] = [
      {
        status: StallStatus.AVAILABLE,
      },
    ];

    if (holdOwnerIds.length > 0) {
      allowedStatuses.push({
        status: {
          in: holdStatuses,
        },
        heldByUserId: {
          in: holdOwnerIds,
        },
      });
    }

    allowedStatuses.push({
      status: {
        in: holdStatuses,
      },
      heldUntil: {
        lte: now,
      },
    });

    if (canBookBlockedStalls) {
      allowedStatuses.push({
        status: StallStatus.BLOCKED,
      });
    }

    const stallUpdate = await tx.stall.updateMany({
      where: {
        id: {
          in: input.stallIds,
        },
        floorPlan: {
          exhibitionId,
        },
        OR: allowedStatuses,
      },
      data: {
        status: StallStatus.BOOKING_IN_PROGRESS,
        heldUntil: null,
        heldByUserId: null,
      },
    });

    // 7. If even one stall could not be claimed,
    // abort and roll back the complete transaction.
    if (stallUpdate.count !== input.stallIds.length) {
      throw ApiError.conflict(
        'The selected stall is not available for booking. Please refresh the floor plan and choose an another stall.'
      );
    }
  }
  public static async createInvoice(
    tx: Prisma.TransactionClient,
    booking: any,
    payment: Payment,
    paymentAmount: Prisma.Decimal
  ) {
    const { financialYear, invoiceNumber } = await generateNextInvoiceNumber(tx);

    const isFullPayment = paymentAmount.equals(new Prisma.Decimal(booking.grandTotal.toString()));

    // 1. Full Payment na direct-ah booking-oda exact values edukkurom (No paise mismatch)
    // 2. Partial Payment na nearest rupee-ku round-off pannurom
    const totalAmount = isFullPayment
      ? new Prisma.Decimal(booking.totalAmount.toString())
      : new Prisma.Decimal(Math.round(paymentAmount.div(new Prisma.Decimal(1.18)).toNumber()));

    const taxAmount = paymentAmount.minus(totalAmount);

    return await tx.invoice.create({
      data: {
        invoiceNumber,
        financialYear,
        bookingId: booking.id,
        paymentId: payment.id,
        companyId: booking.companyId,
        totalAmount,
        taxAmount,
        grandTotal: paymentAmount,
        status: 'PAID',
      },
    });
  }

  public static async createReceipt(
    tx: Prisma.TransactionClient,
    booking: any,
    payment: Payment,
    paymentAmount: Prisma.Decimal
  ) {

    // const isFullPayment = paymentAmount.equals(new Prisma.Decimal(booking.grandTotal.toString()));

    // // 1. Full Payment na direct-ah booking-oda exact values edukkurom (No paise mismatch)
    // // 2. Partial Payment na nearest rupee-ku round-off pannurom
    // const totalAmount = isFullPayment
    //   ? new Prisma.Decimal(booking.totalAmount.toString())
    //   : new Prisma.Decimal(Math.round(paymentAmount.div(new Prisma.Decimal(1.18)).toNumber()));

    // const taxAmount = paymentAmount.minus(totalAmount);
    // Why are we setting `taxAmount` to `0` here? Previously, we stored the total amount and tax amount separately. But now, we need to store the actual payment amount, including GST, which is sent from the frontend.

    return await tx.receipt.create({
      data: {

        bookingId: booking.id,
        paymentId: payment.id,
        totalAmount:paymentAmount,
        taxAmount:0,
        grandTotal: paymentAmount,
      },
      include: {
        booking: true,
        payment: true,
      },
    });
  }

  static async createCashBooking(
    user: AuthenticatedRequest['user'],
    input: CreateBookingInput,
    context: {
      exhibition: Awaited<
        ReturnType<typeof BookingsService.validateExhibitionBookingWindow>
      >;
      company: NonNullable<
        Awaited<ReturnType<typeof prisma.company.findUnique>>
      >;
      stalls: Awaited<ReturnType<typeof prisma.stall.findMany>>;
      result: Awaited<ReturnType<typeof BookingsService.calculate>>;
      bookingUserId: string | null;
      bookedByUserId: string | null;
      bookingSource: BookingSource;
      snapshotContactPerson: string;
      snapshotContactEmail: string | null;
      snapshotContactPhone: string | null;

      snapshotBillingName: string;
      snapshotBillingGst: string | null;
      snapshotBillingPan: string | null;
      snapshotBillingAddress: string;
      snapshotBillingCity: string;
      snapshotBillingState: string;
      snapshotBillingPinCode: string;
      snapshotBillingCountry: string;

      nextPaymentDate: Date | null;
    }
  ) {
    // 1. Server-side role validation
    const allowedRoles = ['ADMIN', 'SUPERADMIN', 'STAFF'];

    if (!user || !allowedRoles.includes(user.role)) {
      throw ApiError.forbidden(
        'Only Admin, SuperAdmin, and Staff can create cash bookings.'
      );
    }

    const {
      exhibition,
      company,
      stalls,
      result,
      bookingUserId,
      bookedByUserId,
      bookingSource,
      snapshotContactPerson,
      snapshotContactEmail,
      snapshotContactPhone,
      snapshotBillingName,
      snapshotBillingGst,
      snapshotBillingPan,
      snapshotBillingAddress,
      snapshotBillingCity,
      snapshotBillingState,
      snapshotBillingPinCode,
      snapshotBillingCountry,
      nextPaymentDate,
    } = context;

    // 2. Calculate received amount and remaining balance
    const grandTotal = new Prisma.Decimal(
      result.grandTotal.toString()
    );

    const paidAmount = new Prisma.Decimal(
      result.payableAmount.toString()
    );


    if (paidAmount.lte(0) || paidAmount.gt(grandTotal)) {
      throw ApiError.badRequest(
        'Invalid cash payment amount.'
      );
    }

    const balanceAmount = grandTotal.minus(paidAmount);
    const isFullyPaid = balanceAmount.isZero();

    // 3. Generate booking reference
    const currentYear = new Date().getFullYear();

    const bookingReference = `BKG-${currentYear}-${crypto
      .randomUUID()
      .replace(/-/g, '')
      .substring(0, 10)
      .toUpperCase()}`;


    // 4. Create booking, payment, and update stalls atomically
    const resultCash = await prisma.$transaction(
      async (tx) => {
        // Step A: Mark stalls as being processed.
        // If any later database operation fails, the transaction rolls back.
        // Step A: Atomically claim stalls before creating the booking.
        await this.claimStallsForOfflineBooking(
          tx,
          input,
          user,
          company.id,
          exhibition.id,
          bookingUserId
        );

        // Step B: Create booking initially as INITIATED
        const booking = await tx.booking.create({
          data: {
            bookingReference,
            companyId: company.id,
            exhibitionId: exhibition.id,
            userId: bookingUserId,
            paymentStatus: BookingPaymentStatus.UNPAID,
            contactPerson: snapshotContactPerson,
            contactEmail: snapshotContactEmail,
            contactPhone: snapshotContactPhone,
            bookedByUserId: bookedByUserId,
            bookingSource: bookingSource,
            billingName: snapshotBillingName,
            billingGst: snapshotBillingGst,
            billingPan: snapshotBillingPan,
            billingAddress: snapshotBillingAddress,
            billingCity: snapshotBillingCity,
            billingState: snapshotBillingState,
            billingPinCode: snapshotBillingPinCode,
            billingCountry: snapshotBillingCountry,

            status: BookingStatus.INITIATED,

            totalAmount: result.basePrice,
            taxAmount: result.bookingTaxAmount,
            grandTotal,
            paidAmount: new Prisma.Decimal(0),
            balanceAmount: grandTotal,

            discountAmount: result.discountAmount,
            discountType: input.discountType,


            stalls: {
              create: stalls.map((stall) => ({
                stallId: stall.id,
                price: new Prisma.Decimal(
                  stall.price.toString()
                ),
              })),
            },
          },
        });

        const userSpcode = user?.spcode ||
          (user?.userId
            ? (
              await tx.user.findUnique({
                where: { id: user.userId },
                select: { spcode: true },
              })
            )?.spcode
            : null);

        const attributionTag = userSpcode
          ? ` [${userSpcode}]`
          : user?.userId
            ? ` [ID:${user.userId.slice(-6)}]`
            : '';

        const paymentMethod = `CASH${attributionTag}`;
        const paymentProvider = user?.role === 'STAFF' ? 'OFFLINE_STAFF' : 'OFFLINE_ADMIN';
        // Step C: Record the cash payment as SUCCESS
        const paymentReference = generateReference(
          'PAY',
          10,
          false
        );


        const payment = await tx.payment.create({
          data: {
            paymentReference,
            bookingId: booking.id,
            amount: paidAmount,
            currency: 'INR',
            status: PaymentStatus.SUCCESS,
            provider: paymentProvider,
            paymentMode: PaymentMode.CASH,
            paymentMethod: paymentMethod,
            paidAt: new Date(),
            nextPaymentDate,
            installmentType: isFullyPaid ? "FULL_PAID" : `PARTIAL_PAID|DUE${formatDateDMY(nextPaymentDate)}`,
            referenceNote: input.referenceNote || null,
          },
        });

        const receipt = await this.createReceipt(
          tx,
          booking,
          payment,
          paidAmount
        );

        // Generate invoice ONLY when full payment is completed
        const invoice = isFullyPaid
          ? await this.createInvoice(tx, booking, payment, grandTotal)
          : null;


        // Step D: Update booking based on the actual balance
        const updatedBooking = await tx.booking.update({
          where: {
            id: booking.id,
          },
          data: {
            status: isFullyPaid
              ? BookingStatus.CONFIRMED
              : BookingStatus.PENDING_PAYMENT,
            paymentStatus: isFullyPaid ? BookingPaymentStatus.PAID_FULL : BookingPaymentStatus.PARTIALLY_PAID,
            paidAmount,
            balanceAmount,

            // IMPORTANT:
            // Set paymentStatus using the correct enum value
            // from your Prisma schema for full/partial payment.
          },
          include: {
            stalls: {
              include: {
                stall: true,
              },
            },
            exhibition: true,
            company: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        });

        // Step E: Update stall status according to payment balance

        const finalStallUpdate = await tx.stall.updateMany({
          where: {
            id: {
              in: input.stallIds,
            },
            status: StallStatus.BOOKING_IN_PROGRESS,
          },
          data: {
            status: StallStatus.BOOKED_CONFIRMED,
            heldUntil: null,
            heldByUserId: null,
          },
        });

        if (finalStallUpdate.count !== input.stallIds.length) {
          throw ApiError.conflict(
            'Unable to finalize all selected stalls. Please try again.'
          );
        }

        // Step F: Schedule or update the payment reminder
        try {
          await updateBookingPaymentReminder(
            tx,
            updatedBooking.id,
            payment.id,
            isFullyPaid
              ? null
              : (payment.nextPaymentDate ??
                new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
            updatedBooking.balanceAmount
          );
        } catch (reminderErr: unknown) {
          const message =
            reminderErr instanceof Error
              ? reminderErr.message
              : String(reminderErr);

          console.warn(
            'Payment reminder scheduling warning (non-fatal):',
            message
          );
        }

        // Step F: Return the saved booking and payment details
        const initialCredentials = await claimPendingInitialCredentials(tx, updatedBooking);

        return {
          ...updatedBooking,

          bookingId: updatedBooking.id,
          paymentId: payment.id,

          data: {
            bookingId: updatedBooking.id,
            bookingReference: updatedBooking.bookingReference,
            paymentId: payment.id,
            paymentStatus: 'SUCCESS',
            bookingStatus: updatedBooking.status,
            paidAmount: paidAmount.toString(),
            balanceAmount: balanceAmount.toString(),
          },

          // Data required for email and WhatsApp
          emailData: {
            booking: updatedBooking,
            payment,
            invoice,
            receipt,
            // Amount received in this transaction only
            paymentAmount: payment.amount,

            // Remaining balance after this payment
            finalBalance: balanceAmount,

            // Cumulative amount paid after this payment
            newPaidAmount: paidAmount,

            // Whether this is the first payment
            isInitialPayment: true,
            initialCredentials,
          },
        };
      },
      {
        timeout: 15000,
      }
    );

    // Send email/WhatsApp notifications after transaction commit
    // Send notifications after transaction commit
    if (resultCash.emailData) {
      void PaymentNotificationService
        .sendPaymentEmails(resultCash.emailData)
        .catch((err: unknown) => {
          console.error('Cash payment email failed:', err);
        });
    }

    // Return response data to the frontend
    return {
      success: true,
      message: resultCash.data.balanceAmount === '0'
        ? 'Payment successful. Booking confirmed.'
        : 'Cash payment recorded successfully. Remaining balance is pending.',

      data: {
        paymentId: resultCash.paymentId,
        paymentReference: resultCash.emailData.payment.paymentReference,
        paymentStatus: 'SUCCESS',
        paymentMethod: 'CASH',

        bookingId: resultCash.bookingId,
        bookingReference: resultCash.bookingReference,
        bookingStatus: resultCash.status,

        paidAmount: resultCash.data.paidAmount,
        balanceAmount: resultCash.data.balanceAmount,

        paidAt: resultCash.emailData.payment.paidAt,
      },
    };
  }

  static async createChequeBooking(
    user: AuthenticatedRequest['user'],
    input: CreateBookingInput,
    context: {
      exhibition: Awaited<
        ReturnType<typeof BookingsService.validateExhibitionBookingWindow>
      >;

      company: NonNullable<
        Awaited<ReturnType<typeof prisma.company.findUnique>>
      >;

      stalls: Awaited<ReturnType<typeof prisma.stall.findMany>>;

      result: Awaited<ReturnType<typeof BookingsService.calculate>>;

      bookingUserId: string | null;
      bookedByUserId: string | null;
      bookingSource: BookingSource;
      snapshotContactPerson: string;
      snapshotContactEmail: string | null;
      snapshotContactPhone: string | null;

      snapshotBillingName: string;
      snapshotBillingGst: string | null;
      snapshotBillingPan: string | null;
      snapshotBillingAddress: string;
      snapshotBillingCity: string;
      snapshotBillingState: string;
      snapshotBillingPinCode: string;
      snapshotBillingCountry: string;

      nextPaymentDate: Date | null;
      isPartialPayment: boolean
    }
  ) {
    // Step 1: Validate user role
    const allowedRoles = ['ADMIN', 'SUPERADMIN', 'STAFF'];

    if (!user || !allowedRoles.includes(user.role)) {
      throw ApiError.forbidden(
        'Only Admin, SuperAdmin, and Staff can create cheque bookings.'
      );
    }

    // Step 2: Extract context
    const {
      exhibition,
      company,
      stalls,
      result,
      bookingUserId,
      bookedByUserId,
      bookingSource,
      snapshotContactPerson,
      snapshotContactEmail,
      snapshotContactPhone,

      snapshotBillingName,
      snapshotBillingGst,
      snapshotBillingPan,
      snapshotBillingAddress,
      snapshotBillingCity,
      snapshotBillingState,
      snapshotBillingPinCode,
      snapshotBillingCountry,
      nextPaymentDate,
      isPartialPayment
    } = context;

    // Step 3: Calculate booking and cheque amounts
    const grandTotal = new Prisma.Decimal(
      result.grandTotal.toString()
    );

    const chequeAmount = new Prisma.Decimal(
      result.payableAmount.toString()
    );

    if (
      grandTotal.lte(0) ||
      chequeAmount.lte(0) ||
      chequeAmount.gt(grandTotal)
    ) {
      throw ApiError.badRequest(
        'Invalid cheque payment amount.'
      );
    }

    // IMPORTANT:
    // Cheque is not verified yet.
    // Therefore, do not consider the cheque amount as paid.
    const paidAmount = new Prisma.Decimal(0);

    const balanceAmount = grandTotal;

    // Step 4: Generate booking reference
    const currentYear = new Date().getFullYear();

    const bookingReference = `BKG-${currentYear}-${crypto
      .randomUUID()
      .replace(/-/g, '')
      .substring(0, 10)
      .toUpperCase()}`;

    // Step 5: Create booking and pending cheque payment
    const resultCheque = await prisma.$transaction(
      async (tx) => {
        // Step 5A: Validate that all requested stalls are available.
        // If any later database operation fails, the transaction rolls back.
        // Step 5A: Atomically claim stalls before creating the booking.
        await this.claimStallsForOfflineBooking(
          tx,
          input,
          user,
          company.id,
          exhibition.id,
          bookingUserId
        );

        // Step 5B: Create booking.
        // Booking remains pending until cheque verification.
        const booking = await tx.booking.create({
          data: {
            bookingReference,

            companyId: company.id,
            exhibitionId: exhibition.id,
            userId: bookingUserId,
            bookedByUserId: bookedByUserId,
            bookingSource: bookingSource,
            contactPerson: snapshotContactPerson,
            contactEmail: snapshotContactEmail,
            contactPhone: snapshotContactPhone,

            billingName: snapshotBillingName,
            billingGst: snapshotBillingGst,
            billingPan: snapshotBillingPan,
            billingAddress: snapshotBillingAddress,
            billingCity: snapshotBillingCity,
            billingState: snapshotBillingState,
            billingPinCode: snapshotBillingPinCode,
            billingCountry: snapshotBillingCountry,

            status: BookingStatus.PENDING_CHEQUE_VERIFICATION,

            // No verified payment has been received yet.
            paymentStatus: BookingPaymentStatus.UNPAID,

            totalAmount: result.basePrice,
            taxAmount: result.bookingTaxAmount,
            grandTotal,

            paidAmount,
            balanceAmount,

            discountAmount: result.discountAmount,
            discountType: input.discountType,

            stalls: {
              create: stalls.map((stall) => ({
                stallId: stall.id,
                price: new Prisma.Decimal(
                  stall.price.toString()
                ),
              })),
            },

          },
          include: {
            company: {
              include: {
                users: true,
              },
            },
            exhibition: {
              include: {
                createdBy: true,
              },
            },
            stalls: {
              include: {
                stall: true,
              },
            },
          },
        });

        // Step 5C: Create cheque payment as PENDING.
        const paymentReference = generateReference(
          'PAY',
          10,
          false
        );

        const userSpcode = user?.spcode ||
          (user?.userId
            ? (
              await tx.user.findUnique({
                where: { id: user.userId },
                select: { spcode: true },
              })
            )?.spcode
            : null);

        const attributionTag = userSpcode
          ? ` [${userSpcode}]`
          : user?.userId
            ? ` [ID:${user.userId.slice(-6)}]`
            : '';
        const paymentMethod = `CHEQUE${attributionTag}`;
        const paymentProvider = user?.role === 'STAFF' ? 'OFFLINE_STAFF' : 'OFFLINE_ADMIN';
        const chequeDetails = input.chequeDetails;

        if (!chequeDetails) {
          throw ApiError.badRequest(
            'Cheque details are required for cheque payments.'
          );
        }

        const payment = await tx.payment.create({
          data: {
            paymentReference,
            bookingId: booking.id,
            // Amount written on the cheque
            amount: chequeAmount,

            currency: 'INR',

            // Awaiting cheque verification
            status: PaymentStatus.PENDING,

            provider: paymentProvider,
            paymentMethod: paymentMethod,
            paymentMode: PaymentMode.CHEQUE,

            // Save cheque details
            chequeNumber: chequeDetails.chequeNumber,
            bankName: chequeDetails.bankName,
            chequeDate: new Date(
              `${chequeDetails.chequeDate}T00:00:00.000Z`
            ),
            referenceNote: input.referenceNote || null,
            installmentType: "Cheque Pending",
            // Reminder date
            nextPaymentDate,
          },
        });

        // Step 5F: Reserve stalls.
        // Booking is pending verification, but the stalls are reserved.
        const finalStallUpdate = await tx.stall.updateMany({
          where: {
            id: {
              in: input.stallIds,
            },
            status: StallStatus.BOOKING_IN_PROGRESS,
          },
          data: {
            status: StallStatus.BOOKED_CONFIRMED,
            heldUntil: null,
            heldByUserId: null,
          },
        });

        if (finalStallUpdate.count !== input.stallIds.length) {
          throw ApiError.conflict(
            'Unable to reserve all selected stalls. Please try again.'
          );
        }

        // Step 5G: Create or update payment reminder.
        // Step 5G: Create or update payment reminder.
        // Use the supplied date or default to 15 days from now.
        //  If the user selects the full payment option for a cheque transaction, the booking balance will be equal to the grand total. In that case, we should not create a payment reminder. We only need to create a payment reminder when the user selects the partial payment option.
        if (isPartialPayment) {
          try {
            await updateBookingPaymentReminder(
              tx,
              booking.id,
              payment.id,
              (payment.nextPaymentDate ??
                new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
              booking.balanceAmount
            );
          } catch (reminderErr: unknown) {
            const message =
              reminderErr instanceof Error
                ? reminderErr.message
                : String(reminderErr);

            console.warn(
              'Payment reminder scheduling warning (non-fatal):',
              message
            );
          }
        }

        // Step 5H: Return booking and payment details.
        return {
          booking: booking,
          payment,

          data: {
            bookingId: booking.id,
            bookingReference: booking.bookingReference,

            paymentId: payment.id,
            paymentReference: payment.paymentReference,

            paymentStatus: 'PENDING',
            paymentMethod: 'CHEQUE',

            bookingStatus: booking.status,

            chequeAmount: chequeAmount.toString(),
            paidAmount: paidAmount.toString(),
            balanceAmount: balanceAmount.toString(),

            paidAt: null,
          },
          // Data required for email and WhatsApp
          emailData: {
            booking,
            payment,
            invoice: null,
            receipt: null,

            // Actual cheque amount, not verified paid amount
            paymentAmount: booking.paidAmount,

            // Balance remains unchanged until cheque approval
            finalBalance: balanceAmount,

          },
        };
      },
      {
        timeout: 15000,
      }
    );

    // Step 6: Send cheque pending approval notifications
    if (resultCheque.emailData) {
      setImmediate(() => {
        void PaymentNotificationService
          .sendPaymentEmails(resultCheque.emailData)
          .catch((err: unknown) => {
            console.error(
              'Cheque pending notification failed:',
              err
            );
          });
      });
    }

    // Step 7: Return response to frontend
    return {
      success: true,
      message:
        'Cheque submitted successfully. Awaiting verification.',
      data: resultCheque.data,
    };

  }
  static async createNeftBooking (
    user: AuthenticatedRequest['user'],
    input: CreateBookingInput,
    context: {
      exhibition: Awaited<
        ReturnType<typeof BookingsService.validateExhibitionBookingWindow>
      >;

      company: NonNullable<
        Awaited<ReturnType<typeof prisma.company.findUnique>>
      >;

      stalls: Awaited<ReturnType<typeof prisma.stall.findMany>>;

      result: Awaited<ReturnType<typeof BookingsService.calculate>>;

      bookingUserId: string | null;
      bookedByUserId: string | null;
      bookingSource: BookingSource;
      snapshotContactPerson: string;
      snapshotContactEmail: string | null;
      snapshotContactPhone: string | null;

      snapshotBillingName: string;
      snapshotBillingGst: string | null;
      snapshotBillingPan: string | null;
      snapshotBillingAddress: string;
      snapshotBillingCity: string;
      snapshotBillingState: string;
      snapshotBillingPinCode: string;
      snapshotBillingCountry: string;

      nextPaymentDate: Date | null;
      isPartialPayment: boolean
    }
  ) {
    // Step 1: Validate user role
    const allowedRoles = ['ADMIN', 'SUPERADMIN', 'STAFF'];

    if (!user || !allowedRoles.includes(user.role)) {
      throw ApiError.forbidden(
        'Only Admin, SuperAdmin, and Staff can create neft bookings.'
      );
    }

    // Step 2: Extract context
    const {
      exhibition,
      company,
      stalls,
      result,
      bookingUserId,
      bookedByUserId,
      bookingSource,
      snapshotContactPerson,
      snapshotContactEmail,
      snapshotContactPhone,

      snapshotBillingName,
      snapshotBillingGst,
      snapshotBillingPan,
      snapshotBillingAddress,
      snapshotBillingCity,
      snapshotBillingState,
      snapshotBillingPinCode,
      snapshotBillingCountry,
      nextPaymentDate,
      isPartialPayment
    } = context;

    // Step 3: Calculate booking and cheque amounts
    const grandTotal = new Prisma.Decimal(
      result.grandTotal.toString()
    );

    const neftAmount = new Prisma.Decimal(
      result.payableAmount.toString()
    );

    if (
      grandTotal.lte(0) ||
      neftAmount.lte(0) ||
      neftAmount.gt(grandTotal)
    ) {
      throw ApiError.badRequest(
        'Invalid Online NEFT payment amount.'
      );
    }
  const onlineNeftDetails = input.onlineNeftDetails;
if (!onlineNeftDetails) {
  throw ApiError.badRequest('Online Neft details are required for online Neft payments.');
}

const rawTds = Number(onlineNeftDetails.tdsAmount || 0);
const tdsDecimal = new Prisma.Decimal(rawTds);

if (tdsDecimal.lt(0) || tdsDecimal.gte(grandTotal)) {
  throw ApiError.badRequest('TDS amount must be less than the booking total.');
}

    // IMPORTANT:
    // Cheque is not verified yet.
    // Therefore, do not consider the cheque amount as paid.
    const paidAmount = new Prisma.Decimal(0);

    const balanceAmount = grandTotal;

    // Step 4: Generate booking reference
    const currentYear = new Date().getFullYear();

    const bookingReference = `BKG-${currentYear}-${crypto
      .randomUUID()
      .replace(/-/g, '')
      .substring(0, 10)
      .toUpperCase()}`;

    // Step 5: Create booking and pending cheque payment
    const resultNeft = await prisma.$transaction(
      async (tx) => {
        // Step 5A: Validate that all requested stalls are available.
        // If any later database operation fails, the transaction rolls back.
        // Step 5A: Atomically claim stalls before creating the booking.
        await this.claimStallsForOfflineBooking(
          tx,
          input,
          user,
          company.id,
          exhibition.id,
          bookingUserId
        );

        // Step 5B: Create booking.
        // Booking remains pending until cheque verification.
        const booking = await tx.booking.create({
          data: {
            bookingReference,

            companyId: company.id,
            exhibitionId: exhibition.id,
            userId: bookingUserId,
            bookedByUserId: bookedByUserId,
            bookingSource: bookingSource,
            contactPerson: snapshotContactPerson,
            contactEmail: snapshotContactEmail,
            contactPhone: snapshotContactPhone,

            billingName: snapshotBillingName,
            billingGst: snapshotBillingGst,
            billingPan: snapshotBillingPan,
            billingAddress: snapshotBillingAddress,
            billingCity: snapshotBillingCity,
            billingState: snapshotBillingState,
            billingPinCode: snapshotBillingPinCode,
            billingCountry: snapshotBillingCountry,

            status: BookingStatus.PENDING_ONLINE_NEFT_VERIFICATION,

            // No verified payment has been received yet.
            paymentStatus: BookingPaymentStatus.UNPAID,

            totalAmount: result.basePrice,
            taxAmount: result.bookingTaxAmount,
            grandTotal,

            paidAmount,
            balanceAmount,

            discountAmount: result.discountAmount,
            discountType: input.discountType,

            stalls: {
              create: stalls.map((stall) => ({
                stallId: stall.id,
                price: new Prisma.Decimal(
                  stall.price.toString()
                ),
              })),
            },

          },
          include: {
            company: {
              include: {
                users: true,
              },
            },
            exhibition: {
              include: {
                createdBy: true,
              },
            },
            stalls: {
              include: {
                stall: true,
              },
            },
          },
        });

        // Step 5C: Create cheque payment as PENDING.
        const paymentReference = generateReference(
          'PAY',
          10,
          false
        );

        const userSpcode = user?.spcode ||
          (user?.userId
            ? (
              await tx.user.findUnique({
                where: { id: user.userId },
                select: { spcode: true },
              })
            )?.spcode
            : null);

        const attributionTag = userSpcode
          ? ` [${userSpcode}]`
          : user?.userId
            ? ` [ID:${user.userId.slice(-6)}]`
            : '';
        const paymentMethod = `ONLINE_NEFT${attributionTag}`
        const paymentProvider = user?.role === 'STAFF' ? 'OFFLINE_STAFF' : 'OFFLINE_ADMIN';
       

        const payment = await tx.payment.create({
          data: {
            paymentReference,
            bookingId: booking.id,
            // Amount written on the cheque
            amount: neftAmount,

            currency: 'INR',

            // Awaiting cheque verification
            status: PaymentStatus.PENDING,

            provider: paymentProvider,
            paymentMethod: paymentMethod,
            paymentMode: PaymentMode.ONLINE_NEFT,
            tdsAmount: tdsDecimal.gt(0) ? tdsDecimal : null,
            // Save cheque details
            
            bankName:onlineNeftDetails.bankName,
            neftDate: new Date(
              `${onlineNeftDetails.neftDate}T00:00:00.000Z`
            ),
            referenceNote: input.referenceNote || null,
            installmentType: "Online Neft Pending",
            // Reminder date
            nextPaymentDate,
          },
        });

        // Step 5F: Reserve stalls.
        // Booking is pending verification, but the stalls are reserved.
        const finalStallUpdate = await tx.stall.updateMany({
          where: {
            id: {
              in: input.stallIds,
            },
            status: StallStatus.BOOKING_IN_PROGRESS,
          },
          data: {
            status: StallStatus.BOOKED_CONFIRMED,
            heldUntil: null,
            heldByUserId: null,
          },
        });

        if (finalStallUpdate.count !== input.stallIds.length) {
          throw ApiError.conflict(
            'Unable to reserve all selected stalls. Please try again.'
          );
        }

        // Step 5G: Create or update payment reminder.
        // Step 5G: Create or update payment reminder.
        // Use the supplied date or default to 15 days from now.
        //  If the user selects the full payment option for a cheque transaction, the booking balance will be equal to the grand total. In that case, we should not create a payment reminder. We only need to create a payment reminder when the user selects the partial payment option.
        if (isPartialPayment) {
          try {
            await updateBookingPaymentReminder(
              tx,
              booking.id,
              payment.id,
              (payment.nextPaymentDate ??
                new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
              booking.balanceAmount
            );
          } catch (reminderErr: unknown) {
            const message =
              reminderErr instanceof Error
                ? reminderErr.message
                : String(reminderErr);

            console.warn(
              'Payment reminder scheduling warning (non-fatal):',
              message
            );
          }
        }

        // Step 5H: Return booking and payment details.
        return {
          booking: booking,
          payment,

          data: {
            bookingId: booking.id,
            bookingReference: booking.bookingReference,

            paymentId: payment.id,
            paymentReference: payment.paymentReference,

            paymentStatus: 'PENDING',
            paymentMethod: PaymentMode.ONLINE_NEFT,

            bookingStatus: booking.status,

            onlineNeftAmount: neftAmount.toString(),
            paidAmount: paidAmount.toString(),
            balanceAmount: balanceAmount.toString(),

            paidAt: null,
          },
          // Data required for email and WhatsApp
          emailData: {
            booking,
            payment,
            invoice: null,
            receipt: null,

            // Actual cheque amount, not verified paid amount
            paymentAmount: booking.paidAmount,

            // Balance remains unchanged until cheque approval
            finalBalance: balanceAmount,

          },
        };
      },
      {
        timeout: 15000,
      }
    );

    // Step 6: Send cheque pending approval notifications
    if (resultNeft.emailData) {
      setImmediate(() => {
        void PaymentNotificationService
          .sendPaymentEmails(resultNeft.emailData)
          .catch((err: unknown) => {
            console.error(
              'Online Neft pending notification failed:',
              err
            );
          });
      });
    }

    // Step 7: Return response to frontend
    return {
      success: true,
      message:
       'Online NEFT submitted successfully. Awaiting verification..',
      data: resultNeft.data,
    };

  }

  static calculate(
    stalls: Stall[],
    user: AuthenticatedRequest['user'],
    input: CreateBookingInput
  ) {
    
       // 1. Calculate TOTAL booking base price & full GST (50,000 + 9,000 = 59,000)
    const basePrice = stalls.reduce(
      (sum, stall) =>
        sum.add(new Prisma.Decimal(stall.price.toString())),
      new Prisma.Decimal(0)
    );

    const taxRate = new Prisma.Decimal('0.18');
    const bookingTaxAmount = new Prisma.Decimal(
      Math.round(basePrice.mul(taxRate).toNumber())
    );
    const fullBookingTotal = basePrice.add(bookingTaxAmount);

    // --------------------------------------------------
    // 2. Determine payable amount before discount (Full = 59,000 | Partial = % of 59,000)
    // --------------------------------------------------
    const isPartial = input.paymentType === 'PARTIAL';
    let paymentBaseAmount = fullBookingTotal;

        if (isPartial) {
      if (input.customAdvanceAmount === undefined) {
        throw ApiError.badRequest(
          'Advance amount is required for partial payment.'
        );
      }

      const customAmt = new Prisma.Decimal(Math.round(input.customAdvanceAmount));
      if (customAmt.lt(1) || customAmt.gte(fullBookingTotal)) {
        throw ApiError.badRequest(
          `Advance amount must be between ₹1 and ₹${fullBookingTotal.sub(1).toFixed(0)}.`
        );
      }
      paymentBaseAmount = customAmt;
    }

    // --------------------------------------------------
    // 3. Check discount permission and calculate on payable amount (post-GST)
    // --------------------------------------------------
    const canApplyDiscount = [
      'ADMIN',
      'SUPERADMIN',
      'STAFF',
    ].includes(user?.role ?? '');

    let discountAmount = new Prisma.Decimal(0);

    if (input.discountAmount !== undefined) {
      if (!canApplyDiscount) {
        throw ApiError.forbidden(
          'You are not authorized to apply a discount.'
        );
      }

      const rawDiscount = new Prisma.Decimal(
        input.discountAmount
      );

      if (rawDiscount.lt(0)) {
        throw ApiError.badRequest(
          'Discount amount cannot be negative.'
        );
      }

      if (input.discountType === 'PERCENT') {
        if (rawDiscount.gt(100)) {
          throw ApiError.badRequest(
            'Discount percentage cannot exceed 100%.'
          );
        }
        const rawDiscountVal = paymentBaseAmount
          .mul(rawDiscount)
          .div(100)
          .toNumber();
        discountAmount = new Prisma.Decimal(Math.round(rawDiscountVal));
      } else {
        if (rawDiscount.gte(paymentBaseAmount)) {
          throw ApiError.badRequest(
            'Discount cannot be greater than or equal to the payable amount.'
          );
        }
        discountAmount = rawDiscount;
      }
    }

    // --------------------------------------------------
    // 4. Final Payable Today & Remaining Balance
    // --------------------------------------------------
    const discountedAmount = paymentBaseAmount.sub(discountAmount);
    const taxAmount = new Prisma.Decimal(0);
    const payableAmount = discountedAmount;

    // --------------------------------------------------
    // 5. Full booking values & Remaining balance
    // --------------------------------------------------
    const remainingBalance = isPartial
      ? fullBookingTotal.sub(paymentBaseAmount)
      : new Prisma.Decimal(0);

    const discountedBookingAmount = fullBookingTotal.sub(discountAmount);
    const grandTotal = payableAmount.add(remainingBalance);

    return {
      basePrice,

      // Full booking values
      discountAmount,
      discountedBookingAmount,
      bookingTaxAmount,
      grandTotal,

      // Current transaction values
      paymentBaseAmount,
      discountedAmount,
      taxAmount,
      payableAmount,
      remainingBalance,
    };
  }

  /**
   * Helper: Validates exhibition existence, published status, and booking window
   */
  private static async validateExhibitionBookingWindow(exhibitionId: string, isPrivilegedUser = false) {
    if (!exhibitionId) {
      throw ApiError.badRequest('Exhibition ID or slug is required.');
    }

    const exhibition = await prisma.exhibition.findFirst({
      where: {
        OR: [
          { id: exhibitionId },
          { slug: exhibitionId },
        ],
      },
    });

    if (!exhibition) {
      throw ApiError.notFound('Exhibition event not found.');
    }

    // A. Block if DRAFT, CANCELLED, or COMPLETED (Only PUBLISHED exhibitions can be booked)
    if (exhibition.status === 'DRAFT') {
      throw ApiError.badRequest('This exhibition is still in draft mode and not yet open for stall bookings.');
    }

    if (exhibition.status === 'CANCELLED') {
      throw ApiError.badRequest('This exhibition event has been cancelled. Stall bookings are closed.');
    }

    if (exhibition.status === 'COMPLETED') {
      throw ApiError.badRequest('This exhibition event is already completed. Stall bookings are closed.');
    }

    // Privileged users (ADMIN, SUPERADMIN, STAFF) can allocate/book stalls during live events (e.g. spot registration)
    if (isPrivilegedUser) {
      return exhibition;
    }

    const now = new Date();
    const eventEndDate = new Date(exhibition.endDate);

    // B. Safety check: Has event already concluded?
    if (now > eventEndDate) {
      throw ApiError.badRequest('This exhibition event has already concluded. Stall bookings are closed.');
    }

    // C. Check cutoff deadline (use custom bookingEndDate if set, otherwise 15-day prior to startDate)
    let bookingCutoffDeadline: Date;
    if (exhibition.bookingEndDate) {
      bookingCutoffDeadline = new Date(exhibition.bookingEndDate);
    } else {
      const eventStartDate = new Date(exhibition.startDate);
      bookingCutoffDeadline = new Date(eventStartDate.getTime() - 15 * 24 * 60 * 60 * 1000);
      bookingCutoffDeadline.setHours(23, 59, 59, 999);
    }

    // D. Block booking if current date has crossed the cutoff deadline
    if (now > bookingCutoffDeadline) {
      const formattedDeadline = bookingCutoffDeadline.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      throw ApiError.badRequest(
        `Stall booking for this exhibition is closed. The deadline was ${formattedDeadline}.`
      );
    }

    return exhibition;
  }


  /**
   * CREATE BOOKING WITH STRICT CONCURRENCY & AUTHORITATIVE SERVER PRICING
   */
  static async createBooking(
    user: AuthenticatedRequest['user'],
    input: CreateBookingInput
  ) {
    // ==================================================
    // 1. Validate exhibition booking window
    // ==================================================

    const isPrivilegedUser = ['ADMIN', 'SUPERADMIN', 'STAFF'].includes(user?.role ?? '');

    if (!isPrivilegedUser && input.paymentMode && input.paymentMode !== 'ONLINE_RAZORPAY') {
      throw ApiError.forbidden(
        'You are not authorized to use this paymentMode.'
      );
    }

    const exhibition = await BookingsService.validateExhibitionBookingWindow(
      input.exhibitionId,
      isPrivilegedUser
    );

    // ==================================================
    // 2. Validate company
    // ==================================================

    const company = await prisma.company.findUnique({
      where: {
        id: input.companyId,
      },
    });

    if (!company) {
      throw ApiError.badRequest(
        'Company not found. Please complete your Company Profile before making a stall booking.'
      );
    }

    if (user && !isPrivilegedUser && user.companyId !== input.companyId) {
      throw ApiError.forbidden('You can only create bookings for your own company.');
    }

    // ==================================================
    // 2b. Staff Attribution — stamp company.spcode
    //
    // Staff users don't belong to exhibitor companies, so
    // we track their bookings via company.spcode.
    // Always stamp when acting user is STAFF, using their
    // personal spcode (e.g. ST01) or a generic 'ST-STAFF'
    // if the account has no spcode assigned yet.
    // We only overwrite if the company doesn't already carry
    // a staff-attributed spcode (startsWith 'ST').
    // ==================================================
    if (user?.role === 'STAFF') {
      const staffSpcode = (user.spcode && user.spcode.trim()) ? user.spcode.trim() : 'ST-STAFF';
      if (company.spcode !== staffSpcode) {
        await prisma.company.update({
          where: { id: company.id },
          data: { spcode: staffSpcode },
        });
        company.spcode = staffSpcode;
      }
    } else if (user?.role === 'ADMIN' || user?.role === 'SUPERADMIN') {
      const adminSpcode = (user.spcode && user.spcode.trim()) ? user.spcode.trim() : (user.role === 'SUPERADMIN' ? 'SA01' : 'AD01');
      const currUpper = (company.spcode || '').toUpperCase();
      if (!currUpper.startsWith('ST') && !currUpper.startsWith('SP') && currUpper !== adminSpcode.toUpperCase()) {
        await prisma.company.update({
          where: { id: company.id },
          data: { spcode: adminSpcode },
        });
        company.spcode = adminSpcode;
      }
    }

    // ==================================================
    // 3. Get selected stalls
    // ==================================================

    const stalls = await prisma.stall.findMany({
      where: {
        id: {
          in: input.stallIds,
        },
      },
      include: {
        floorPlan: true,
      },
    });

    if (stalls.length !== input.stallIds.length) {
      throw ApiError.notFound(
        'One or more selected stalls were not found.'
      );
    }

    // ==================================================
    // 4. Validate stall exhibition
    // ==================================================

    for (const stall of stalls) {
      if (stall.floorPlan.exhibitionId !== exhibition.id) {
        throw ApiError.badRequest(
          `Stall ${stall.id} does not belong to the selected exhibition.`
        );
      }
    }

    // ==================================================
    // 5. Validate stall status
    //
    // AVAILABLE          -> allow
    // TEMPORARILY_HELD   -> allow only for the same user
    // BLOCKED:
    // ADMIN/SUPERADMIN/STAFF -> allow
    // NORMAL USER            -> reject
    // ==================================================

    const canBookBlockedStalls = isPrivilegedUser;

    for (const stall of stalls) {
      const isAvailable = stall.status === StallStatus.AVAILABLE;
      const isHeldByUser =
        (stall.status === StallStatus.TEMPORARILY_HELD || stall.status === StallStatus.PAYMENT_PENDING) &&
        Boolean(stall.heldByUserId && user?.userId && stall.heldByUserId === user.userId);
      const isExpiredHold =
        (stall.status === StallStatus.TEMPORARILY_HELD || stall.status === StallStatus.PAYMENT_PENDING) &&
        stall.heldUntil &&
        stall.heldUntil.getTime() <= Date.now();
      const isBlocked = stall.status === StallStatus.BLOCKED;

      if (isAvailable || isHeldByUser || isExpiredHold) {
        continue;
      }

      if (isBlocked && canBookBlockedStalls) {
        continue;
      }

      throw ApiError.conflict(
        `The selected stall #${stall.stallNumber} is not available for booking. Please choose an another stall.`
      );
    }

    // ==================================================
    // 6. Server-side price calculation
    // ==================================================

    const result = BookingsService.calculate(
      stalls,
      user,
      input
    );

    // ==================================================
    // 6b. Resolve Booking Snapshots (Phase 2.3)
    //
    // Captures the point-in-time representative contact details
    // and legal billing entity details without modifying Company.
    // User ID is strictly derived from verified database identity.
    // Never pass an unverified or stale user ID that could violate Booking_userId_fkey.
    // ==================================================
    let dbUser: { id: string; name: string; phone: string | null; email: string } | null = null;
    if (user?.userId) {
      dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        select: { id: true, name: true, phone: true, email: true },
      });
    }

    const snapshotContactPerson =
      input.contactPerson?.trim() ||
      company.contactPerson ||
      (!isPrivilegedUser ? dbUser?.name : null) ||
      'Authorized Representative';

    const snapshotContactEmail =
      input.contactEmail?.trim().toLowerCase() ||
      company.email?.toLowerCase() ||
      (!isPrivilegedUser ? (user?.email?.toLowerCase() || dbUser?.email?.toLowerCase()) : null) ||
      company.email;

    const snapshotContactPhone =
      input.contactPhone?.trim() ||
      company.mobile ||
      (!isPrivilegedUser ? dbUser?.phone : null) ||
      company.mobile;

    const snapshotBillingName = input.billingName?.trim() || company.name;
    const snapshotBillingGst = input.billingGst?.trim().toUpperCase() || company.gstNumber || null;
    const snapshotBillingPan =
      input.billingPan?.trim().toUpperCase() ||
      company.panNumber ||
      (snapshotBillingGst && snapshotBillingGst.length === 15 ? snapshotBillingGst.substring(2, 12).toUpperCase() : null);
    const snapshotBillingAddress = input.billingAddress?.trim() || company.address;
    const snapshotBillingCity = input.billingCity?.trim() || company.city;
    const snapshotBillingState = input.billingState?.trim() || company.state;
    const snapshotBillingPinCode = input.billingPinCode?.trim() || company.pinCode;
    const snapshotBillingCountry = input.billingCountry?.trim() || company.country || 'India';

    let bookingUserId: string | null = null;

    if (!isPrivilegedUser && dbUser) {
      bookingUserId = dbUser.id;
    } else if (isPrivilegedUser) {
      // When Admin or Staff fills in a booking for a client/exhibitor company,
      // attribute the booking to the exhibitor user of that company rather than the staff/admin!
      const matchedCompanyUser = await prisma.user.findFirst({
        where: {
          companyId: company.id,
          role: 'CLIENT',
          ...(snapshotContactEmail ? { email: { equals: snapshotContactEmail, mode: 'insensitive' as const } } : {}),
        },
        select: { id: true },
      }) || await prisma.user.findFirst({
        where: {
          companyId: company.id,
          role: 'CLIENT',
        },
        select: { id: true },
      });

      if (matchedCompanyUser) {
        bookingUserId = matchedCompanyUser.id;
      }
    }

    // ==================================================
    // 7a. ADMIN DIRECT CONFIRM — bypass Razorpay entirely
    // ==================================================

    const isPartialPayment = input.paymentType?.toUpperCase() === "PARTIAL";

    const nextPaymentDate =
      isPartialPayment && input.paymentReminderDate
        ? new Date(`${input.paymentReminderDate}T00:00:00.000Z`)
        : null;


    // Determine exact actor attribution and booking channel
    let bookingSource: BookingSource = BookingSource.CLIENT_DIRECT;
    if (user?.role === 'SUPERADMIN') {
      bookingSource = BookingSource.SUPERADMIN_MANUAL;
    } else if (user?.role === 'ADMIN') {
      bookingSource = BookingSource.ADMIN_DIRECT;
    } else if (user?.role === 'STAFF') {
      bookingSource = BookingSource.STAFF_ASSISTED;
    }

    const bookedByUserId = user?.userId || null;

    const paymentMode = input.paymentMode?.toUpperCase();


    // ==================================================
    // 7. Generate booking reference (standard Razorpay flow)
    // ==================================================

    if (isPrivilegedUser && (paymentMode === 'CASH' || paymentMode === 'CHEQUE' || paymentMode === 'ONLINE_NEFT')) {
      if (paymentMode === "CASH") {
        const cashResult = await BookingsService.createCashBooking(
          user,
          input,
          {
            exhibition,
            company,
            stalls,
            result,
            bookingUserId,
            bookedByUserId,
            bookingSource,
            snapshotContactPerson,
            snapshotContactEmail,
            snapshotContactPhone,

            snapshotBillingName,
            snapshotBillingGst,
            snapshotBillingPan,
            snapshotBillingAddress,
            snapshotBillingCity,
            snapshotBillingState,
            snapshotBillingPinCode,
            snapshotBillingCountry,

            nextPaymentDate,
          })
        return cashResult
      }
      if (paymentMode === "CHEQUE") {
        const chequeResult = await BookingsService.createChequeBooking(
          user,
          input,
          {
            exhibition,
            company,
            stalls,
            result,
            bookingUserId,
            bookedByUserId,
            bookingSource,
            snapshotContactPerson,
            snapshotContactEmail,
            snapshotContactPhone,

            snapshotBillingName,
            snapshotBillingGst,
            snapshotBillingPan,
            snapshotBillingAddress,
            snapshotBillingCity,
            snapshotBillingState,
            snapshotBillingPinCode,
            snapshotBillingCountry,
            nextPaymentDate,
            isPartialPayment
          })
        return chequeResult
      }
      if(paymentMode==="ONLINE_NEFT"){
         const onlineNeftResult = await BookingsService.createNeftBooking(
          user,
          input,
          {
            exhibition,
            company,
            stalls,
            result,
            bookingUserId,
            bookedByUserId,
            bookingSource,
            snapshotContactPerson,
            snapshotContactEmail,
            snapshotContactPhone,

            snapshotBillingName,
            snapshotBillingGst,
            snapshotBillingPan,
            snapshotBillingAddress,
            snapshotBillingCity,
            snapshotBillingState,
            snapshotBillingPinCode,
            snapshotBillingCountry,
            nextPaymentDate,
            isPartialPayment
          })
          return onlineNeftResult
      }
    }

    const bookingRef = `BKG-2026-${crypto
      .randomUUID()
      .replace(/-/g, '')
      .substring(0, 10)
      .toUpperCase()}`;

    // ==================================================
    // 8. Assign a fresh hold timer for payment based on configured STALL_HOLD_DURATION_MINUTES
    // ==================================================

    const holdMinutes = env.STALL_HOLD_DURATION_MINUTES || 30;
    const holdUntil = new Date(Date.now() + holdMinutes * 60 * 1000);

    // ==================================================
    // 9. DATABASE TRANSACTION
    // ==================================================

    const transactionResult =
      await prisma.$transaction(
        async (tx) => {
          // ----------------------------------------------
          // Re-fetch stalls inside transaction
          // ----------------------------------------------

          const currentStalls =
            await tx.stall.findMany({
              where: {
                id: {
                  in: input.stallIds,
                },
              },
              include: {
                floorPlan: true,
              },
            });

          if (
            currentStalls.length !==
            input.stallIds.length
          ) {
            throw ApiError.notFound(
              'One or more selected stalls no longer exist.'
            );
          }

          // ----------------------------------------------
          // Validate exhibition again
          // ----------------------------------------------

          for (const stall of currentStalls) {
            if (
              stall.floorPlan.exhibitionId !==
              exhibition.id
            ) {
              throw ApiError.badRequest(
                `Stall ${stall.id} does not belong to the selected exhibition.`
              );
            }
          }

          // ----------------------------------------------
          // Validate current status again
          //
          // AVAILABLE
          // PAYMENT_PENDING / TEMPORARILY_HELD for user or company
          // BLOCKED for admin/staff
          // ----------------------------------------------

          const companyUsers = await tx.user.findMany({
            where: { companyId: input.companyId },
            select: { id: true },
          });
          const companyUserIds = companyUsers.map((u) => u.id);

          for (const stall of currentStalls) {
            const isAvailable = stall.status === StallStatus.AVAILABLE;
            const isHeldByUserOrCompany =
              (stall.status === StallStatus.TEMPORARILY_HELD || stall.status === StallStatus.PAYMENT_PENDING) &&
              Boolean(stall.heldByUserId && ((user?.userId && stall.heldByUserId === user.userId) || (bookingUserId && stall.heldByUserId === bookingUserId) || companyUserIds.includes(stall.heldByUserId)));
            const isExpiredHold =
              (stall.status === StallStatus.TEMPORARILY_HELD || stall.status === StallStatus.PAYMENT_PENDING) &&
              stall.heldUntil &&
              stall.heldUntil.getTime() <= Date.now();
            const isBlocked = stall.status === StallStatus.BLOCKED;

            if (isAvailable || isHeldByUserOrCompany || isExpiredHold) {
              continue;
            }

            if ((isBlocked || stall.status === StallStatus.TEMPORARILY_HELD || stall.status === StallStatus.PAYMENT_PENDING) && canBookBlockedStalls) {
              continue;
            }

            throw ApiError.conflict(
              `The selected stall #${stall.stallNumber} is not available for booking. Please choose an another stall.`
            );
          }

          // ----------------------------------------------
          // Atomically claim stalls for the payment window
          // ----------------------------------------------
          const stallUpdate = await tx.stall.updateMany({
            where: {
              id: {
                in: input.stallIds,
              },
              OR: [
                { status: StallStatus.AVAILABLE },
                {
                  status: { in: [StallStatus.TEMPORARILY_HELD, StallStatus.PAYMENT_PENDING] },
                  heldByUserId: { in: [...(user?.userId ? [user.userId] : []), ...(bookingUserId ? [bookingUserId] : []), ...companyUserIds] },
                },
                {
                  status: { in: [StallStatus.TEMPORARILY_HELD, StallStatus.PAYMENT_PENDING] },
                  heldUntil: { lte: new Date() },
                },
                ...(canBookBlockedStalls
                  ? [
                    { status: StallStatus.BLOCKED },
                    { status: StallStatus.TEMPORARILY_HELD },
                    { status: StallStatus.PAYMENT_PENDING },
                  ]
                  : []),
              ],
            },
            data: {
              status: StallStatus.PAYMENT_PENDING,
              heldUntil: holdUntil,
              heldByUserId: bookingUserId,
            },
          });

          if (stallUpdate.count !== input.stallIds.length) {
            throw ApiError.conflict(
              'The selected stall is not available for booking. Please refresh the floor plan and choose an another stall.'
            );
          }

          // Only cancel previous completely unpaid drafts (0 payment collected) when re-initiating checkout
          await tx.booking.updateMany({
            where: {
              companyId: input.companyId,
              exhibitionId: exhibition.id,
              status: BookingStatus.PENDING_PAYMENT,
              paidAmount: { lte: 0 },
              stalls: {
                some: {
                  stallId: { in: input.stallIds },
                },
              },
            },
            data: {
              status: BookingStatus.CANCELLED,
            },
          });

          // ----------------------------------------------
          // Create Booking
          // ----------------------------------------------

          const booking =
            await tx.booking.create({
              data: {
                bookingReference: bookingRef,
                companyId: input.companyId,
                exhibitionId: exhibition.id,
                userId: bookingUserId,
                bookedByUserId,
                bookingSource,

                // Representative/Contact Details Snapshot (Phase 2.3)
                contactPerson: snapshotContactPerson,
                contactEmail: snapshotContactEmail,
                contactPhone: snapshotContactPhone,

                // Billing/Legal Details Snapshot (Phase 2.3)
                billingName: snapshotBillingName,
                billingGst: snapshotBillingGst,
                billingPan: snapshotBillingPan,
                billingAddress: snapshotBillingAddress,
                billingCity: snapshotBillingCity,
                billingState: snapshotBillingState,
                billingPinCode: snapshotBillingPinCode,
                billingCountry: snapshotBillingCountry,

                status: BookingStatus.PENDING_PAYMENT,
                totalAmount: result.basePrice,
                taxAmount: result.bookingTaxAmount,
                grandTotal: result.grandTotal,
                balanceAmount: result.grandTotal,
                discountAmount: result.discountAmount,
                discountType: input.discountType,
                expiresAt: holdUntil,

                stalls: {
                  create: currentStalls.map((stall) => ({
                    stallId: stall.id,
                    price: new Prisma.Decimal(stall.price.toString()),
                  })),
                },
              },

              include: {
                stalls: {
                  include: {
                    stall: true,
                  },
                },
                exhibition: true,
                company: true,
                user: {
                  select: { id: true, name: true, email: true, role: true, spcode: true },
                },
                bookedByUser: {
                  select: { id: true, name: true, email: true, role: true, spcode: true },
                },
              },
            });

          // ----------------------------------------------
          // Create Payment
          //
          // Razorpay order does not exist yet.
          // ----------------------------------------------

          const paymentReference =
            `PAY-${crypto
              .randomUUID()
              .replace(/-/g, '')
              .substring(0, 12)
              .toUpperCase()}`;

          const payment =
            await tx.payment.create({
              data: {
                paymentMethod: input.paymentMethod,
                paymentReference,

                bookingId:
                  booking.id,

                amount:
                  result.payableAmount,

                currency:
                  'INR',

                status:
                  PaymentStatus.PENDING,

                provider: "RAZORPAY",

                razorpayOrderId: null,
                nextPaymentDate,
                paymentMode: PaymentMode.ONLINE_RAZORPAY,
                referenceNote: input.referenceNote || null
              },
            });

          return {
            booking,
            payment,
            currentStalls,
          };
        },
        {
          timeout: 10000,
        }
      );

    // ==================================================
    // 10. Create Razorpay Order
    // ==================================================

    const razorpayAmount =
      result.payableAmount
        .mul(100)
        .toNumber();

    let razorpayOrder;

    try {
      razorpayOrder =
        await razorpay.orders.create({
          amount:
            razorpayAmount,

          currency:
            'INR',

          receipt:
            transactionResult.booking
              .bookingReference,

          notes: {
            bookingReference:
              transactionResult.booking
                .bookingReference,

            bookingId:
              transactionResult.booking.id,

            paymentId:
              transactionResult.payment.id,

            exhibitionId:
              input.exhibitionId,

            companyId:
              input.companyId,
          },
        });
    } catch (_error) {

      throw ApiError.internal(
        'Payment gateway is currently unavailable. Please try again before the stall hold expires.'
      );
    }

    // ==================================================
    // 11. Save Razorpay Order ID
    // ==================================================

    try {
      const paymentHoldExtension = new Date(Date.now() + 30 * 60 * 1000);
      const [updatedPayment] = await prisma.$transaction([
        prisma.payment.update({
          where: {
            id: transactionResult.payment.id,
          },
          data: {
            razorpayOrderId: razorpayOrder.id,
          },
        }),
        prisma.booking.update({
          where: {
            id: transactionResult.booking.id,
          },
          data: {
            expiresAt: paymentHoldExtension,
          },
        }),
        prisma.stall.updateMany({
          where: {
            id: { in: input.stallIds },
          },
          data: {
            heldUntil: paymentHoldExtension,
            status: StallStatus.PAYMENT_PENDING,
          },
        }),
      ]);

      // ==================================================
      // 12. Return response
      // ==================================================

      return {
        success: true,

        message:
          'Booking and payment order created successfully.',

        data: {
          bookingId:
            transactionResult.booking.id,

          bookingReference:
            transactionResult.booking
              .bookingReference,

          paymentId:
            updatedPayment.id,

          razorpayOrderId:
            razorpayOrder.id,

          razorpayKeyId: env.RAZORPAY_API_KEY,

          amount:
            razorpayOrder.amount,

          currency:
            razorpayOrder.currency,
        },
      };
    } catch (_error) {

      throw ApiError.internal(
        'Razorpay order was created, but we could not save the payment information. Please contact support.'
      );
    }
  }


  static async getUserBookings(userOrCompanyId?: AuthenticatedRequest['user'] | string | null) {
    if (!userOrCompanyId) {
      return [];
    }

    if (typeof userOrCompanyId === 'string') {
      return await prisma.booking.findMany({
        where: { companyId: userOrCompanyId, isDeleted: false } as any,
        orderBy: { createdAt: 'desc' },
        include: {
          stalls: { include: { stall: true } },
          exhibition: true,
          company: true,
          payments: {
            orderBy: { createdAt: 'asc' },
            include: { receipt: true, invoice: true },
          },
          invoices: true,
          receipts: { orderBy: { createdAt: 'desc' } },
        },
      });
    }

    const user = userOrCompanyId;
    if (user.role === 'CLIENT') {
      if (!user.companyId) {
        return [];
      }
      const userEmail = user.email?.trim().toLowerCase();
      return await prisma.booking.findMany({
        where: {
          companyId: user.companyId,
          isDeleted: false,
          OR: [
            { userId: user.userId },
            ...(userEmail
              ? [
                {
                  contactEmail: { equals: userEmail, mode: 'insensitive' as const },
                },
              ]
              : []),
          ],
        } as any,
        orderBy: { createdAt: 'desc' },
        include: {
          stalls: { include: { stall: true } },
          exhibition: true,
          company: true,
          payments: {
            orderBy: { createdAt: 'asc' },
            include: { receipt: true, invoice: true },
          },
          invoices: true,
          receipts: { orderBy: { createdAt: 'desc' } },
        },
      });
    }

    // For ADMIN / STAFF / SUPERADMIN or other roles
    const whereClause: any = {
      ...(user.companyId ? { companyId: user.companyId } : { userId: user.userId }),
      isDeleted: false,
    };

    return await prisma.booking.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        stalls: { include: { stall: true } },
        exhibition: true,
        company: true,
        payments: {
          orderBy: { createdAt: 'asc' },
          include: { receipt: true, invoice: true },
        },
        invoices: true,
        receipts: { orderBy: { createdAt: 'desc' } },
        bookedByUser: {
          select: { id: true, name: true, email: true, role: true, spcode: true },
        },
      },
    });
  }

  static async getBookingById(
    bookingId: string,
    userOrCompanyId?: AuthenticatedRequest['user'] | string | null
  ) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        stalls: { include: { stall: true } },
        exhibition: true,
        company: true,
        payments: {
          orderBy: { createdAt: 'asc' },
          include: { receipt: true, invoice: true },
        },
        invoices: true,
        receipts: { orderBy: { createdAt: 'desc' } },
        bookedByUser: {
          select: { id: true, name: true, email: true, role: true, spcode: true },
        },
      },
    });

    if (!booking || (booking as any).isDeleted) throw ApiError.notFound('Booking record not found.');

    if (userOrCompanyId) {
      if (typeof userOrCompanyId === 'string') {
        if (booking.companyId !== userOrCompanyId) {
          throw ApiError.forbidden('Not authorized to access this booking record.');
        }
      } else {
        const user = userOrCompanyId;
        const isGlobalAdmin = user.role === 'ADMIN' || user.role === 'SUPERADMIN';

        if (user.role === 'STAFF') {
          if (!canStaffAccessBooking(user, booking)) {
            throw ApiError.forbidden('Not authorized to access this booking record.');
          }
        } else if (!isGlobalAdmin) {
          const isCompanyMatch = Boolean(user.companyId && booking.companyId === user.companyId);
          const userEmail = user.email?.trim().toLowerCase();
          const bookingEmail = booking.contactEmail?.trim().toLowerCase();
          const isOwner =
            booking.userId === user.userId ||
            (!booking.userId &&
              Boolean(bookingEmail) &&
              Boolean(userEmail) &&
              bookingEmail === userEmail);

          if (!isCompanyMatch || !isOwner) {
            throw ApiError.forbidden('Not authorized to access this booking record.');
          }
        }
      }
    }

    await this.enrichOnlinePaymentsWithRazorpayDetails(booking.payments);

    return booking;
  }

  /**
   * Backfill missing paymentMethod / bankName on historical Razorpay SUCCESS payments once on read.
   */
  private static async enrichOnlinePaymentsWithRazorpayDetails(payments: any[] = []) {
    const candidates = payments.filter(
      (p) =>
        p?.status === 'SUCCESS' &&
        (p.paymentMode === 'ONLINE_RAZORPAY' || p.provider === 'RAZORPAY') &&
        p.razorpayPaymentId &&
        (!p.paymentMethod || !p.bankName)
    );

    if (candidates.length === 0) return;

    await Promise.all(
      candidates.map(async (p) => {
        try {
          const rzpPayment = await razorpay.payments.fetch(p.razorpayPaymentId);
          const { paymentMethod, bankName } = extractRazorpayPaymentDetails(rzpPayment);
          const nextMethod = p.paymentMethod || paymentMethod;
          const nextBank = p.bankName || bankName;

          if (nextMethod !== p.paymentMethod || nextBank !== p.bankName) {
            await prisma.payment.update({
              where: { id: p.id },
              data: {
                paymentMethod: nextMethod,
                bankName: nextBank,
              },
            });
            p.paymentMethod = nextMethod;
            p.bankName = nextBank;
          }
        } catch (err: any) {
          console.warn(
            `Non-fatal Razorpay detail lookup failed for payment ${p.id}:`,
            err?.message || err
          );
        }
      })
    );
  }

  static async getPublicBookingSummary(bookingIdOrRef: string) {
    const booking = await prisma.booking.findFirst({
      where: {
        isDeleted: false,
        OR: [
          { id: bookingIdOrRef },
          { bookingReference: bookingIdOrRef },
        ],
      } as any,
      select: {
        id: true,
        bookingReference: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        taxAmount: true,
        grandTotal: true,
        paidAmount: true,
        balanceAmount: true,
        createdAt: true,
        company: {
          select: {
            name: true,
            email: true,
            mobile: true,
            contactPerson: true,
            address: true,
            city: true,
            state: true,
            country: true,
            gstNumber: true,
            panNumber: true,
          },
        },
        exhibition: {
          select: {
            title: true,
            venue: true,
            city: true,
            startDate: true,
            endDate: true,
          },
        },
        stalls: {
          select: {
            price: true,
            stall: {
              select: {
                id: true,
                stallNumber: true,
                areaSqFt: true,
                category: true,
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            paymentReference: true,
            status: true,
            amount: true,
            currency: true,
            paidAt: true,
            createdAt: true,
            paymentMode: true,
            provider: true,
            paymentMethod: true,
            chequeNumber: true,
            bankName: true,
            chequeDate: true,
            neftDate:true,
            referenceNote: true,
            transactionId: true,
            razorpayPaymentId: true,
            razorpayOrderId: true,
            installmentType: true,
            invoice: {
              select: {
                id: true,
                invoiceNumber: true,
                grandTotal: true,
                status: true,
                createdAt: true,
              },
            },
            receipt: {
              select: {
                id: true,
                receiptNumber: true,
                grandTotal: true,
                createdAt: true,
              },
            },
          },
        },
        invoices: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            invoiceNumber: true,
            paymentId: true,
            grandTotal: true,
            totalAmount: true,
            taxAmount: true,
            status: true,
            createdAt: true,
          },
        },
      },
    });

    if (!booking) throw ApiError.notFound('Booking confirmation summary not found.');
    await this.enrichOnlinePaymentsWithRazorpayDetails(booking.payments);

    return booking;
  }

  static async listAllBookings(
    pageOrOptions?: any,
    limitArg?: number,
    statusArg?: string,
    registeredByRoleArg?: string,
    exhibitionIdArg?: string
  ) {
    let rawPage: any = 1;
    let rawLimit: any = 20;
    let search = '';
    let status: string | undefined;
    let paymentStatus: string | undefined;
    let hasBalanceOnly: boolean | string | undefined;
    let registeredByRole: string | undefined;
    let exhibitionId: string | undefined;
    let userId: string | undefined;
    let bookedByUserId: string | undefined;
    let bookingSource: string | undefined;
    let staffSpcode: string | undefined;
    let paymentMethod: string | undefined;

    if (pageOrOptions && typeof pageOrOptions === 'object') {
      rawPage = pageOrOptions.page;
      rawLimit = pageOrOptions.limit;
      search = pageOrOptions.search || '';
      status = pageOrOptions.status;
      paymentStatus = pageOrOptions.paymentStatus;
      hasBalanceOnly = pageOrOptions.hasBalanceOnly;
      registeredByRole = pageOrOptions.registeredByRole;
      exhibitionId = pageOrOptions.exhibitionId;
      userId = pageOrOptions.userId;
      bookedByUserId = pageOrOptions.bookedByUserId;
      bookingSource = pageOrOptions.bookingSource;
      staffSpcode = pageOrOptions.staffSpcode;
      paymentMethod = pageOrOptions.paymentMethod;
    } else {
      rawPage = pageOrOptions || 1;
      rawLimit = limitArg || 20;
      status = statusArg;
      registeredByRole = registeredByRoleArg;
      exhibitionId = exhibitionIdArg;
    }

    const { page, limit, skip } = normalizePagination(rawPage, rawLimit, 20, 100);
    const andConditions: any[] = [
      { isDeleted: false },
    ];

    if (status && status !== 'ALL') {
      andConditions.push({ status: status as any });
    }
    if (paymentStatus && paymentStatus !== 'ALL') {
      andConditions.push({ paymentStatus: paymentStatus as any });
    }
    if (hasBalanceOnly === true || hasBalanceOnly === 'true') {
      andConditions.push({
        balanceAmount: { gt: 0 },
        paidAmount: { gt: 0 },
        paymentStatus: { not: 'UNPAID' },
        status: { notIn: ['CANCELLED', 'EXPIRED'] },
      });
    }

    // Filter by payment method type (CASH vs ONLINE)
    if (paymentMethod && paymentMethod !== 'ALL') {
      if (paymentMethod === 'CASH') {
        andConditions.push({
          payments: {
            some: {
              OR: [
                { paymentMode: 'CASH' },
                {
                  provider: 'OFFLINE_ADMIN',
                  NOT: {
                    OR: [
                      { paymentMode: 'CHEQUE' },
                      { paymentMethod: { startsWith: 'CHEQUE' } },
                      { paymentMode: 'ONLINE_NEFT' },
                      { paymentMethod: { startsWith: 'ONLINE_NEFT' } },
                    ],
                  },
                },
              ],
            },
          },
        });
      } else if (paymentMethod === 'ONLINE') {
        andConditions.push({
          payments: {
            some: {
              OR: [
                { paymentMode: 'ONLINE_RAZORPAY' },
                { provider: 'RAZORPAY' },
              ],
            },
          },
        });
      }
      else if (paymentMethod === 'CHEQUE') {
        andConditions.push({
          payments: {
            some: {
              OR: [
                { paymentMode: 'CHEQUE' },
                { paymentMethod: { startsWith: 'CHEQUE' } },
              ],
            },
          },
        });
      }
      else if (paymentMethod === 'ONLINE_NEFT') {
          andConditions.push({
            payments: {
              some: {
                OR: [
                  { paymentMode: 'ONLINE_NEFT' },
                  { paymentMethod: { startsWith: 'ONLINE_NEFT' } },
                ],
              },
            },
          });
       }
    }
    if (exhibitionId && exhibitionId !== 'ALL') {
      andConditions.push({ exhibitionId });
    }
    if (userId && userId !== 'ALL') {
      andConditions.push({ company: { users: { some: { id: userId } } } });
    }
    if (bookedByUserId && bookedByUserId !== 'ALL') {
      const userOrConditions: Prisma.BookingWhereInput[] = [
        { bookedByUserId },
        { AND: [{ bookedByUserId: null }, { userId: bookedByUserId }] },
      ];
      if (staffSpcode && staffSpcode.trim()) {
        const code = staffSpcode.trim();
        userOrConditions.push(
          {
            bookedByUserId: null,
            userId: null,
            company: { spcode: { equals: code, mode: 'insensitive' } },
            NOT: { bookingSource: { in: ['ADMIN_DIRECT', 'SUPERADMIN_MANUAL'] } },
          },
          {
            bookedByUserId: null,
            userId: null,
            payments: { some: { paymentMethod: { contains: code, mode: 'insensitive' } } },
            NOT: { bookingSource: { in: ['ADMIN_DIRECT', 'SUPERADMIN_MANUAL'] } },
          }
        );
      }
      andConditions.push({
        OR: userOrConditions,
      });
    }
    if (bookingSource && bookingSource !== 'ALL') {
      andConditions.push({ bookingSource: bookingSource as any });
    }
    if (registeredByRole && registeredByRole !== 'ALL') {
      if (registeredByRole === 'ADMIN') {
        // ADMIN-registered: explicit bookedByUser role or bookingSource, or legacy attribution
        andConditions.push({
          OR: [
            { bookingSource: { in: ['ADMIN_DIRECT', 'SUPERADMIN_MANUAL'] } },
            { bookedByUser: { role: { in: ['ADMIN', 'SUPERADMIN'] } } },
            { user: { role: { in: ['ADMIN', 'SUPERADMIN'] } } },
            { company: { users: { some: { role: { in: ['ADMIN', 'SUPERADMIN'] } } } } },
            { payments: { some: { OR: [{ provider: 'OFFLINE_ADMIN' }, { paymentMethod: { contains: 'ADMIN', mode: 'insensitive' } }] } } },
            { company: { spcode: { startsWith: 'AD', mode: 'insensitive' } } },
            { company: { spcode: { startsWith: 'SA', mode: 'insensitive' } } },
            { exhibition: { spcode: { startsWith: 'AD', mode: 'insensitive' } } },
            { exhibition: { spcode: { startsWith: 'SA', mode: 'insensitive' } } },
            {
              AND: [
                { NOT: { bookingSource: 'STAFF_ASSISTED' } },
                { NOT: { bookedByUser: { role: 'STAFF' } } },
                { NOT: { payments: { some: { OR: [{ provider: 'OFFLINE_STAFF' }, { paymentMethod: { contains: 'STAFF', mode: 'insensitive' } }] } } } },
                { NOT: { user: { role: 'STAFF' } } },
                { NOT: { company: { spcode: { startsWith: 'SP', mode: 'insensitive' } } } },
                { NOT: { company: { spcode: { startsWith: 'ST', mode: 'insensitive' } } } },
              ],
            },
          ],
        });
      } else if (registeredByRole === 'STAFF') {
        // STAFF-registered: explicit bookedByUser role or STAFF_ASSISTED, or legacy staff attribution
        // Strictly exclude bookings made directly by ADMIN or SUPERADMIN
        andConditions.push({
          AND: [
            { NOT: { bookingSource: { in: ['ADMIN_DIRECT', 'SUPERADMIN_MANUAL'] } } },
            { NOT: { bookedByUser: { role: { in: ['ADMIN', 'SUPERADMIN'] } } } },
            {
              OR: [
                { bookingSource: 'STAFF_ASSISTED' },
                { bookedByUser: { role: 'STAFF' } },
                { user: { role: 'STAFF' } },
                { company: { spcode: { startsWith: 'ST', mode: 'insensitive' } } },
                { company: { spcode: { startsWith: 'SP', mode: 'insensitive' } } },
                { exhibition: { spcode: { startsWith: 'ST', mode: 'insensitive' } } },
                { exhibition: { spcode: { startsWith: 'SP', mode: 'insensitive' } } },
                { payments: { some: { OR: [{ provider: 'OFFLINE_STAFF' }, { paymentMethod: { contains: 'STAFF', mode: 'insensitive' } }] } } },
              ],
            },
          ],
        });
      } else {
        andConditions.push({
          OR: [
            { bookedByUser: { role: registeredByRole as any } },
            { user: { role: registeredByRole as any } },
            { company: { users: { some: { role: registeredByRole as any } } } },
          ],
        });
      }
    }
    if (search && search.trim()) {
      const q = search.trim();
      andConditions.push({
        OR: [
          { bookingReference: { contains: q, mode: 'insensitive' } },
          { company: { name: { contains: q, mode: 'insensitive' } } },
          { company: { contactPerson: { contains: q, mode: 'insensitive' } } },
          { company: { companyCode: { contains: q, mode: 'insensitive' } } },
          { company: { email: { contains: q, mode: 'insensitive' } } },
          { company: { mobile: { contains: q, mode: 'insensitive' } } },
          { exhibition: { title: { contains: q, mode: 'insensitive' } } },
          { stalls: { some: { stall: { stallNumber: { contains: q, mode: 'insensitive' } } } } },
        ],
      });
    }

    const where: Prisma.BookingWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const [bookings, total, aggregate, totalStallsCount] = await Promise.all([
      prisma.booking.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          stalls: { include: { stall: true } },
          exhibition: {
            select: {
              id: true,
              title: true,
              slug: true,
              edition: true,
              eventCode: true,
              city: true,
              state: true,
              venue: true,
              startDate: true,
              endDate: true,
              bookingEndDate: true,
              contractConfig: true,
            },
          },
          company: {
            select: {
              id: true,
              name: true,
              companyCode: true,
              regNo: true,
              spcode: true,
              contactPerson: true,
              mobile: true,
              email: true,
              address: true,
              city: true,
              state: true,
              country: true,
              pinCode: true,
              gstNumber: true,
              panNumber: true,
              industry: true,
              website: true,
              remarks: true,
              stallSpaceType: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              spcode: true,
            },
          },
          bookedByUser: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              spcode: true,
            },
          },
          payments: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              paymentReference: true,
              amount: true,
              currency: true,
              status: true,
              provider: true,
              paymentMethod: true,
              paymentMode: true,
              transactionId: true,
              razorpayPaymentId: true,
              razorpayOrderId: true,
              installmentType: true,
              chequeNumber: true,
              bankName: true,
              chequeDate: true,
              neftDate:true,
              referenceNote: true,
              paidAt: true,
              createdAt: true,
              invoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  grandTotal: true,
                  status: true,
                  createdAt: true,
                },
              },
              receipt: {
                select: {
                  id: true,
                  receiptNumber: true,
                  grandTotal: true,
                  createdAt: true,
                },
              },
            },
          },
          invoices: {
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              invoiceNumber: true,
              paymentId: true,
              grandTotal: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.booking.count({ where }),
      prisma.booking.aggregate({ where, _sum: { grandTotal: true, paidAmount: true, balanceAmount: true } }),
      prisma.bookingStall.count({ where: { booking: where } }),
    ]);

    const totalValue = Number(aggregate._sum.grandTotal || 0);
    const totalPaidValue = Number(aggregate._sum.paidAmount || 0);
    const totalBalanceValue = Number(aggregate._sum.balanceAmount || 0);

    return {
      bookings,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        totalValue,
        totalPaidValue,
        totalBalanceValue,
        totalStallsCount,
      },
    };
  }

  /**
   * CANCEL A BOOKING & RELEASE ASSOCIATED STALLS
   * Called when checkout is abandoned/dropped, user clicks exit/back, or cancels voluntarily.
   */
  static async cancelBooking(
    bookingId: string,
    user?: AuthenticatedRequest['user'],
    _reason?: string
  ) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        stalls: { include: { stall: true } },
        payments: true,
        company: { select: { spcode: true } },
      },
    });

    if (!booking) {
      throw ApiError.notFound('Booking not found.');
    }

    // If already cancelled, return success idempotently
    if (booking.status === BookingStatus.CANCELLED) {
      return {
        booking,
        releasedStallCount: 0,
        message: 'Booking is already cancelled.',
      };
    }

    // Only allow cancellation of unconfirmed bookings, OR if user is ADMIN / SUPERADMIN / owning STAFF
    const isPrivileged =
      user?.role === 'ADMIN' ||
      user?.role === 'SUPERADMIN' ||
      (user?.role === 'STAFF' && canStaffAccessBooking(user, booking));

    if (user?.role === 'STAFF' && !canStaffAccessBooking(user, booking)) {
      throw ApiError.forbidden('You do not have permission to cancel this booking.');
    }

    // Check ownership before status checks so unauthorized users get 403 Forbidden instead of 400 Bad Request
    if (user && !isPrivileged) {
      const isCompanyMatch = Boolean(user.companyId && booking.companyId === user.companyId);
      const userEmail = user.email?.trim().toLowerCase();
      const bookingEmail = booking.contactEmail?.trim().toLowerCase();
      const isOwner =
        booking.userId === user.userId ||
        (!booking.userId &&
          Boolean(bookingEmail) &&
          Boolean(userEmail) &&
          bookingEmail === userEmail);

      if (!isCompanyMatch || !isOwner) {
        throw ApiError.forbidden('You do not have permission to cancel this booking.');
      }
    }

    if (booking.status === BookingStatus.CONFIRMED && !isPrivileged) {
      throw ApiError.badRequest(
        'Confirmed bookings cannot be cancelled via checkout. Please contact the exhibition administrator.'
      );
    }

    const stallIds = booking.stalls.map((s) => s.stallId);

    const updated = await prisma.$transaction(async (tx) => {
      // 1. Mark booking as CANCELLED
      const updatedBooking = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: BookingStatus.CANCELLED,
        },
      });

      // 2. Release stalls back to AVAILABLE (only if not already booked confirmed)
      if (stallIds.length > 0) {
        await tx.stall.updateMany({
          where: {
            id: { in: stallIds },
            status: {
              in: [
                StallStatus.PAYMENT_PENDING,
                StallStatus.TEMPORARILY_HELD,
                StallStatus.BOOKING_IN_PROGRESS,
              ],
            },
          },
          data: {
            status: StallStatus.AVAILABLE,
            heldUntil: null,
            heldByUserId: null,
          },
        });
      }

      // 3. Mark any PENDING payment records as FAILED
      await tx.payment.updateMany({
        where: {
          bookingId: booking.id,
          status: PaymentStatus.PENDING,
        },
        data: {
          status: PaymentStatus.FAILED,
        },
      });

      return updatedBooking;
    });

    return {
      booking: updated,
      releasedStallCount: stallIds.length,
      message: 'Booking cancelled and stalls released successfully.',
    };
  }

  /**
   * Idempotent backfill for historical bookings missing snapshot data.
   * Uses current master company profile and associated primary user as best-effort fallback.
   * Only updates bookings where billingName or contactEmail is currently NULL.
   * Preserves existing booking, invoice, and payment records without data mutation.
   */
  static async backfillHistoricalSnapshots(): Promise<{ totalProcessed: number; updated: number }> {
    const unbackfilled = await prisma.booking.findMany({
      where: {
        OR: [
          { billingName: null },
          { contactEmail: null },
        ],
      },
      include: {
        company: {
          include: {
            users: {
              where: { isActive: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    let updated = 0;

    for (const b of unbackfilled) {
      if (!b.company) continue;

      const comp = b.company;
      const primaryUser = comp.users.length === 1
        ? comp.users[0]
        : (comp.users.find((u) => u.email.toLowerCase() === comp.email.toLowerCase()) || comp.users[0]);

      await prisma.booking.update({
        where: { id: b.id },
        data: {
          contactPerson: b.contactPerson ?? primaryUser?.name ?? comp.contactPerson,
          contactEmail: b.contactEmail ?? primaryUser?.email ?? comp.email,
          contactPhone: b.contactPhone ?? primaryUser?.phone ?? comp.mobile,

          billingName: b.billingName ?? comp.name,
          billingGst: b.billingGst ?? comp.gstNumber,
          billingPan: b.billingPan ?? comp.panNumber,
          billingAddress: b.billingAddress ?? comp.address,
          billingCity: b.billingCity ?? comp.city,
          billingState: b.billingState ?? comp.state,
          billingPinCode: b.billingPinCode ?? comp.pinCode,
          billingCountry: b.billingCountry ?? comp.country ?? 'India',

          userId: b.userId ?? primaryUser?.id ?? null,
        },
      });

      updated++;
    }

    return { totalProcessed: unbackfilled.length, updated };
  }

  /**
   * Delete an unpaid, cancelled, or expired booking (Super Admin only).
   * Releases associated stalls and removes the booking record.
   */
  static async deleteBooking(bookingId: string) {
    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        stalls: { include: { stall: true } },
        payments: true,
        company: { select: { spcode: true } },
      },
    });

    if (!booking) {
      throw ApiError.notFound('Booking not found.');
    }

    const paidAmount = Number(booking.paidAmount || 0);
    const hasSuccessfulPayment = booking.payments?.some((p) => p.status === PaymentStatus.SUCCESS);

    // Safeguard: bookings with actual received payments cannot be deleted
    if (
      paidAmount > 0 ||
      hasSuccessfulPayment ||
      booking.paymentStatus === BookingPaymentStatus.PAID_FULL ||
      booking.paymentStatus === BookingPaymentStatus.PARTIALLY_PAID
    ) {
      throw ApiError.badRequest(
        `Cannot delete booking ${booking.bookingReference} because it has verified received payments (₹${paidAmount.toLocaleString('en-IN')}). Only unpaid, cancelled, or expired bookings can be deleted.`
      );
    }

    // Must be UNPAID, CANCELLED, EXPIRED, or INITIATED
    const eligiblePaymentStatuses: BookingPaymentStatus[] = [BookingPaymentStatus.UNPAID];
    const eligibleBookingStatuses: BookingStatus[] = [
      BookingStatus.CANCELLED,
      BookingStatus.EXPIRED,
      BookingStatus.INITIATED,
      BookingStatus.PENDING_PAYMENT,
      BookingStatus.HELD,
    ];

    if (!eligiblePaymentStatuses.includes(booking.paymentStatus) && !eligibleBookingStatuses.includes(booking.status)) {
      throw ApiError.badRequest(
        `Cannot delete booking with status "${booking.status}" and payment status "${booking.paymentStatus}". Only unpaid or cancelled bookings can be deleted.`
      );
    }

    const stallIds = booking.stalls.map((s) => s.stallId);

    await prisma.$transaction(async (tx) => {
      // 1. Release stalls back to AVAILABLE if not in another active booking
      if (stallIds.length > 0) {
        for (const stallId of stallIds) {
          const otherActive = await tx.bookingStall.findFirst({
            where: {
              stallId,
              bookingId: { not: bookingId },
              booking: {
                isDeleted: false,
                status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT, BookingStatus.HELD] },
              } as any,
            },
          });

          if (!otherActive) {
            await tx.stall.update({
              where: { id: stallId },
              data: {
                status: StallStatus.AVAILABLE,
                heldUntil: null,
                heldByUserId: null,
              },
            });
          }
        }
      }

      // 2. Soft delete related payments, invoices, and the booking itself
      const now = new Date();
      await tx.payment.updateMany({
        where: { bookingId },
        data: { isDeleted: true, deletedAt: now } as any,
      });
      await tx.invoice.updateMany({
        where: { bookingId },
        data: { isDeleted: true, deletedAt: now } as any,
      });
      await tx.booking.update({
        where: { id: bookingId },
        data: {
          isDeleted: true,
          deletedAt: now,
          status: BookingStatus.CANCELLED,
        } as any,
      });
    });

    return {
      id: bookingId,
      bookingReference: booking.bookingReference,
      message: `Booking ${booking.bookingReference} deleted successfully.`,
    };
  }
}

