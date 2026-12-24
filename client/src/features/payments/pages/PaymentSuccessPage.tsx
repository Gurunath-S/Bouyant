import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { bookingService } from '../../../services/bookings/bookingService';
import { useFloorPlanStore } from '../../../stores/floorPlanStore';
import { useAuthStore } from '../../../stores/authStore';
import { Button } from '../../../components/ui/Button';
import { getDashboardUrl } from '../../../utils/navigation';
import { normalizeCountryName } from '../../../data/indianStatesCities';
import { downloadInvoicePdf } from '../../../utils/downloadInvoicePdf';
import {
  downloadReceiptPdf,
  getLatestBookingReceiptTarget,
} from '../../../utils/downloadReceiptPdf';
import { ReceiptPdfModal } from '../../invoices/components/ReceiptPdfModal';
import {
  Check,
  CheckCircle2,
  X,
  LogIn,
  Home,
  Building2,
  Calendar,
  Layers, 
  MapPin,
  ShieldCheck,
  Headphones,
  User,
  Mail,
  Phone,
  Globe,
  FileText,
  Clock,
  Landmark,
  Eye,
  Download,
} from 'lucide-react';

export const PaymentSuccessPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated } = useAuthStore();

  const isPrivilegedUser = Boolean(
    user && ['ADMIN', 'SUPERADMIN', 'STAFF'].includes(user.role)
  );
  const rawFrom = (location.state as any)?.from || searchParams.get('from');
  const safeFrom =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//')
      ? rawFrom
      : null;
  const returnUrl = isPrivilegedUser
    ? safeFrom || '/workspace/events/register'
    : getDashboardUrl(user?.role);
  const rawFromLabel = ((location.state as any)?.fromLabel as string | undefined)
    ?.replace(/^Back to\s+/i, '')
    .trim();
  const returnLabel = !isPrivilegedUser
    ? 'Dashboard'
    : rawFromLabel ||
      (returnUrl.includes('register')
        ? 'Event Registration Hub'
        : returnUrl.includes('companies')
        ? 'Exhibitors Directory'
        : returnUrl.includes('events')
        ? 'Manage Exhibitions'
        : 'Event Registration Hub');

  const bookingId = searchParams.get('bookingId');
  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewingReceipt, setViewingReceipt] = useState<{ id: string; label?: string } | null>(null);

  useEffect(() => {
    useFloorPlanStore.getState().clearStallSelection();
    // Preserve authenticated session (CLIENT, STAFF, ADMIN, SUPERADMIN)
    if (bookingId) {
      bookingService
        .getPublicBookingSummary(bookingId)
        .then((data) => {
          setBooking(data);

          // Only burst celebratory confetti if payment is already confirmed or completed
          const latestPmt = data?.payments?.length ? data.payments[data.payments.length - 1] : null;
       const isOfflinePending =
            data?.status === 'PENDING_CHEQUE_VERIFICATION' ||
            data?.status === 'PENDING_ONLINE_NEFT_VERIFICATION' ||
            ((latestPmt?.paymentMode === 'CHEQUE' || latestPmt?.paymentMode === 'ONLINE_NEFT') &&
              latestPmt?.status === 'PENDING');
          if (!isOfflinePending) {
            try {
              confetti({
                particleCount: 50,
                angle: 60,
                spread: 55,
                origin: { x: 0.15, y: 0.2 },
                disableForReducedMotion: true,
              });
              confetti({
                particleCount: 50,
                angle: 120,
                spread: 55,
                origin: { x: 0.85, y: 0.2 },
                disableForReducedMotion: true,
              });
            } catch (_e) {
              // Ignore if confetti is disabled/unsupported
            }
          }
        })
        .catch((err) => console.error('Failed to load public booking summary:', err))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [bookingId]);

  const userEmail = booking?.company?.email || booking?.user?.email || '';

  if (loading) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center py-12 px-4">
        <div className="w-9 h-9 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-slate-500 font-medium">Generating Digital Receipt...</p>
      </div>
    );
  }

  // Calculate Accurate Payment Summary
  const grandTotal = Number(booking?.grandTotal || 0);
  const taxAmount = Number(booking?.taxAmount || 0);
  const baseAmount = Number(booking?.totalAmount || (grandTotal > taxAmount ? grandTotal - taxAmount : 0));
  const paidAmount = Number(booking?.paidAmount || (booking?.paymentStatus === 'PAID_FULL' || booking?.paymentStatus === 'SUCCESS' ? grandTotal : 0));
  const pendingBalance = Math.max(0, Number(booking?.balanceAmount ?? (grandTotal - paidAmount)));

  // Latest Payment Record & Cheque Status
  const latestPayment = booking?.payments && booking.payments.length > 0 
    ? booking.payments[booking.payments.length - 1] 
    : null;

  const paymentMode = latestPayment?.paymentMode || 'ONLINE';
  const isCheque = paymentMode === 'CHEQUE';
  const isOnlineNeft = paymentMode === 'ONLINE_NEFT';
  const isPendingCheque = isCheque && (latestPayment?.status === 'PENDING' || booking?.status === 'PENDING_CHEQUE_VERIFICATION');
  const isPendingOnlineNeft = isOnlineNeft && (latestPayment?.status === 'PENDING' || booking?.status === 'PENDING_ONLINE_NEFT_VERIFICATION');
  const isFullyPaid = pendingBalance === 0 && paidAmount > 0;
  const isPartialPayment = paidAmount > 0 && pendingBalance > 0;
  const isPendingVerification = isPendingCheque || isPendingOnlineNeft;
  
  let paymentStatusBadgeText = 'PENDING';
  let badgeStyle = 'bg-amber-100 text-amber-800 border-amber-200';

  if (isPendingCheque) {
    paymentStatusBadgeText = 'Cheque';
    badgeStyle = 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800';
  } else if (isFullyPaid) {
    paymentStatusBadgeText = 'Successful';
    badgeStyle = 'bg-emerald-600 text-white border-emerald-600';
  } else if (isPartialPayment) {
    paymentStatusBadgeText = 'Partial';
    badgeStyle = 'bg-blue-600 text-white border-blue-600';
  }else if (isPendingOnlineNeft) {
  paymentStatusBadgeText = 'Online NEFT';
  badgeStyle = 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800';
}

  const invoiceNumber = isPendingVerification 
    ? 'Awaiting Verification'
    : !isFullyPaid
    ? 'Issued Upon Full Payment'
    : (booking?.invoices?.[0]?.invoiceNumber || `INV-${booking?.bookingReference || '2026'}`);

  const bookingDate = booking?.createdAt 
    ? new Date(booking.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) 
    : new Date().toLocaleDateString('en-IN');

  const paymentMethodLabel = isCheque
  ? 'Bank Cheque Deposit'
  : isOnlineNeft
  ? 'Online NEFT Transfer'
  : (latestPayment?.paymentMode || 'Online Payment');

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      {/* HEADER BANNER */}
      <div className="mb-6 text-center space-y-1.5">
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
          {isPendingOnlineNeft
            ? 'Booking Received — Online NEFT Pending'
            : isPendingCheque
            ? 'Booking Received — Cheque Pending'
            : 'Booking Confirmed'}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          {isPendingOnlineNeft
            ? 'Your Online NEFT transfer details have been recorded and are awaiting verification.'
            : isPendingCheque
            ? 'Your cheque deposit has been recorded and is currently awaiting clearance verification.'
            : 'Thank you for registering. Your stall booking is confirmed.'}
        </p>
      </div>

      {/* GRID LAYOUT: LEFT SIDE INFO CARDS | CENTER RECEIPT MODAL | RIGHT SIDE NEXT STEPS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

        {/* LEFT COLUMN (Desktop): Exhibition & Company Overview Card */}
        <div className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          {/* Exhibition Details Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs uppercase tracking-wider">
              <Calendar className="w-4 h-4" />
              <span>Exhibition Details</span>
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-sm">
                  {booking?.exhibition?.title || 'Exhibition Event'}
                </h3>
                {booking?.exhibition?.eventCode && (
                  <span className="inline-block mt-1 font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                    Code: {booking.exhibition.eventCode} {booking.exhibition.edition ? `(${booking.exhibition.edition})` : ''}
                  </span>
                )}
              </div>
              <div className="text-slate-600 dark:text-slate-300 space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
                  <span>
                    <strong>Venue:</strong> {booking?.exhibition?.venue || 'Trade Fair Center'}
                    {booking?.exhibition?.city ? `, ${booking.exhibition.city}` : ''}
                    {booking?.exhibition?.state ? `, ${booking.exhibition.state}` : ''}
                  </span>
                </p>
                {booking?.exhibition?.startDate && (
                  <p className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span>
                      <strong>Dates:</strong> {new Date(booking.exhibition.startDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                      {booking.exhibition.endDate ? ` - ${new Date(booking.exhibition.endDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
                    </span>
                  </p>
                )}
                <p className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span>
                    <strong>Stall(s):</strong> {booking?.stalls?.length > 0
                      ? booking.stalls.map((bs: any) => bs.stallNumber || bs.stall?.stallNumber).join(', ')
                      : 'Assigned'}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Exhibitor Identity Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs uppercase tracking-wider">
              <Building2 className="w-4 h-4" />
              <span>Exhibitor Identity</span>
            </div>
            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Registered Company</span>
                <span className="font-bold text-slate-900 dark:text-slate-100 block text-xs">
                  {booking?.company?.name || booking?.companyName || 'Registered Corporate'}
                </span>
              </div>
              
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span><strong>Contact:</strong> {booking?.company?.contactPerson || booking?.contactPerson || booking?.user?.name || 'N/A'}</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400 mt-0.5" />
                  <span className="break-all" title={userEmail || ''}>
                    <strong>Email:</strong> {userEmail || 'N/A'}
                  </span>
                </div>
                {(booking?.company?.phone || booking?.contactPhone || booking?.phone) && (
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span><strong>Phone:</strong> {booking?.company?.phone || booking?.contactPhone || booking?.phone}</span>
                  </div>
                )}
                {booking?.company?.gstNumber && (
                  <div className="flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span><strong>GSTIN:</strong> {booking.company.gstNumber}</span>
                  </div>
                )}
                {(booking?.company?.city || booking?.company?.state) && (
                  <div className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span><strong>Location:</strong> {[booking?.company?.city, booking?.company?.state, normalizeCountryName(booking?.company?.country)].filter(Boolean).join(', ')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: THE MAIN DIGITAL RECEIPT CARD */}
        <div className="lg:col-span-6 flex justify-center">
          <div className="relative w-full max-w-[480px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-2xl">
            
            {/* Close Button Top-Right */}
            <button
              type="button"
              onClick={() => {
                if (isAuthenticated) {
                  navigate(returnUrl);
                } else {
                  navigate('/');
                }
              }}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-20 cursor-pointer"
              title={isAuthenticated ? `Close & Return to ${returnLabel}` : 'Close Receipt'}
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            {/* HEADER SECTION */}
            <div className="pt-8 pb-5 px-6 text-center space-y-3">
              {/* Dynamic Header Icon: Purple Clock for Cheque, Green Tick for Online/Cash */}
                            {isPendingVerification ? (
                <div
                  className={`w-16 h-16 rounded-full text-white flex items-center justify-center mx-auto shadow-lg ${
                    isPendingOnlineNeft
                      ? 'bg-teal-600 shadow-teal-600/25'
                      : 'bg-purple-600 shadow-purple-600/25'
                  }`}
                >
                  <Clock className="w-9 h-9 stroke-[2.5]" />
                </div>
              ) : (
                <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/25">
                  <Check className="w-9 h-9 stroke-[3]" />
                </div>
              )}

              <div className="space-y-1">
                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {isPendingOnlineNeft
                    ? 'NEFT Verification in Progress'
                    : isPendingCheque
                    ? 'Cheque Verification in Progress'
                    : 'Payment Successful'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium max-w-xs mx-auto">
                  {isPendingOnlineNeft
                    ? 'Your Online NEFT transfer details have been recorded. Stall reservation will be confirmed once verified by SuperAdmin or Admin.'
                    : isPendingCheque
                    ? 'Your cheque deposit details have been recorded. Stall reservation will be confirmed once cleared by SuperAdmin or Admin.'
                    : 'Your booking has been confirmed successfully.'}
                </p>
              </div>
            </div>

            {/* PERFORATED / DASHED DIVIDER WITH SIDE CUTOUTS */}
            <div className="relative flex items-center my-1 overflow-hidden">
              {/* Left Notch */}
              <div className="w-4 h-7 bg-slate-100 dark:bg-slate-950 rounded-r-full -ml-2 border-r border-slate-200 dark:border-slate-800 shrink-0" />
              {/* Dashed Line */}
              <div className="flex-1 border-b-2 border-dashed border-slate-200 dark:border-slate-700/80 mx-2" />
              {/* Right Notch */}
              <div className="w-4 h-7 bg-slate-100 dark:bg-slate-950 rounded-l-full -mr-2 border-l border-slate-200 dark:border-slate-800 shrink-0" />
            </div>

            {/* RECEIPT DETAILS BODY */}
            <div className="p-6 pt-3 space-y-4 text-xs">
              <div className="flex items-center justify-between pb-1">
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Payment Details
                </span>
                <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-100 dark:border-indigo-900">
                  {booking?.bookingReference}
                </span>
              </div>

              {/* 👇 CHEQUE DETAILS CARD (Only visible when payment is Cheque) */}
              {isCheque && (latestPayment?.chequeNumber || latestPayment?.chequeDate || latestPayment?.bankName) && (
                <div className="p-3.5 bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/70 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5 text-xs">
                      <Landmark className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                      Cheque Information
                    </span>
                    <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/50 px-2 py-0.5 rounded-full">
                      Awaiting Clearance
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px] pt-1.5 border-t border-purple-200/60 dark:border-purple-800/40">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Cheque Number</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {latestPayment.chequeNumber || 'N/A'}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Cheque Date</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {latestPayment.chequeDate 
                          ? new Date(latestPayment.chequeDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                          : 'N/A'}
                      </span>

                    </div>

                    <div className="col-span-2">
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Bank & Branch</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {latestPayment.bankName || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
                            {/* 👇 ONLINE NEFT DETAILS CARD (Only visible when payment is Online NEFT) */}
              {isOnlineNeft && (latestPayment?.neftDate || latestPayment?.bankName) && (
                <div className="p-3.5 bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1.5 text-xs">
                      <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      Online NEFT Information
                    </span>
                    <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300 bg-teal-100 dark:bg-teal-900/50 px-2 py-0.5 rounded-full">
                      Awaiting Verification
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11px] pt-1.5 border-t border-teal-200/60 dark:border-teal-800/40">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">NEFT Date</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {latestPayment.neftDate
                          ? new Date(latestPayment.neftDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                          : 'N/A'}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Bank & Branch</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {latestPayment.bankName || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              <div className="space-y-2 text-slate-600 dark:text-slate-300">
                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Invoice Number</span>
                  <span className={`font-mono font-bold ${isPendingCheque ? 'text-amber-600 dark:text-amber-400 text-[11px]' : 'text-slate-900 dark:text-slate-100'}`}>
                    {invoiceNumber}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Booking Date</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{bookingDate}</span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Payment Method</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{paymentMethodLabel}</span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Payment Status</span>
                  <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${badgeStyle}`}>
                    {paymentStatusBadgeText}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">Allocated Stall(s)</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {booking?.stalls?.length > 0
                      ? booking.stalls.map((bs: any) => bs.stallNumber || bs.stall?.stallNumber).join(', ')
                      : 'Assigned'}
                  </span>
                </div>
                {latestPayment?.referenceNote && (
                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-500 dark:text-slate-400 font-medium">Reference Note</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 text-xs italic">
                      {latestPayment.referenceNote}
                    </span>
                  </div>
                )}
                {/* FINANCIAL SUMMARY */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400">Base Amount</span>
                    <span className="font-mono font-medium">₹{baseAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 dark:text-slate-400">GST / Tax (18%)</span>
                    <span className="font-mono font-medium">₹{taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-700/80 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    <span>Total Amount</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="flex justify-between items-center text-xs font-semibold pt-1">
                    <span className="text-slate-600 dark:text-slate-400">
                      {isPendingOnlineNeft
                        ? 'NEFT Amount (Submitted)'
                        : isPendingCheque
                        ? 'Cheque Amount (Submitted)'
                        : 'Amount Paid'}
                    </span>
                    <span
                      className={`font-mono ${
                        isPendingOnlineNeft
                          ? 'text-teal-600 dark:text-teal-400'
                          : isPendingCheque
                          ? 'text-purple-600 dark:text-purple-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      ₹{(isPendingVerification ? Number(latestPayment?.amount || grandTotal) : paidAmount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {pendingBalance > 0 && !isPendingVerification && (
                    <div className="flex justify-between items-center text-xs font-semibold text-rose-600 dark:text-rose-400">
                      <span>Pending Balance</span>
                      <span className="font-mono">
                        ₹{pendingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* EXHIBITOR PORTAL ACCOUNT NOTICE */}
              {!isAuthenticated && (
                <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      {isPendingVerification ? 'Exhibitor Portal Access:' : 'Exhibitor Credentials Sent:'}
                    </span>
                    <span className="font-mono text-slate-900 dark:text-slate-100 font-semibold truncate max-w-[190px]">
                      {userEmail}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                    {isPendingOnlineNeft
                      ? 'Login credentials will be emailed once your Online NEFT payment is verified.'
                      : isPendingCheque
                      ? 'Login credentials will be emailed once your cheque payment is verified and cleared.'
                      : 'Login details have been emailed. Log in to view your dashboard or track stall setup.'}
                  </p>
                </div>
              )}

              {/* NAVIGATION & DOCUMENT BUTTONS */}
              {isAuthenticated && !isPendingVerification && (() => {
                const receiptTarget = getLatestBookingReceiptTarget(booking);
                if (!receiptTarget && !isFullyPaid) return null;
                return (
                  <div className="pt-2 flex flex-wrap gap-2 w-full">
                    {receiptTarget && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<Eye className="w-3.5 h-3.5 text-purple-600" />}
                          className="flex-1 min-w-[120px] justify-center font-bold text-xs"
                          onClick={() => setViewingReceipt(receiptTarget)}
                        >
                          View Receipt
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<Download className="w-3.5 h-3.5 text-blue-600" />}
                          className="flex-1 min-w-[120px] justify-center font-bold text-xs"
                          onClick={() =>
                            downloadReceiptPdf(
                              latestPayment || receiptTarget.id,
                              `Receipt-${receiptTarget.label || booking?.bookingReference}.pdf`
                            )
                          }
                        >
                          Receipt
                        </Button>
                      </>
                    )}
                    {isFullyPaid && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<Download className="w-3.5 h-3.5 text-emerald-600" />}
                        className="flex-1 min-w-[120px] justify-center font-bold text-xs"
                        onClick={() =>
                          downloadInvoicePdf(
                            booking?.invoices?.[0]?.id || booking?.id,
                            booking?.bookingReference
                          )
                        }
                      >
                        Tax Invoice
                      </Button>
                    )}
                  </div>
                );
              })()}

              <div className="pt-2 pb-1 flex flex-col sm:flex-row gap-2.5 w-full">
                {isAuthenticated ? (
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<CheckCircle2 className="w-4.5 h-4.5 shrink-0" />}
                    className={`w-full text-white font-extrabold text-sm py-3 rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center cursor-pointer ${
                      isPendingOnlineNeft
                        ? 'bg-teal-600 hover:bg-teal-700'
                        : isPendingCheque
                        ? 'bg-purple-600 hover:bg-purple-700'
                        : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                    onClick={() => {
                      navigate(returnUrl);
                    }}
                  >
                    Done — Back to {returnLabel}
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      size="md"
                      leftIcon={<LogIn className="w-4 h-4 shrink-0" />}
                      className="flex-1 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center cursor-pointer py-2.5"
                      onClick={() => navigate('/login')}
                    >
                      Login to Portal
                    </Button>

                    <Button
                      variant="outline"
                      size="md"
                      leftIcon={<Home className="w-4 h-4 shrink-0" />}
                      className="flex-1 w-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold text-xs rounded-xl transition-colors flex items-center justify-center cursor-pointer py-2.5"
                      onClick={() => navigate('/')}
                    >
                      Go to Home
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (Desktop): Next Steps Checklist & Support */}
        <div className="hidden lg:flex lg:col-span-3 flex-col gap-4">
          {/* Next Steps Checklist */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-xs uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>Next Steps</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {isPendingVerification ? (
                <>
                  <li className="flex items-start gap-2">
                    <Clock className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isPendingOnlineNeft ? 'text-teal-500' : 'text-purple-500'}`} />
                    <span>
                      {isPendingOnlineNeft
                        ? 'SuperAdmin will verify the Online NEFT transfer with the bank.'
                        : 'SuperAdmin will verify cheque clearance with the bank.'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isPendingOnlineNeft ? 'text-teal-500' : 'text-purple-500'}`} />
                    <span>Stall is reserved under pending approval status.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isPendingOnlineNeft ? 'text-teal-500' : 'text-purple-500'}`} />
                    <span>Official tax invoice PDF will be issued upon clearance.</span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Check email for booking confirmation and portal login details.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                    <span>Access Exhibitor Portal to submit company profile.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                    <span>
                      {isFullyPaid
                        ? 'Download tax invoice PDF from Exhibitor Portal.'
                        : 'Official tax invoice PDF will be sent once full payment is completed.'}
                    </span>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Exhibitor Support Card */}
                    {/* Exhibitor Support Card */}
          <div className="bg-indigo-50/70 dark:bg-slate-800/80 border border-indigo-100 dark:border-slate-700 rounded-2xl p-5 shadow-xs space-y-2 text-xs">
            <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300 font-bold">
              <Headphones className="w-4 h-4" />
              <span>Need Help?</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-[11px]">
              Our exhibition operations team is available to assist with stall setup and venue guidelines.
            </p>
            <div className="flex flex-col space-y-1 pt-1 font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
              <a href="mailto:info@buoyantevents.com" className="hover:underline hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors">
                info@buoyantevents.com
              </a>
              <a href="mailto:buoyantexhibition@gmail.com" className="hover:underline hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors">
                buoyantexhibition@gmail.com
              </a>
              <a href="mailto:buoyantevent@gmail.com" className="hover:underline hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors">
                buoyantevent@gmail.com
              </a>
            </div>
          </div>
        </div>

      </div>
      <ReceiptPdfModal
        isOpen={!!viewingReceipt}
        onClose={() => setViewingReceipt(null)}
        targetIdOrReference={viewingReceipt?.id || null}
        receiptNumber={viewingReceipt?.label}
      />
    </div>
  );
};