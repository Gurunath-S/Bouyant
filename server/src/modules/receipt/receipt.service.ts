import { TokenPayload } from '../../utils/jwt.js';
import { prisma } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { ReceiptPdfService } from '../../services/ReceiptPdfService.service.js';
export class ReceiptService{

   static async getReceiptById(
  receiptId: string,
  user?: TokenPayload
) {
  // 1. Validate receipt ID
  if (!receiptId) {
    throw ApiError.badRequest("Receipt ID is required.");
  }

  // 2. Fetch only the existing receipt
  const receipt = await prisma.receipt.findUnique({
    where: {
      id: receiptId,
    },
    include: {
      booking: {
        include: {
          company: true,
        },
      },

      payment: true,
    },

  });



  // 3. Receipt not found
  if (!receipt) {
    throw ApiError.notFound("Receipt not found.");
  }

  // 4. Ownership / authorization check
  if (user) {
    const isPrivilegedUser = [
      "SUPERADMIN",
      "ADMIN",
      "STAFF",
    ].includes(user.role);

    const isCompanyOwner =
      !!user.companyId &&
      user.companyId === receipt.booking.companyId;

    const isBookingOwner =
      user.userId === receipt.booking.userId;

    if (
      !isPrivilegedUser &&
      !isCompanyOwner &&
      !isBookingOwner
    ) {
      throw ApiError.forbidden(
        "You are not authorized to access this receipt."
      );
    }
  } else {
    throw ApiError.unauthorized(
      "Authentication is required to access this receipt."
    );
  }

  // 5. Return existing receipt with related data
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

        const pdfData = ReceiptPdfService.buildReceiptPdfData(receipt,receipt.booking,receipt.payment);

        const buffer = await ReceiptPdfService.generateReceiptPdf(pdfData);
        this.pdfCache.set(cacheKey, { buffer, cachedAt: Date.now() });
        return buffer;
      }

}