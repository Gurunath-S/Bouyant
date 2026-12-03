import { prisma } from '../../config/db.js';
import { ApiError } from '../../utils/apiError.js';
import { InvoicePdfService } from '../../services/InvoicePdfService.js';
import { normalizePagination } from '../../utils/pagination.js';
import { TokenPayload } from '../../utils/jwt.js';
import { hasUserPermission, Permissions } from '../../config/permissions.js';

export class InvoicesService {
  static async getInvoiceById(identifier: string, user?: TokenPayload) {
    // 1. Direct match by Invoice ID, Invoice Number, or Payment ID / Reference
    let invoice: any = await prisma.invoice.findFirst({
      where: {
        isDeleted: false,
        OR: [
          { id: identifier },
          { invoiceNumber: identifier },
          { paymentId: identifier },
          { payment: { paymentReference: identifier } },
        ],
      } as any,
      include: {
        company: true,
        payment: true,
        booking: {
          include: {
            stalls: { include: { stall: true } },
            exhibition: true,
            payments: {
              where: { status: 'SUCCESS' },
              orderBy: { createdAt: 'asc' },
            },
            invoices: {
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
    });

    // 2. If not found, check if identifier matches a Payment directly
    if (!invoice) {
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [{ id: identifier }, { paymentReference: identifier }],
        },
        include: {
          invoice: {
            include: {
              company: true,
              payment: true,
              booking: {
                include: {
                  stalls: { include: { stall: true } },
                  exhibition: true,
                  payments: {
                    where: { status: 'SUCCESS' },
                    orderBy: { createdAt: 'asc' },
                  },
                  invoices: {
                    orderBy: { createdAt: 'desc' },
                  },
                },
              },
            },
          },
          booking: {
            include: {
              company: true,
              stalls: { include: { stall: true } },
              exhibition: true,
              payments: {
                where: { status: 'SUCCESS' },
                orderBy: { createdAt: 'asc' },
              },
              invoices: {
                orderBy: { createdAt: 'desc' },
              },
            },
          },
        },
      });

      if (payment) {
        if (payment.invoice) {
          invoice = payment.invoice;
        } else if (payment.status === 'SUCCESS' && payment.booking) {
          const isBookingFullyPaid =
            payment.booking.paymentStatus === 'PAID_FULL' &&
            Number(payment.booking.balanceAmount || 0) <= 0;
          if (!isBookingFullyPaid) {
            throw ApiError.badRequest(
              'Official Tax Invoice is only generated after full payment is completed.'
            );
          }

          // Auto-generate official tax invoice for fully settled booking
          const invoiceNum = `INV-${Date.now().toString().slice(-6)}`;
          invoice = await prisma.invoice.create({
            data: {
              invoiceNumber: invoiceNum,
              bookingId: payment.booking.id,
              companyId: payment.booking.companyId,
              paymentId: payment.id,
              totalAmount: payment.booking.totalAmount,
              taxAmount: payment.booking.taxAmount,
              grandTotal: payment.booking.grandTotal,
              status: 'PAID',
            },
            include: {
              company: true,
              payment: true,
              booking: {
                include: {
                  stalls: { include: { stall: true } },
                  exhibition: true,
                  payments: {
                    where: { status: 'SUCCESS' },
                    orderBy: { createdAt: 'asc' },
                  },
                  invoices: true,
                },
              },
            },
          });
        }
      }
    }

    // 3. If still not found, check if identifier matches a Booking directly
    if (!invoice) {
      const booking = await prisma.booking.findFirst({
        where: {
          OR: [{ id: identifier }, { bookingReference: identifier }],
        },
        include: {
          company: true,
          stalls: { include: { stall: true } },
          exhibition: true,
          payments: {
            where: { status: 'SUCCESS' },
            orderBy: { createdAt: 'desc' },
          },
          invoices: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (booking) {
        if (booking.invoices && booking.invoices.length > 0) {
          invoice = await prisma.invoice.findUnique({
            where: { id: booking.invoices[0].id },
            include: {
              company: true,
              payment: true,
              booking: {
                include: {
                  stalls: { include: { stall: true } },
                  exhibition: true,
                  payments: {
                    where: { status: 'SUCCESS' },
                    orderBy: { createdAt: 'asc' },
                  },
                  invoices: {
                    orderBy: { createdAt: 'desc' },
                  },
                },
              },
            },
          });
        } else {
          const isBookingFullyPaid =
            booking.paymentStatus === 'PAID_FULL' &&
            Number(booking.balanceAmount || 0) <= 0;
          if (!isBookingFullyPaid) {
            throw ApiError.badRequest(
              'Official Tax Invoice is only generated after full payment is completed.'
            );
          }

          // Auto-generate invoice for fully settled booking
          const invoiceNum = `INV-${Date.now().toString().slice(-6)}`;
          invoice = await prisma.invoice.create({
            data: {
              invoiceNumber: invoiceNum,
              bookingId: booking.id,
              companyId: booking.companyId,
              paymentId: booking.payments?.[0]?.id || null,
              totalAmount: booking.totalAmount,
              taxAmount: booking.taxAmount,
              grandTotal: booking.grandTotal,
              status: 'PAID',
            },
            include: {
              company: true,
              payment: true,
              booking: {
                include: {
                  stalls: { include: { stall: true } },
                  exhibition: true,
                  payments: {
                    where: { status: 'SUCCESS' },
                    orderBy: { createdAt: 'asc' },
                  },
                  invoices: true,
                },
              },
            },
          });
        }
      }
    }

    if (!invoice) {
      throw ApiError.notFound('Invoice or bill not found.');
    }

    // Enforce authorization and tenant isolation if user context is provided
    if (user) {
      const isPrivileged =
        user.role === 'SUPERADMIN' ||
        user.role === 'ADMIN' ||
        user.role === 'STAFF' ||
        hasUserPermission(user, Permissions.INVOICE_MANAGE);

      if (!isPrivileged) {
        if (user.role === 'CLIENT') {
          let userCompanyId = user.companyId;
          if (!userCompanyId && user.userId) {
            const dbUser = await prisma.user.findUnique({
              where: { id: user.userId },
              select: { companyId: true },
            });
            userCompanyId = dbUser?.companyId || null;
          }

          const invoiceBooking = (invoice as any).booking;
          if (
            !userCompanyId ||
            (invoice.companyId !== userCompanyId &&
              invoiceBooking?.companyId !== userCompanyId &&
              invoiceBooking?.userId !== user.userId)
          ) {
            throw ApiError.forbidden('Not authorized to access this invoice.');
          }
        } else {
          // Any other unprivileged role
          throw ApiError.forbidden('Not authorized to access this invoice.');
        }
      }
    }

    return invoice;
  }

static async listUserInvoices(userOrUserId: TokenPayload | string,search:string='',page: number = 1,
  limit: number = 10) {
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
            invoices: [],
            total: 0,
            page,
            limit,
            totalPages: 0,
        };
    }

    // Invoices are only given/shown if payment actually happened
    const whereClause: any = {
      companyId,
      isDeleted: false,
      OR: [
        { payment: { status: 'SUCCESS' } },
        { status: 'PAID' },
      ],
    };

    // Client user isolation: strictly show only their own company & representative bookings' invoices
    if (isClient) {
      whereClause.companyId = companyId;
      whereClause.booking = {
        companyId,
        OR: [
          ...(userId ? [{ userId }] : []),
          ...(userEmail
            ? [
                {
                  contactEmail: { equals: userEmail, mode: 'insensitive' as const },
                },
              ]
            : []),
        ],
      };
    }
   const searchText = search.trim();

if (searchText) {
  whereClause.AND = [
    {
      OR: [
        {
          invoiceNumber: {
            contains: searchText,
            mode: 'insensitive',
          },
        },
        {
          id: {
            contains: searchText,
            mode: 'insensitive',
          },
        },
        {
          booking: {
            is: {
              exhibition: {
                is: {
                  title: {
                    contains: searchText,
                    mode: 'insensitive',
                  },
                },
              },
            },
          },
        },
      ],
    },
  ];
}
    const skip = (page - 1) * limit;

const [invoices, total] = await Promise.all([
  prisma.invoice.findMany({
    where: whereClause,
    skip,
    take: limit,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: {
      company: {
        select: { name: true },
      },
      payment: true,
      booking: {
        include: {
          stalls: {
            include: {
              stall: {
                select: {
                  stallNumber: true,
                  category: true,
                },
              },
            },
          },
          exhibition: {
            select: { title: true },
          },
        },
      },
    },
  }),

  prisma.invoice.count({
    where: whereClause,
  }),
]);

  return {
      invoices,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
  };
  }
  private static pdfCache = new Map<string, { buffer: Buffer; cachedAt: number }>();

  static clearPdfCache() {
    this.pdfCache.clear();
  }

  static async generateInvoicePdf(invoiceId: string, user?: TokenPayload) {
    // Ownership/authorization is checked first inside getInvoiceById
    const invoice: any = await this.getInvoiceById(invoiceId, user);
    const bookingUpdatedAt = invoice.booking?.updatedAt?.getTime() || 0;
    const cacheKey = `${invoice.id}_${invoice.updatedAt?.getTime() || 0}_${bookingUpdatedAt}`;
    const cached = this.pdfCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 30) {
      return cached.buffer;
    }

    const pdfData = InvoicePdfService.buildInvoicePdfData(invoice, invoice.booking);
    const buffer = await InvoicePdfService.generateInvoicePdf(pdfData);
    this.pdfCache.set(cacheKey, { buffer, cachedAt: Date.now() });
    return buffer;
  }

  static async listAllInvoices(
    options?: { page?: number | string; limit?: number | string; search?: string; status?: string; method?: string; staffUserId?: string; } | number,
    limitArg?: number
  ) {
    let rawPage: any;
    let rawLimit: any;
    let search = '';
    let status: string | undefined;
    let method: string | undefined;

    if (options && typeof options === 'object') {
      rawPage = options.page;
      rawLimit = options.limit;
      search = options.search || '';
      status = options.status;
      method = options.method;
    } else if (options !== undefined) {
      rawPage = options;
      rawLimit = limitArg;
    }

    const andConditions: any[] = [
      { isDeleted: false },
    ];

      // 👇 ADD THIS: Filter invoices by staff's own bookings
    if (options && typeof options === 'object' && options.staffUserId) {
      andConditions.push({
        booking: {
          OR: [
            { bookedByUserId: options.staffUserId },
            { userId: options.staffUserId },
          ],
        },
      });
    }
    if (search && search.trim()) {
      const q = search.trim();
      andConditions.push({
        OR: [
          { invoiceNumber: { contains: q, mode: 'insensitive' } },
          { company: { name: { contains: q, mode: 'insensitive' } } },
          { booking: { bookingReference: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    if (status && status !== 'ALL') {
      andConditions.push({ status: status as any });
    }

    if (method && method !== 'ALL') {
           if (method === 'CASH') {
        andConditions.push({
          OR: [
            { payment: { paymentMode: 'CASH' } },
            {
              payment: {
                provider: 'OFFLINE_ADMIN',
                NOT: {
                  OR: [
                    { paymentMode: 'CHEQUE' },
                    { paymentMethod: { startsWith: 'CHEQUE' } },
                  ],
                },
              },
            },
            {
              booking: {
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
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        });
      } else if (method === 'ONLINE') {
        andConditions.push({
          OR: [
            { payment: { paymentMode: 'ONLINE_RAZORPAY' } },
            { payment: { provider: 'RAZORPAY' } },
            { booking: { payments: { some: { OR: [{ paymentMode: 'ONLINE_RAZORPAY' }, { provider: 'RAZORPAY' }] } } } },
          ],
        });
      }else if (method === 'CHEQUE') {
        andConditions.push({
          OR: [
            { payment: { paymentMode: 'CHEQUE' } },
            { payment: { paymentMethod: { startsWith: 'CHEQUE' } } },
            { booking: { payments: { some: { OR: [{ paymentMode: 'CHEQUE' }, { paymentMethod: { startsWith: 'CHEQUE' } }] } } } },
          ],
        });
      }
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    if (rawPage !== undefined || rawLimit !== undefined) {
      const { page, limit, skip } = normalizePagination(rawPage, rawLimit, 10, 100);
      const [invoices, total, aggregate] = await Promise.all([
        prisma.invoice.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            company: { select: { name: true, companyCode: true } },
            payment: {
              select: {
                id: true,
                paymentReference: true,
                paymentMode: true,
                paymentMethod: true,
                provider: true,
                status: true,
                chequeNumber: true,
                bankName: true,
              },
            },
            booking: {
              include: {
                stalls: { include: { stall: { select: { stallNumber: true } } } },
                exhibition: { select: { title: true } },
                payments: {
                  where: { status: 'SUCCESS' },
                  select: {
                    id: true,
                    paymentReference: true,
                    paymentMode: true,
                    paymentMethod: true,
                    provider: true,
                    status: true,
                    chequeNumber: true,
                    bankName: true,
                  },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
              },
            },
          },
        }),
        prisma.invoice.count({ where }),
        prisma.invoice.aggregate({ where, _sum: { grandTotal: true } }),
      ]);

      return {
        invoices,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        totalGrandTotal: Number(aggregate._sum.grandTotal || 0),
      };
    }

    return await prisma.invoice.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        company: { select: { name: true, companyCode: true } },
        payment: {
          select: {
            id: true,
            paymentReference: true,
            paymentMode: true,
            paymentMethod: true,
            provider: true,
            status: true,
            chequeNumber: true,
            bankName: true,
          },
        },
        booking: {
          include: {
            stalls: { include: { stall: { select: { stallNumber: true } } } },
            exhibition: { select: { title: true } },
            payments: {
              where: { status: 'SUCCESS' },
              select: {
                id: true,
                paymentReference: true,
                paymentMode: true,
                paymentMethod: true,
                provider: true,
                status: true,
                chequeNumber: true,
                bankName: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });
  }
}

