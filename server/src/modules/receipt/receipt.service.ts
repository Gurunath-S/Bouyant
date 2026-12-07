import { Prisma } from '@prisma/client';
import { TokenPayload } from '../../utils/jwt.js';
import { prisma } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { canStaffAccessBooking, StaffScopedBookingLike } from '../../config/permissions.js';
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
        booking: StaffScopedBookingLike & {
            companyId: string;
            userId: string | null;
            contactEmail?: string | null;
        },
        options?: { allowSignedPublicAccess?: boolean }
    ) {
        if (!user) {
            if (options?.allowSignedPublicAccess) {
                return;
            }
            throw ApiError.unauthorized('Authentication is required to access this receipt.');
        }

        if (user.role === 'SUPERADMIN' || user.role === 'ADMIN') {
            return;
        }

        if (user.role === 'STAFF') {
            if (!canStaffAccessBooking(user, booking)) {
                throw ApiError.forbidden('You are not authorized to access this receipt.');
            }
            return;
        }

        const isCompanyOwner = !!user.companyId && user.companyId === booking.companyId;
        const isBookingOwner =
            user.userId === booking.userId ||
            (!booking.userId &&
                !!booking.contactEmail &&
                !!user.email &&
                booking.contactEmail.trim().toLowerCase() === user.email.trim().toLowerCase());

        if (!isCompanyOwner && !isBookingOwner) {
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
        user?: TokenPayload,
        options?: { allowSignedPublicAccess?: boolean }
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
                this.assertReceiptAccess(user, payment.booking, options);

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
                this.assertReceiptAccess(user, booking, options);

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
        this.assertReceiptAccess(user, receipt.booking, options);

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

    static async generateReceiptPdf(
        receiptId: string,
        user?: TokenPayload,
        options?: { allowSignedPublicAccess?: boolean }
    ) {
        // Ownership/authorization is checked first inside getReceiptById
        const receipt: any = await this.getReceiptById(receiptId, user, options);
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

    static async listUserReceipts(
        userOrUserId: TokenPayload | string,
        search: string = '',
        page: number = 1,
        limit: number = 10
    ) {
        let companyId: string | null = null;
        let userId: string | null = null;
        let userEmail: string | null = null;
        let isClient = false;

        if (typeof userOrUserId === 'object' && userOrUserId !== null) {
            userId = userOrUserId.userId || null;
            userEmail = userOrUserId.email ? userOrUserId.email.toLowerCase().trim() : null;
            companyId = userOrUserId.companyId || null;
            isClient = userOrUserId.role === 'CLIENT';

            if ((!companyId || !userEmail) && userOrUserId.userId) {
                const dbUser = await prisma.user.findUnique({
                    where: { id: userOrUserId.userId },
                    select: { companyId: true, email: true },
                });
                if (!companyId) companyId = dbUser?.companyId || null;
                if (!userEmail && dbUser?.email) userEmail = dbUser.email.toLowerCase().trim();
            }
        } else if (typeof userOrUserId === 'string') {
            userId = userOrUserId;
            const dbUser = await prisma.user.findUnique({
                where: { id: userOrUserId },
                select: { companyId: true, email: true, role: true },
            });
            companyId = dbUser?.companyId || null;
            userEmail = dbUser?.email ? dbUser.email.toLowerCase().trim() : null;
            isClient = dbUser?.role === 'CLIENT';
        }

        if (!companyId) {
            return {
                receipts: [],
                total: 0,
                page,
                limit,
                totalPages: 0,
            };
        }

        const bookingFilter: any = {
            companyId,
            isDeleted: false,
        };

        if (isClient) {
            bookingFilter.OR = [
                ...(userId ? [{ userId }] : []),
                ...(userEmail
                    ? [{ contactEmail: { equals: userEmail, mode: 'insensitive' as const } }]
                    : []),
            ];
        }

        const whereClause: any = {
            booking: bookingFilter,
            payment: { status: 'SUCCESS' },
        };


        const searchText = search.trim();
        if (searchText) {
            const cleanedNumText = searchText.replace(/^#/, '');
            const numericSearch = Number(cleanedNumText);
            const isYearLike = !searchText.startsWith('#') && /^(19|20)\d{2}$/.test(cleanedNumText);
            const isPureReceiptNo =
                /^#?\d+$/.test(searchText) &&
                Number.isSafeInteger(numericSearch) &&
                numericSearch > 0 &&
                numericSearch <= 2147483647 &&
                !isYearLike;

            whereClause.AND = isPureReceiptNo
                ? [{ receiptNumber: numericSearch }]
                : [
                    {
                        OR: [
                            {
                                booking: {
                                    is: {
                                        bookingReference: { contains: searchText, mode: 'insensitive' },
                                    },
                                },
                            },
                            {
                                booking: {
                                    is: {
                                        exhibition: {
                                            is: { title: { contains: searchText, mode: 'insensitive' } },
                                        },
                                    },
                                },
                            },
                            {
                                payment: {
                                    is: {
                                        OR: [
                                            { paymentReference: { contains: searchText, mode: 'insensitive' } },
                                            { transactionId: { contains: searchText, mode: 'insensitive' } },
                                        ],
                                    },
                                },
                            },
                        ],
                    },
                ];
        }
        const skip = (page - 1) * limit;

        const [receipts, total] = await Promise.all([
            prisma.receipt.findMany({
                where: whereClause,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
                    booking: {
                        select: {
                            id: true,
                            bookingReference: true,
                            billingName: true,
                            exhibition: { select: { id: true, title: true } },
                            stalls: {
                                select: {
                                    stall: { select: { stallNumber: true } },
                                },
                            },
                        },
                    },
                    payment: {
                        select: {
                            id: true,
                            paymentReference: true,
                            amount: true,
                            paymentMode: true,
                            paymentMethod: true,
                            razorpayMethod: true,
                            transactionId: true,
                            razorpayPaymentId: true,
                            paidAt: true,
                            createdAt: true,
                        },
                    },
                },
            }),
            prisma.receipt.count({ where: whereClause }),
        ]);

        return {
            receipts,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }
}