import { prisma } from '../config/db.js';
import { EmailService, type AccountCredentialsEmailPayload } from './email.service.js';
import { InvoicePdfService } from './InvoicePdfService.js';
import { WhatsappService } from './whatsapp.service.js'; 
import { Prisma } from '@prisma/client';
import { ReceiptPdfService } from './ReceiptPdfService.service.js';

export class PaymentNotificationService {

static async sendPaymentEmails(emailData: {
  booking: any;
  payment: any;
  invoice: any | null;
  receipt: any|  null;
  paymentAmount: Prisma.Decimal;
  finalBalance: Prisma.Decimal;
  newPaidAmount?: Prisma.Decimal;
  isInitialPayment?: boolean;
  isRejectedCheque?:boolean
  isRejectedNeft?: boolean;
  rejectionReason?:string
  initialCredentials?: AccountCredentialsEmailPayload | null;
}): Promise<void> {
  const {
    booking,
    payment,
    invoice,
    receipt,
    paymentAmount,
    finalBalance,
    newPaidAmount,
    isInitialPayment = true,
    isRejectedCheque=false,
    isRejectedNeft = false,
    rejectionReason,
    initialCredentials = null,
  } = emailData;

  setImmediate(async () => {
    try {
      // 1. Calculate payment summary
      const grandTotalNum = Number(booking.grandTotal || 0);
      // 👇 isRejectedCheque or isPendingCheque aana cheque amount-ah add panna koodadhu!
           // 1. Cheque payment-aa nu check panrom
   const isCheque = payment.paymentMode === 'CHEQUE';
   const isPendingCheque = isCheque && payment.status === 'PENDING';
   const isNeft = payment.paymentMode === 'ONLINE_NEFT';
   const isPendingNeft = isNeft && payment.status === 'PENDING';

   const isPendingOffline = isPendingCheque || isPendingNeft;
   const isRejectedOffline = isRejectedCheque || isRejectedNeft;

   const cumulativePaidNum = (isRejectedOffline || isPendingOffline)
      ? Number(booking.paidAmount || 0)
      : newPaidAmount
      ? newPaidAmount.toNumber()
      : Number(booking.paidAmount || 0) + paymentAmount.toNumber();

      const calculatedPercentage =
        grandTotalNum > 0
          ? Math.min(
              100,
              Math.round((cumulativePaidNum / grandTotalNum) * 100)
            )
          : 100;

      const isBalancePayment = !isInitialPayment;


    // 2. Direct-aa Payment table columns-la irundhe details edukrom:
    const chequeDetails = isCheque && payment.chequeNumber ? {
      chequeNumber: payment.chequeNumber,
      bankName: payment.bankName || 'N/A',
      chequeDate: payment.chequeDate 
        ? new Date(payment.chequeDate).toISOString().slice(0, 10) 
        : '',
    } : undefined;
    const neftDetails = isNeft ? {
      bankName: payment.bankName || 'N/A',
      neftDate: payment.neftDate
        ? new Date(payment.neftDate).toISOString().slice(0, 10)
        : '',
    } : undefined;

     const isFullyPaid =
    !isPendingOffline &&
    !isRejectedOffline &&
    (finalBalance ? finalBalance.lte(0) : Number(booking.balanceAmount || 0) <= 0);

      const invoiceNumber =
        isFullyPaid && invoice?.invoiceNumber
          ? invoice.invoiceNumber
          : isFullyPaid
          ? `INV-${booking.bookingReference}`
          : 'Pending Full Payment';

      // 2. Generate invoice PDF ONLY when full payment is completed
      let pdfBuffer: Buffer | null = null;
      let receiptBuffer:Buffer|null=null;

      if (invoice && isFullyPaid) {
        try {
          const pdfData =
            InvoicePdfService.buildInvoicePdfData(invoice, booking);

          pdfBuffer =
            await InvoicePdfService.generateInvoicePdf(pdfData);
        } catch (err: any) {
          console.error(
            'Invoice PDF generation failed:',
            err?.message || err
          );
        }
      }

      if (receipt && !isFullyPaid) {
         try {
          const pdfData =ReceiptPdfService.buildReceiptPdfData(receipt,receipt.booking,receipt.payment);

          receiptBuffer =
            await ReceiptPdfService.generateReceiptPdf(pdfData);
        } catch (err: any) {
          console.error(
            'Receipt PDF generation failed:',
            err?.message || err
          );
        }
      }

      // 3. Prepare booking and company details
      const stalls = (booking.stalls || []).map((s: any) => ({
        stallNumber: s.stall?.stallNumber || s.stallId,
        category: s.stall?.category || 'Standard',
      }));

      const comp = booking.company;

      const bookingOwnerUser =
        comp?.users?.find(
          (u: any) => u.id === booking.userId
        ) || comp?.users?.[0];

      const billingName =
        booking.billingName?.trim() ||
        comp?.name ||
        'Exhibitor';

      const contactPerson =
        booking.contactPerson?.trim() ||
        comp?.contactPerson ||
        comp?.name ||
        'Exhibitor';

      const contactEmail =
        booking.contactEmail?.trim() ||
        bookingOwnerUser?.email ||
        comp?.email ||
        '';

      const contactPhone =
        booking.contactPhone?.trim() ||
        comp?.mobile ||
        comp?.phone ||
        '';

      const billingGst =
        booking.billingGst?.trim() ||
        comp?.gstNumber ||
        undefined;
  
      const displayUsername =
        bookingOwnerUser?.username || null;

      const exhibitionTitle =
        booking.exhibition?.title ||
        'Exhibition Event';

      const paymentDate =
        payment.paidAt || new Date();

      // 4. Send customer confirmation email
      if (contactEmail) {
        try {
          await EmailService.sendBookingConfirmationEmail({
            toEmail: comp?.email || contactEmail,
            toName: contactPerson,
            companyName: billingName,
            bookingReference: booking.bookingReference,
            exhibitionTitle,
            stalls,
            invoiceNumber,
            paymentPercentage: calculatedPercentage,
            paymentAmount: paymentAmount.toNumber(),
            totalPaidAmount: cumulativePaidNum,
            grandTotal: grandTotalNum,
            taxAmount: Number(booking.taxAmount || 0),
            remainingBalance: finalBalance.toNumber(),
            isBalancePayment,
            paymentDate,
            paymentReference: payment.paymentReference,
            userName: displayUsername,
            pdfBuffer,
            receiptNumber: receipt?.receiptNumber ?? undefined,
            receiptBuffer,
            paymentMode: payment.paymentMode,
             isPendingCheque,
             chequeDetails,
             isRejectedCheque,
             isPendingNeft,
             neftDetails,
             isRejectedNeft,
             rejectionReason,
             nextPaymentDate: payment.nextPaymentDate||null
          });
        } catch (err: any) {
          console.error(
            'Customer confirmation email failed:',
            err?.message || err
          );
        }
      } else {
        console.warn(
          'Customer email skipped: no email address found.',
          booking.bookingReference
        );
      }

      if (initialCredentials && !isPendingOffline && !isRejectedOffline && payment.status === 'SUCCESS') {
        try {
          await EmailService.sendAccountCredentialsEmail(initialCredentials);
        } catch (credErr: any) {
          console.error(
            'Initial account credentials email dispatch failed:',
            credErr?.message || credErr
          );
        }
      }

      // 5. Find admin notification email addresses
      try {
        const adminEmails: string[] = [];

        if (booking.exhibition?.notificationEmails) {
          const parsed =
            booking.exhibition.notificationEmails
              .split(/[\s,;]+/)
              .map((email: string) => email.trim())
              .filter(
                (email: string) =>
                  email.length > 0 &&
                  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
              );

          adminEmails.push(...parsed);
        }

        const createdByEmail =
          booking.exhibition?.createdBy?.email;

        if (createdByEmail) {
          adminEmails.push(createdByEmail);
        }

        // Fallback to active admin users
        if (adminEmails.length === 0) {
          const adminUsers = await prisma.user.findMany({
            where: {
              role: {
                in: ['ADMIN', 'SUPERADMIN'],
              },
              isActive: true,
            },
            select: {
              email: true,
            },
          });

          adminUsers.forEach((admin) => {
            if (admin.email) {
              adminEmails.push(admin.email);
            }
          });
        }

        const uniqueAdminEmails = [
          ...new Set(
            adminEmails
              .map((email) => email.trim())
              .filter(Boolean)
          ),
        ];

        // 6. Send admin payment notification
        if (uniqueAdminEmails.length > 0) {
          await EmailService.sendPaymentAdminEmail({
            notificationEmails: uniqueAdminEmails,
            companyName: billingName,
            contactPerson,
            email: contactEmail || comp?.email,
            phone: contactPhone,
            gstNumber: billingGst,
            bookingReference: booking.bookingReference,
            exhibitionTitle,
            stalls: (booking.stalls || []).map((s: any) => ({
              stallNumber: s.stall?.stallNumber || s.stallId,
              category: s.stall?.category || 'Standard',
              price:
                s.price != null
                  ? Number(s.price)
                  : undefined,
            })),
            invoiceNumber,
            paymentPercentage: calculatedPercentage,
            paymentAmount: paymentAmount.toNumber(),
            remainingBalance: finalBalance.toNumber(),
            grandTotal: grandTotalNum,
            taxAmount: Number(booking.taxAmount || 0),
            paymentMethod:
              payment.paymentMethod || 'Online Gateway',
            paymentDate,
            paymentReference: payment.paymentReference,
            pdfBuffer,
            receiptNumber: receipt?.receiptNumber ?? undefined,
            receiptBuffer,
            paymentMode: payment.paymentMode,
            isPendingCheque,
            chequeDetails,
            isRejectedCheque,
            isPendingNeft,
            neftDetails,
            isRejectedNeft,
            rejectionReason,
            nextPaymentDate: payment.nextPaymentDate||null
          });
        }
        // 7. Send WhatsApp Booking Confirmation
         

      } catch (err: any) {
        console.error(
          'Admin payment email failed:',
          err?.message || err
        );
      }
    } catch (err: any) {
      console.error(
        'After-payment email processing failed:',
        err?.message || err
      );
    }

      // Only send invoice notification on WhatsApp when full payment is completed
      const isPendingCheque = payment.paymentMode === 'CHEQUE' && payment.status === 'PENDING';
      const isPendingNeft = payment.paymentMode === 'ONLINE_NEFT' && payment.status === 'PENDING';
      const isFullBalanceSettled = finalBalance ? finalBalance.lte(0) : Number(booking.balanceAmount || 0) <= 0;
      const canSendWhatsapp = !isPendingCheque && !isPendingNeft && !isRejectedCheque && !isRejectedNeft && payment.status === 'SUCCESS' && (isFullBalanceSettled ? invoice !== null : Boolean(receipt?.id));

      if (canSendWhatsapp) {
        try {
          // Calculate remaining balance number
          const balanceNum = finalBalance ? finalBalance.toNumber() : Number(booking.balanceAmount || 0);

          await WhatsappService.sendBookingConfirmation({
            booking,
            payment,
            invoice,
            receipt,
            paymentAmount: paymentAmount.toNumber(),
            balanceAmount: balanceNum,
            nextPaymentDate: payment.nextPaymentDate || booking.nextPaymentDate,
          });
        } catch (err: any) {
          console.error(
            'WhatsApp booking confirmation failed:',
            err?.message || err
          );
        }
      }
  });
}

}
