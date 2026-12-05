import { Prisma } from '@prisma/client';
import { TokenPayload } from '../../utils/jwt.js';
import { prisma } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { ReceiptPdfService } from '../../services/ReceiptPdfService.service.js';
import { BookingsService } from '../bookings/bookings.service.js';

const receiptInclude = {
  booking: {
    include: {
      company: true,
    },
  },
  payment: true,
} as const;

export class ReceiptService {
  /**
   * Verify caller is privileged or owns the booking/company before reading or generating a receipt.
   */
  private static assertReceiptAccess(
    user: TokenPayload | undefined,
    booking: { companyId: string; userId: string | null; contactEmail?: string | null }
  ) {
    if (!user) {
      throw ApiError.unauthorized('Authentication is required to access this receipt.');
    }

    const isPrivilegedUser = ['SUPERADMIN', 'ADMIN', 'STAFF'].includes(user.role);
    const isCompanyOwner = !!user.companyId && user.companyId === booking.companyId;
    const isBookingOwner =
      user.userId === booking.userId ||
      (!booking.userId &&
        !!booking.contactEmail &&
        !!user.email &&
        booking.contactEmail.trim().toLowerCase() === user.email.trim().toLowerCase());

    if (!isPrivilegedUser && !isCompanyOwner && !isBookingOwner) {
      throw ApiError.forbidden('You are not authorized to access this receipt.');
    }
  }

  /**
   * Auto-create a missing Receipt record for an existing SUCCESS payment in a race-safe transaction.
   */
  private static async ensureReceiptForPayment(payment: any) {
    try {
      return await prisma.$transaction(async (tx) => {
        const existing = await tx.receipt.findUnique({
          where: { paymentId: payment.id },
          include: receiptInclude,
        });
        if (existing) return existing;

        const created = await BookingsService.createReceipt(
          tx,
          payment.booking,
          payment,
          new Prisma.Decimal(payment.amount.toString())
        );

        return await tx.receipt.findUnique({
          where: { id: created.id },
          include: receiptInclude,
        });
      });
    } catch (err: any) {
      // Handle concurrent first-time requests hitting @unique(paymentId)
      if (err?.code === 'P2002') {
        return await prisma.receipt.findUnique({
          where: { paymentId: payment.id },
          include: receiptInclude,
        });
      }
      throw err;
    }
  }

  static async getReceiptById(
    receiptId: string,
    user?: TokenPayload
  ) {
    // 1. Validate receipt ID
    if (!receiptId) {
      throw ApiError.badRequest('Receipt ID is required.');
    }

    const trimmedId = receiptId.trim();
    const parsedNum = /^\d+$/.test(trimmedId) ? Number(trimmedId) : NaN;
    const isValidReceiptNum =
      Number.isSafeInteger(parsedNum) && parsedNum > 0 && parsedNum <= 2147483647;

    // 2. Fetch existing receipt by receipt ID, payment ID, payment reference, or receipt number
    let receipt = await prisma.receipt.findFirst({
      where: {
        OR: [
          { id: trimmedId },
          { paymentId: trimmedId },
          { payment: { paymentReference: trimmedId } },
          ...(isValidReceiptNum ? [{ receiptNumber: parsedNum }] : []),
        ],
      },
      include: receiptInclude,
    });

    // 3. Fallback: look up Payment directly and auto-create a Receipt for legacy/backfilled SUCCESS payments
    if (!receipt) {
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [{ id: trimmedId }, { paymentReference: trimmedId }],
        },
        include: {
          receipt: { include: receiptInclude },
          booking: { include: { company: true } },
        },
      });

      if (payment?.booking) {
        this.assertReceiptAccess(user, payment.booking);

        if (payment.receipt) {
          receipt = payment.receipt;
        } else if (payment.status === 'SUCCESS') {
          receipt = await this.ensureReceiptForPayment(payment);
        } else {
          throw ApiError.badRequest('Payment bill / receipt is only available for completed payments.');
        }
      }
    }

    // 4. Fallback: look up Booking directly and resolve/auto-create Receipt for its latest SUCCESS payment
    if (!receipt) {
      const booking = await prisma.booking.findFirst({
        where: {
          OR: [{ id: trimmedId }, { bookingReference: trimmedId }],
        },
        include: {
          company: true,
          receipts: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: receiptInclude,
          },
          payments: {
            where: { status: 'SUCCESS' },
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              booking: { include: { company: true } },
            },
          },
        },
      });

      if (booking) {
        this.assertReceiptAccess(user, booking);

        if (booking.receipts.length > 0) {
          receipt = booking.receipts[0];
        } else if (booking.payments.length > 0) {
          receipt = await this.ensureReceiptForPayment(booking.payments[0]);
        }
      }
    }

    // 5. Receipt not found
    if (!receipt) {
      throw ApiError.notFound('Receipt not found.');
    }

    // 6. Ownership / authorization check
    this.assertReceiptAccess(user, receipt.booking);

    // 7. Return existing receipt with related data
    return {
      id: receipt.id,
      receiptNumber: receipt.receiptNumber,
      createdAt: receipt.createdAt,
      totalAmount: receipt.totalAmount,
      taxAmount: receipt.taxAmount,
      grandTotal: receipt.grandTotal,
      updatedAt: receipt.updatedAt,
      company: receipt.booking.company,
      booking: receipt.booking,
      payment: receipt.payment,
    };
  }

    private static pdfCache = new Map<string, { buffer: Buffer; cachedAt: number }>();

    static clearPdfCache() {
        this.pdfCache.clear();
    }

    static async generateReceiptPdf(receiptId: string, user?: TokenPayload) {


        // Ownership/authorization is checked first inside getInvoiceById
        const receipt: any = await this.getReceiptById(receiptId, user);
        const bookingUpdatedAt = receipt.booking?.updatedAt?.getTime() || 0;
        const cacheKey = `${receipt.id}_${receipt.updatedAt?.getTime() || 0}_${bookingUpdatedAt}`;
        const cached = this.pdfCache.get(cacheKey);
        if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 30) {
            return cached.buffer;
        }

        const pdfData = ReceiptPdfService.buildReceiptPdfData(receipt, receipt.booking, receipt.payment);

        const buffer = await ReceiptPdfService.generateReceiptPdf(pdfData);
        this.pdfCache.set(cacheKey, { buffer, cachedAt: Date.now() });
        return buffer;
    }

}