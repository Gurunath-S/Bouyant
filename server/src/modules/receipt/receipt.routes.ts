import { Router } from 'express';
import { authenticateToken} from '../../middlewares/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { pdfDownloadLimiter } from '../../middlewares/rateLimiter.js';
import { ReceiptController } from './receipt.controller.js';
const router = Router();

router.get('/public/:id/receipt', asyncHandler(ReceiptController.downloadReceipt));
router.use(authenticateToken);

router.get('/my-receipts', asyncHandler(ReceiptController.myReceipts));
router.get('/:id/receipt', pdfDownloadLimiter, asyncHandler(ReceiptController.downloadReceipt));
router.get('/:id', asyncHandler(ReceiptController.getById));


export const receiptRoutes = router;