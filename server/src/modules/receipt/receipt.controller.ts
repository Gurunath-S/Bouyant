import { Response } from 'express';
import { AuthenticatedRequest } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/apiError.js';
import { WhatsappService } from '../../services/whatsapp.service.js';
import { ReceiptService } from './receipt.service.js';

export class ReceiptController {

    //   static getById = async (req: AuthenticatedRequest, res: Response) => {
    //     if (!req.user) {
    //       throw ApiError.unauthorized('Authentication required.');
    //     }
    //     const invoice = await InvoicesService.getInvoiceById(req.params.id, req.user);

    //     return sendResponse({
    //       res,
    //       statusCode: 200,
    //       message: 'Invoice details retrieved.',
    //       data: invoice,
    //     });
    //   };

    // static myInvoices = async (req: AuthenticatedRequest, res: Response) => {
    //     if (!req.user) {
    //       throw ApiError.unauthorized('Authentication required.');
    //     }
    //       const search = String(req.query.search ?? "").trim();
    //       const page = Math.max(1, Number(req.query.page) || 1);
    //       const limit = Math.min(100,Math.max(1, Number(req.query.limit) || 10));


    //     const invoices = await InvoicesService.listUserInvoices(req.user,search,page,limit);
    //     return sendResponse({
    //       res,
    //       statusCode: 200,
    //       message: 'My invoices retrieved.',
    //       data: invoices,
    //     });
    //   };

    //   static listAll = async (req: AuthenticatedRequest, res: Response) => {
    //     const page = req.query.page as string | undefined;
    //     const limit = req.query.limit as string | undefined;
    //     const search = (req.query.search as string) || '';
    //     const status = req.query.status as string | undefined;
    //     const method = req.query.method as string | undefined;
    //     const isStaff = req.user?.role === 'STAFF';
    //     const staffUserId = isStaff ? req.user?.userId : undefined;
    //     const result = await InvoicesService.listAllInvoices({ page, limit, search, status, method,staffUserId });
    //     if (result && typeof result === 'object' && 'invoices' in result) {
    //       return sendResponse({
    //         res,
    //         statusCode: 200,
    //         message: 'All invoices list retrieved.',
    //         data: result.invoices,
    //         meta: {
    //           total: result.total,
    //           page: result.page,
    //           limit: result.limit,
    //           totalPages: result.totalPages,
    //           totalGrandTotal: result.totalGrandTotal,
    //         },
    //       });
    //     }

    //     return sendResponse({
    //       res,
    //       statusCode: 200,
    //       message: 'All invoices list retrieved.',
    //       data: result,
    //     });
    //   };

    static downloadReceipt = async (req: AuthenticatedRequest, res: Response) => {
        const { id } = req.params
        const authUser = (req as AuthenticatedRequest).user;
        const token = req.query.token as string | undefined;

        if (!authUser) {
            if (
                !token ||
                !WhatsappService.verifySignedToken(token, id)
            ) {
                throw ApiError.unauthorized(
                    'Invalid or expired receipt download link.'
                );
            }
        }

        const pdfBuffer = await ReceiptService.generateReceiptPdf(id, req.user);
        const cleanId = String(id || 'receipt').replace(/[^a-zA-Z0-9_-]/g, '');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="Receipt-${cleanId}.pdf"`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.end(pdfBuffer);
    };
}