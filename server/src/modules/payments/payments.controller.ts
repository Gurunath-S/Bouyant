import {Request,Response } from 'express';
import { AuthenticatedRequest } from '../../middlewares/auth.js';
import { PaymentsService } from './payments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { sendResponse } from '../../utils/response.js';
import { ApiError } from '../../utils/apiError.js';

export class PaymentsController {
  static verifyPayment = async (req:Request, res: Response) => {
    
    const result = await PaymentsService.verifyAndProcessPayment(req.body);

    // Trigger async notification dispatch after payment verification
    if (result.success && result.data?.bookingId) {
      NotificationsService.dispatchEvent({
        event: 'PAYMENT_RECEIVED',
        bookingId: result.data.bookingId,
        paymentId: result.data.paymentId,
      });
    }

    return sendResponse({
      res,
      statusCode: 200,
      message: 'Payment verified and booking confirmed!',
      data: result,
    });
  };

  static handleWebhook = async (req: Request, res: Response) => {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const rawBody = (req as any).rawBody;
    const result = await PaymentsService.handleWebhook(req.body, signature, rawBody);
    return res.status(200).json(result);
  };

   static async balancePayment(
	  req: AuthenticatedRequest,
	  res: Response
	) {
	  const { bookingId } = req.params;
    const { amount, nextDueDate } = req.body || {};

	  const result =
	    await PaymentsService.createBalancePaymentOrder(
	      bookingId,
        req.user,
        amount !== undefined && amount !== null ? Number(amount) : undefined,
        nextDueDate ? String(nextDueDate) : undefined
	    );

  res.status(201).json({
    success: true,
    message: 'Balance payment order created successfully.',
    data: result,
  });
}

  static listAll = async (req: AuthenticatedRequest, res: Response) => {
    const page = req.query.page as string | undefined;
    const limit = req.query.limit as string | undefined;
    const search = (req.query.search as string) || '';
    const status = (req.query.status as string) || '';
    const method = (req.query.method as string) || '';
    const plan = (req.query.plan as string) || '';
    
    const isStaff = req.user?.role === 'STAFF';
    const staffUserId = isStaff ? req.user?.userId : undefined;
       const staffSpcode = (isStaff ? req.user?.spcode : undefined) || undefined;
    const result = await PaymentsService.listPayments({
      page,
      limit,
      search,
      status,
      method,
      plan,
      staffUserId,   // 👈 Pass this
      staffSpcode,
    });
    return sendResponse({
      res,
      statusCode: 200,
      message: 'All payments retrieved.',
      data: result.payments,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        totalFilteredAmount: result.totalFilteredAmount,
      },
    });
  };

  static delete = async (req: AuthenticatedRequest, res: Response) => {
    const paymentId = req.params.id;
    const result = await PaymentsService.deletePayment(paymentId);
    return sendResponse({
      res,
      statusCode: 200,
      message: result.message,
      data: result,
    });
  };

  static async cashPayment(req:AuthenticatedRequest, res: Response) {
  if (!req.user) {
    throw ApiError.unauthorized(
      'Authentication is required.'
    );
  }

  const allowedRoles = [
    'SUPERADMIN',
    'ADMIN',
    'STAFF',
  ];

  if (!allowedRoles.includes(req.user.role)) {
    throw ApiError.forbidden(
      'Only SuperAdmin, Admin, and Staff can record cash payments.'
    );
  }

  const { bookingId, amount, nextDueDate,referenceNote} = req.body;

  const result = await PaymentsService.cashPayment({
    bookingId,
    amount,
    nextDueDate,
    referenceNote,
    user: req.user,
  });

  return res.status(200).json({
    success: true,
    message: 'Cash payment processed successfully.',
    data: result,
  });
}

  /**
   * SuperAdmin verifies or rejects offline cheque payments
   */
  static async verifyChequeAndNeft(req: AuthenticatedRequest, res: Response) {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication is required.');
    }

        // 🔒 SuperAdmin & Admin Access:
    if (req.user.role !== 'SUPERADMIN' && req.user.role !== 'ADMIN') {
      throw ApiError.forbidden('Access denied. Only SuperAdmin or Admin can verify or reject cheques.');
    }

    const { paymentId, status, rejectionReason} = req.body;

    const result = await PaymentsService.verifyChequeAndNeft({
      paymentId,
      status,
      rejectionReason,
      user: {
        role: req.user.role,
      },
    });

    return res.status(200).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  }
    /**
   * Admin / Staff records offline cheque for remaining balance
   */
  static async recordChequePayment(req: AuthenticatedRequest, res: Response) {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication is required.');
    }

    const { bookingId, amount, chequeNumber, bankName, chequeDate, referenceNote, nextDueDate ,paymentType} = req.body;

    const result = await PaymentsService.recordBalanceChequePayment({
      bookingId,
      amount,
      chequeNumber,
      bankName,
      chequeDate,
      referenceNote,
      nextDueDate,
      user: req.user,
      paymentType
    });

    return res.status(201).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  }

    /**
   * Admin / Staff records offline Online NEFT for remaining balance
   */
  static async recordNeftPayment(req: AuthenticatedRequest, res: Response) {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication is required.');
    }

    const { bookingId, amount, bankName, neftDate, referenceNote, nextDueDate, paymentType, hasTds, tdsAmount } = req.body;

    const result = await PaymentsService.recordBalanceNeftPayment({
      bookingId,
      amount,
      bankName,
      neftDate,
      referenceNote,
      nextDueDate,
      user: req.user,
      paymentType,
       hasTds,
       tdsAmount,
    });

    return res.status(201).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  }

}

