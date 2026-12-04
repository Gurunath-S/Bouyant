import { Router } from 'express';
import { authenticateToken} from '../../middlewares/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { pdfDownloadLimiter } from '../../middlewares/rateLimiter.js';
import { ReceiptController } from './receipt.controller.js';
const router = Router();

router.use(authenticateToken);

router.get('/:id/receipt', pdfDownloadLimiter,asyncHandler(ReceiptController.downloadReceipt));


export const receiptRoutes = router;