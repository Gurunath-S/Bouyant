import { Response } from 'express';
import { AuthenticatedRequest } from '../../middlewares/auth.js';
import { BookingsService } from './bookings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { sendResponse } from '../../utils/response.js';
import { ApiError } from '../../utils/apiError.js';
import { ContractPdfService } from '../../services/ContractPdfService.js';
import { EmailService } from '../../services/email.service.js';
import { prisma } from '../../config/db.js';

export class BookingsController {
 static create = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;

    const booking = await BookingsService.createBooking(user, req.body);

    const targetBookingId = (booking as any)?.data?.bookingId || (booking as any)?.id;

    if (targetBookingId) {
      NotificationsService.dispatchEvent({
        event: 'BOOKING_CREATED',
        bookingId: targetBookingId,
        userId: user?.userId,
      });
    }

    return sendResponse({
      res,
      statusCode: 201,
      message: 'Stall booking initiated. Please proceed to payment within 30 minutes.',
      data: booking,
    });
  };

  static myBookings = async (req: AuthenticatedRequest, res: Response) => {
    const bookings = await BookingsService.getUserBookings(req.user);
    return sendResponse({
      res,
      statusCode: 200,
      message: 'My bookings list retrieved.',
      data: bookings,
    });
  };

  static getById = async (req: AuthenticatedRequest, res: Response) => {
    const booking = await BookingsService.getBookingById(
      req.params.id,
      req.user
    );

    return sendResponse({
      res,
      statusCode: 200,
      message: 'Booking details retrieved.',
      data: booking,
    });
  };

  static getPublicSummary = async (req: any, res: Response) => {
    const booking = await BookingsService.getPublicBookingSummary(req.params.id);
    return sendResponse({
      res,
      statusCode: 200,
      message: 'Public booking summary retrieved.',
      data: booking,
    });
  };

  static listAll = async (req: AuthenticatedRequest, res: Response) => {
    const page = req.query.page;
    const limit = req.query.limit;
    const search = (req.query.search as string) || '';
    const status = req.query.status as string;
    const paymentStatus = req.query.paymentStatus as string;
    const hasBalanceOnly = req.query.hasBalanceOnly as string;
    const registeredByRole = req.query.registeredByRole as string;
    const exhibitionId = req.query.exhibitionId as string;
    const userId = req.query.userId as string;
        let bookedByUserId = req.query.bookedByUserId as string;
    if ((bookedByUserId === 'me' || req.user?.role === 'STAFF') && req.user?.userId) {
      bookedByUserId = req.user.userId;
    }
    const bookingSource = req.query.bookingSource as string;
    const paymentMethod = req.query.paymentMethod as string;

    const result = await BookingsService.listAllBookings({
      page,
      limit,
      search,
      status,
      paymentStatus,
      hasBalanceOnly,
      registeredByRole,
      exhibitionId,
      userId,
      bookedByUserId,
      bookingSource,
      staffSpcode: req.user?.spcode || undefined,
      paymentMethod,
    });
    return sendResponse({
      res,
      statusCode: 200,
      message: 'All bookings list retrieved.',
      data: result.bookings,
      meta: result.meta,
    });
  };

  static cancel = async (req: AuthenticatedRequest, res: Response) => {
    const bookingId = req.params.id;
    const user = req.user;
    const reason = req.body?.reason;
    if (!user) {
      throw ApiError.forbidden('You do not have permission to cancel this booking.');
    }
    const result = await BookingsService.cancelBooking(bookingId, user, reason);
    return sendResponse({
      res,
      statusCode: 200,
      message: result.message || 'Booking cancelled successfully.',
      data: result.booking,
    });
  };

  static delete = async (req: AuthenticatedRequest, res: Response) => {
    const bookingId = req.params.id;
    const result = await BookingsService.deleteBooking(bookingId);
    return sendResponse({
      res,
      statusCode: 200,
      message: result.message,
      data: result,
    });
  };

  static previewContractPdf = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user || !['SUPERADMIN', 'ADMIN', 'STAFF'].includes(user.role)) {
      throw ApiError.forbidden('Only SuperAdmin, Admin, and Staff can generate contract forms.');
    }

    const {
      exhibitionId,
      companyId,
      stallIds = [],
      paymentType = 'FULL',
      partialPercentage = 50,
      paymentMode = 'ONLINE_RAZORPAY',
      chequeDetails,
      onlineNeftDetails,
      discountAmount = 0,
      discountType = 'AMOUNT',
      referenceNote = '',
      stallSpaceType,
    } = req.body || {};

    if (!exhibitionId || !companyId || !Array.isArray(stallIds) || stallIds.length === 0) {
      throw ApiError.badRequest('Exhibition, company, and at least one stall are required for contract preview.');
    }

    const [exhibition, company, stalls, actor] = await Promise.all([
      prisma.exhibition.findUnique({ where: { id: exhibitionId } }),
      prisma.company.findUnique({ where: { id: companyId } }),
      prisma.stall.findMany({ where: { id: { in: stallIds } }, orderBy: { stallNumber: 'asc' } }),
      user.userId
        ? prisma.user.findUnique({ where: { id: user.userId }, select: { name: true, spcode: true } })
        : Promise.resolve(null),
    ]);

    if (!exhibition) throw ApiError.notFound('Exhibition not found.');
    if (!company) throw ApiError.notFound('Company not found.');

    const contractData = ContractPdfService.buildContractDataFromPreview({
      exhibition,
      company,
      stalls,
      paymentType: String(paymentType).toUpperCase() === 'PARTIAL' ? 'PARTIAL' : 'FULL',
      partialPercentage: Number(partialPercentage) || 50,
      paymentMode,
      chequeDetails,
      onlineNeftDetails,
      discountAmount: Number(discountAmount) || 0,
      discountType: discountType === 'PERCENT' ? 'PERCENT' : 'AMOUNT',
      referenceNote,
      organizerSpCode: actor?.spcode || user.spcode || undefined,
      organizerName: actor?.name || undefined,
      stallSpaceType: stallSpaceType ?? company.stallSpaceType ?? null,
    });

    const pdfBuffer = await ContractPdfService.generateContractPdf(contractData);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Contract-Preview.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    return res.end(pdfBuffer);
  };

  static downloadContractPdf = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user || !['SUPERADMIN', 'ADMIN', 'STAFF'].includes(user.role)) {
      throw ApiError.forbidden('Only SuperAdmin, Admin, and Staff can download contract forms.');
    }

    const booking: any = await BookingsService.getBookingById(req.params.id, user);
    const contractData = ContractPdfService.buildContractDataFromBooking(booking);
    const pdfBuffer = await ContractPdfService.generateContractPdf(contractData);
    const safeRef = String(booking.bookingReference || booking.id).replace(/[^a-zA-Z0-9_-]/g, '');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Contract-${safeRef}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    return res.end(pdfBuffer);
  };

  static sendContractToClient = async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user || !['SUPERADMIN', 'ADMIN', 'STAFF'].includes(user.role)) {
      throw ApiError.forbidden('Only SuperAdmin, Admin, and Staff can send contract forms to clients.');
    }

    const booking: any = await BookingsService.getBookingById(req.params.id, user);
    const targetEmail = (
      req.body?.email ||
      booking.contactEmail ||
      booking.company?.email ||
      ''
    ).trim();

    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      throw ApiError.badRequest('A valid exhibitor recipient email address is required to send the contract form.');
    }

    const contractData = ContractPdfService.buildContractDataFromBooking(booking);
    const pdfBuffer = await ContractPdfService.generateContractPdf(contractData);

    await EmailService.sendContractFormEmail({
      toEmail: targetEmail,
      toName: booking.contactPerson || booking.company?.contactPerson || booking.company?.name || 'Exhibitor',
      companyName: booking.billingName || booking.company?.name || 'Exhibitor Company',
      bookingReference: booking.bookingReference,
      exhibitionTitle: booking.exhibition?.title || 'Exhibition Event',
      stalls: (booking.stalls || []).map((bs: any) => bs.stall?.stallNumber || bs.stallId),
      grandTotal: Number(booking.grandTotal || 0),
      paidAmount: Number(booking.paidAmount || 0),
      balanceAmount: Number(booking.balanceAmount || 0),
      pdfBuffer,
      customMessage: req.body?.customMessage,
    });

    return sendResponse({
      res,
      statusCode: 200,
      message: `Contract form sent successfully to ${targetEmail}.`,
      data: {
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        sentTo: targetEmail,
      },
    });
  };
}


