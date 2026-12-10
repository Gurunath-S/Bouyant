import { Router } from 'express';
import { PaymentsController } from './payments.controller.js';
import { authenticateToken } from '../../middlewares/auth.js';
import { requirePermission } from '../../middlewares/permission.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { Permissions } from '../../config/permissions.js';
import { CashPaymentSchema,VerifyChequeSchema,ChequePaymentSchema} from './payment.schema.js';
import { validateRequest } from '../../middlewares/validate.js';

const router = Router();

router.post('/verify', asyncHandler(PaymentsController.verifyPayment));
router.post('/webhook', asyncHandler(PaymentsController.handleWebhook));
router.post('/balance/:bookingId', authenticateToken, asyncHandler(PaymentsController.balancePayment));
router.use(authenticateToken);
router.post('/cash',authenticateToken,validateRequest(CashPaymentSchema),asyncHandler(PaymentsController.cashPayment));
router.post('/cheque', authenticateToken, validateRequest(ChequePaymentSchema), asyncHandler(PaymentsController.recordChequePayment));
router.post(
  '/verifyChequeAndNeft',
  validateRequest(VerifyChequeSchema),
  asyncHandler(PaymentsController.verifyChequeAndNeft)
);

router.get('/', requirePermission(Permissions.PAYMENT_MANAGE), asyncHandler(PaymentsController.listAll));
router.delete('/:id', requirePermission(Permissions.PAYMENT_DELETE), asyncHandler(PaymentsController.delete));

export const paymentRoutes = router;

