import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Booking } from '../../../types';
import { bookingService } from '../../../services/bookings/bookingService';
import { BookingStatusBadge, PaymentStatusBadge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Link } from 'react-router-dom';
import { formatDisplayDate, formatDisplayDateTime } from '../../../utils/date';
import { CompletePaymentModal } from '../../payments/components/CompletePaymentModal';
import { ContractFormModal } from './ContractFormModal';
import { ReceiptPdfModal } from '../../invoices/components/ReceiptPdfModal';
import { buildContractDataFromBooking } from './contractUtils';
import { useAuthStore } from '../../../stores/authStore';
import {
  Building2,
  Calendar,
  MapPin,
  FileText,
  CreditCard,
  Tag,
  Maximize2,
  Mail,
  Phone,
  Clock,
  ShieldCheck,
  Download,
  Eye,
  Receipt,
} from 'lucide-react';
import { downloadInvoicePdf } from '../../../utils/downloadInvoicePdf';
import {
  downloadReceiptPdf,
  getPaymentReceiptTarget,
} from '../../../utils/downloadReceiptPdf';
import { getStallAreaSqMt, formatStallArea } from '../../../utils/stallArea';

interface BookingDetailModalProps {
  booking: Booking | null;
  isOpen: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

export const BookingDetailModal: React.FC<BookingDetailModalProps> = ({
  booking,
  isOpen,
  onClose,
  onRefresh,
}) => {
  const { user } = useAuthStore();
  const isAdminOrStaff = Boolean(user && ['SUPERADMIN', 'ADMIN', 'STAFF'].includes(user.role));
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showContractModal, setShowContractModal] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<{ id: string; label?: string } | null>(null);
  const [activeBooking, setActiveBooking] = useState<Booking | null>(booking);

  useEffect(() => {
    setActiveBooking(booking);
    if (isOpen && booking?.id) {
      let isMounted = true;
      bookingService
        .getBookingById(booking.id)
        .then((fullBooking: any) => {
          if (isMounted && fullBooking) {
            const data = fullBooking.data || fullBooking;
            setActiveBooking((prev) => ({ ...(prev || {}), ...data }));
          }
        })
        .catch(() => {
          // Keep current booking if fetch fails
        });
      return () => {
        isMounted = false;
      };
    }
  }, [booking, isOpen]);

  if (!booking) return null;

  const currentBooking = activeBooking || booking;

  const rawPayments = (currentBooking.payments && currentBooking.payments.length > 0)
    ? currentBooking.payments
    : (currentBooking.payment ? [currentBooking.payment] : []);
  const paymentList = [...rawPayments].sort((a: any, b: any) => {
    const dateA = new Date(a.createdAt || a.paidAt || 0).getTime();
    const dateB = new Date(b.createdAt || b.paidAt || 0).getTime();
    return dateA - dateB;
  });
  const successfulPayments = paymentList.filter((p: any) => p.status === 'SUCCESS');

  const grandTotal = Number(currentBooking.grandTotal || 0);
  const paidAmount = Number(
    currentBooking.paidAmount ||
      (currentBooking.paymentStatus === 'PAID' || (currentBooking.paymentStatus as string) === 'PAID_FULL'
        ? grandTotal
        : 0)
  );
  const balanceDue = Number(currentBooking.balanceAmount ?? Math.max(0, grandTotal - paidAmount));
  const tdsAmount = Number(currentBooking.tdsAmount || 0);
  const netAfterTds = Math.max(0, grandTotal - tdsAmount);
  const isFullyPaid =
    currentBooking.status !== 'CANCELLED' &&
    currentBooking.status !== 'EXPIRED' &&
    paidAmount > 0 &&
    balanceDue <= 0 &&
    (currentBooking.paymentStatus === 'PAID' || (currentBooking.paymentStatus as string) === 'PAID_FULL');
  const isEligibleForPayment =
    currentBooking.status !== 'CANCELLED' &&
    currentBooking.status !== 'EXPIRED' &&
    currentBooking.paymentStatus !== 'PAID' &&
    (currentBooking.paymentStatus as string) !== 'PAID_FULL' &&
    balanceDue > 0 &&
    paidAmount > 0;

  const companyGst =
    currentBooking.company?.gstNumber?.trim() ||
    currentBooking.billingGst?.trim() ||
    null;

  const companyPan =
    currentBooking.company?.panNumber?.trim() ||
    currentBooking.billingPan?.trim() ||
    (companyGst && companyGst.length === 15 ? companyGst.substring(2, 12).toUpperCase() : null);

  const displayGst = companyGst || 'Not provided';
  const displayPan = companyPan || 'Not provided';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Booking Details — ${currentBooking.bookingReference}`}
      maxWidth="5xl"
    >
      <div className="space-y-5 text-xs text-slate-700 dark:text-slate-200 max-h-[82vh] overflow-y-auto pr-1">
        {/* Full-Width Header Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Current Status:</span>
            <BookingStatusBadge status={currentBooking.status} />
            <PaymentStatusBadge status={currentBooking.paymentStatus || 'UNPAID'} />
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
              Ref: {currentBooking.bookingReference}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>Booked on: {formatDisplayDateTime(currentBooking.createdAt)}</span>
          </div>
        </div>

        {/* 2-Column Wide Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* ================= LEFT COLUMN: Exhibitor & Event Context ================= */}
          <div className="space-y-4">
            {/* Exhibitor Company Card */}
            <div className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3 shadow-xs">
              <h4 className="font-extrabold text-[#012970] dark:text-blue-400 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-700 pb-2">
                <Building2 className="w-4 h-4 text-[#09539b] dark:text-blue-400 shrink-0" />
                Exhibitor Company Profile
              </h4>

              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {currentBooking.company?.name || 'N/A'}
                </p>
                {currentBooking.company?.companyCode && (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Client Code: {currentBooking.company.companyCode}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                <div className="p-2 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-slate-100 dark:border-slate-700/60">
                  <span className="font-semibold text-slate-500 block text-[10px] uppercase">GSTIN:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all">
                    {displayGst}
                  </span>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-slate-100 dark:border-slate-700/60">
                  <span className="font-semibold text-slate-500 block text-[10px] uppercase">PAN Number:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all">
                    {displayPan}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1 text-[11px]">
                {currentBooking.company?.contactPerson && (
                  <p className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-500 shrink-0">Representative:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {currentBooking.company.contactPerson}
                      {currentBooking.company.designation ? ` (${currentBooking.company.designation})` : ''}
                    </span>
                  </p>
                )}
                {currentBooking.company?.email && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <a href={`mailto:${currentBooking.company.email}`} className="text-blue-600 hover:underline break-all">
                      {currentBooking.company.email}
                    </a>
                  </p>
                )}
                {currentBooking.company?.mobile && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono">{currentBooking.company.mobile}</span>
                  </p>
                )}
                {(currentBooking.company?.address || currentBooking.billingAddress) && (
                  <div className="text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-700/60 flex items-start gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      {[
                        currentBooking.company?.address || currentBooking.billingAddress,
                        currentBooking.company?.city || currentBooking.billingCity,
                        currentBooking.company?.state || currentBooking.billingState,
                      ].filter(Boolean).join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Event & Allocated Stalls Card */}
            <div className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3 shadow-xs">
              <h4 className="font-extrabold text-[#012970] dark:text-blue-400 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-700 pb-2">
                <Calendar className="w-4 h-4 text-[#09539b] dark:text-blue-400 shrink-0" />
                Exhibition & Stall Allocation
              </h4>

              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {currentBooking.exhibition?.title || 'Exhibition Event'}
                </p>
                {currentBooking.exhibition?.venue && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{currentBooking.exhibition.venue}, {currentBooking.exhibition.city}</span>
                  </p>
                )}
                {currentBooking.exhibition?.startDate && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      Dates: {formatDisplayDate(currentBooking.exhibition.startDate)} –{' '}
                      {formatDisplayDate(currentBooking.exhibition.endDate)}
                    </span>
                  </p>
                )}
              </div>

              {/* Reserved Stall Highlight Card */}
              <div className="p-3 bg-[#f6f9ff] dark:bg-slate-900/60 border border-blue-100 dark:border-blue-900/40 rounded-xl space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="font-bold text-[#09539b] dark:text-blue-400 text-sm font-mono flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    Stall(s): {currentBooking.stalls?.map(bs => bs.stall?.stallNumber).join(', ') || 'N/A'}
                  </span>
                  <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-extrabold text-[10px] rounded uppercase">
                    {currentBooking.stalls && currentBooking.stalls.length > 0
                      ? Array.from(new Set(currentBooking.stalls.map(bs => bs.stall?.category))).join(', ')
                      : 'STANDARD'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300 border-t border-blue-100 dark:border-blue-900/30 pt-1.5">
                  <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" /> Dimensions & Area:
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {currentBooking.stalls && currentBooking.stalls.length > 0
                      ? currentBooking.stalls.map(bs => `${bs.stall?.stallNumber}: ${bs.stall?.actualWidth && bs.stall?.actualHeight ? `${bs.stall.actualWidth}m × ${bs.stall.actualHeight}m` : formatStallArea(bs.stall, 'Sq.Mt')}`).join(' | ') + ` (${Number(currentBooking.stalls.reduce((sum, bs) => sum + getStallAreaSqMt(bs.stall), 0).toFixed(1))} Sq.Mt)`
                      : `${Number(currentBooking.stalls?.reduce((sum, bs) => sum + getStallAreaSqMt(bs.stall), 0) || 9).toFixed(1)} Sq.Mt`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ================= RIGHT COLUMN: Financials & Payment Audit ================= */}
          <div className="space-y-4">
            {/* Financial Summary Card */}
            <div className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3 shadow-xs">
              <h4 className="font-extrabold text-[#012970] dark:text-blue-400 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-700 pb-2">
                <FileText className="w-4 h-4 text-[#09539b] dark:text-blue-400 shrink-0" />
                Payment &amp; Tax Summary
              </h4>

              <div className={`grid grid-cols-2 ${isAdminOrStaff && tdsAmount > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2.5`}>
                <div className="p-3 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col justify-between items-center text-center min-h-[72px]">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Bill</p>
                  <p className="text-sm font-extrabold font-mono text-slate-900 dark:text-white mt-1">
                    ₹{grandTotal.toLocaleString()}
                  </p>
                </div>
                <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-lg border border-emerald-200 dark:border-emerald-800/60 flex flex-col justify-between items-center text-center min-h-[72px]">
                  <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Already Paid</p>
                  <p className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                    ₹{paidAmount.toLocaleString()}
                  </p>
                </div>
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-800 flex flex-col justify-between items-center text-center min-h-[72px]">
                  <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Remaining Due</p>
                  <p className="text-sm font-black font-mono text-amber-700 dark:text-amber-300 mt-1">
                    ₹{balanceDue.toLocaleString()}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-slate-200 dark:border-slate-700 flex flex-col justify-between items-center text-center min-h-[72px]">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Payment Status</p>
                  <div className="mt-1 flex items-center justify-center">
                    <PaymentStatusBadge status={currentBooking.paymentStatus || 'UNPAID'} />
                  </div>
                </div>
                {isAdminOrStaff && tdsAmount > 0 && (
                  <div className="p-3 bg-teal-50/70 dark:bg-teal-950/30 rounded-lg border border-teal-200 dark:border-teal-800/60 flex flex-col justify-between items-center text-center min-h-[72px]">
                    <p className="text-[10px] font-bold text-teal-700 dark:text-teal-400 uppercase tracking-wider">TDS Deducted</p>
                    <p className="text-sm font-extrabold font-mono text-teal-700 dark:text-teal-300 mt-1">
                      ₹{tdsAmount.toLocaleString('en-IN')}
                    </p>
                  </div>
                )}
              </div>
                {isAdminOrStaff && tdsAmount > 0 && (
                <div className="p-2.5 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Total: <span className="font-mono">₹{grandTotal.toLocaleString('en-IN')}</span>
                    <span className="mx-1.5 text-teal-700 dark:text-teal-400">−</span>
                    Total TDS: <span className="font-mono text-teal-800 dark:text-teal-300">₹{tdsAmount.toLocaleString('en-IN')}</span>
                  </span>
                  <span className="font-extrabold text-[#012970] dark:text-blue-300">
                    = Received Amount: <span className="font-mono text-emerald-700 dark:text-emerald-400">₹{netAfterTds.toLocaleString('en-IN')}</span>
                  </span>
                </div>
              )}
            </div>

            {/* Payment Transactions & Audit History */}
            <div className="p-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700 pb-2">
                <h4 className="font-extrabold text-[#012970] dark:text-blue-400 text-xs uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                  <CreditCard className="w-4 h-4 text-[#09539b] dark:text-blue-400 shrink-0" />
                  Payment Records &amp; Transactions ({successfulPayments.length} Completed)
                </h4>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 whitespace-nowrap shrink-0 inline-flex items-center">
                  {paymentList.length} {paymentList.length === 1 ? 'Record' : 'Records'}
                </span>
              </div>

              {paymentList.length === 0 ? (
                <div className="p-4 text-center text-slate-400 bg-slate-50 dark:bg-slate-900/40 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 text-[11px]">
                  No transaction records logged yet for this booking.
                </div>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
                  {paymentList.map((p: any, idx: number) => {
                    const isSuccess = p.status === 'SUCCESS';
                    const isPending = p.status === 'PENDING';

                    const badgeClass = isSuccess
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : isPending
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';

                    const installmentLabel = p.installmentType?.includes('PARTIAL')
                      ? 'Partial Advance'
                      : p.installmentType?.includes('BALANCE')
                      ? 'Balance Payment'
                      : idx === 0
                      ? 'Initial Payment'
                      : `Payment #${idx + 1}`;

                    return (
                      <div
                        key={p.id || p.paymentReference || idx}
                        className={`p-3 rounded-lg border text-xs transition-colors ${
                          isSuccess
                            ? 'bg-slate-50/80 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700'
                            : 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 dark:border-slate-700/60 pb-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              #{idx + 1} {installmentLabel}
                            </span>
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 ${badgeClass}`}>
                              {p.status}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-right">
                              <span className="font-extrabold font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                                ₹{Number(p.amount || 0).toLocaleString()}
                              </span>
                              <span className="text-[10px] text-slate-400 ml-1">INR</span>
                            </div>
                            {isSuccess && (() => {
                              const receiptTarget = getPaymentReceiptTarget(p);
                              if (!receiptTarget) return null;
                              return (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setViewingReceipt(receiptTarget);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800 rounded transition-colors shadow-xs"
                                    title="View payment receipt"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                                    <span>View Receipt</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      downloadReceiptPdf(
                                        p,
                                        `Receipt-${receiptTarget.label || p.paymentReference || p.id}.pdf`
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded transition-colors shadow-xs"
                                    title="Download payment receipt"
                                  >
                                    <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                    <span>Receipt</span>
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <span className="text-slate-400 block text-[10px]">Payment Ref:</span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200  block" title={p.paymentReference}>
                              {p.paymentReference || '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Method / Provider:</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                                                          {p.paymentMode === 'CHEQUE' || p.paymentMethod?.includes('CHEQUE')
                                ? 'CHEQUE • Offline / In-Person'
                                : p.paymentMode === 'ONLINE_NEFT' || p.paymentMethod?.includes('ONLINE_NEFT')
                                ? 'ONLINE NEFT • Bank Transfer'
                                : p.paymentMode === 'CASH' || p.provider === 'OFFLINE_ADMIN'
                                ? 'CASH • Offline / In-Person'
                                : `${p.provider || 'RAZORPAY'} • ${p.paymentMethod || 'UPI / Gateway'}`}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">Txn Reference:</span>
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 block" title={p.transactionId || p.razorpayPaymentId || (p.chequeNumber ? `Cheque #${p.chequeNumber}` : '-')}>
                              {p.transactionId || p.razorpayPaymentId || (
                                p.paymentMode === 'CHEQUE' || p.paymentMethod?.includes('CHEQUE')
                                  ? (p.chequeNumber ? `Cheque #${p.chequeNumber}${p.bankName ? ` (${p.bankName})` : ''}` : 'Cheque Clearance Pending')
                                  : p.paymentMode === 'ONLINE_NEFT' || p.paymentMethod?.includes('ONLINE_NEFT')
                                  ? (p.bankName ? `NEFT (${p.bankName})` : 'Online NEFT Transfer')
                                  : p.paymentMode === 'CASH' || p.provider === 'OFFLINE_ADMIN'
                                  ? 'Cash Collection'
                                  : p.status === 'CANCELLED'
                                  ? 'Cancelled (Unpaid)'
                                  : p.status === 'PENDING'
                                  ? 'Pending Checkout'
                                  : '-'
                              )}
                            </span>
                            
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px]">
                              {(p.paymentMode === 'CHEQUE' || p.paymentMethod?.includes('CHEQUE')) && p.chequeDate && !p.paidAt
                                ? 'Cheque Date:'
                                : 'Paid Date / Time:'}
                            </span>
                            <span className="font-medium text-slate-700 dark:text-slate-300 block">
                              {(p.paymentMode === 'CHEQUE' || p.paymentMethod?.includes('CHEQUE')) && p.chequeDate && !p.paidAt
                                ? formatDisplayDate(p.chequeDate)
                                : p.paidAt
                                ? formatDisplayDateTime(p.paidAt)
                                : p.createdAt
                                ? formatDisplayDateTime(p.createdAt)
                                : '-'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Footer Actions */}
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-700">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Digital Platform Record Verified</span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
            {isEligibleForPayment && (
              <Button
                variant="primary"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                onClick={() => setShowPaymentModal(true)}
                leftIcon={<CreditCard className="w-3.5 h-3.5" />}
              >
                Pay Remaining Amount (₹{balanceDue.toLocaleString()})
              </Button>
            )}
            {isAdminOrStaff &&
            currentBooking.status !== 'CANCELLED' &&
            currentBooking.status !== 'EXPIRED' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowContractModal(true)}
                leftIcon={<FileText className="w-3.5 h-3.5 text-amber-600" />}
                className="border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-bold"
              >
                Contract Form
              </Button>
            )}
            {isFullyPaid && (currentBooking.invoice || currentBooking.id) && (
              <>
                {currentBooking.invoice?.id && (
                  <Link to={`/invoices/${currentBooking.invoice.id}`} target="_blank">
                    <Button variant="outline" size="sm" leftIcon={<Receipt className="w-3.5 h-3.5 text-blue-600" />}>
                      View Tax Invoice
                    </Button>
                  </Link>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Download className="w-3.5 h-3.5 text-blue-600" />}
                  onClick={() => {
                    const latestSuccessPayment = [...successfulPayments].reverse()[0];
                    const targetId =
                      latestSuccessPayment?.invoice?.id ||
                      latestSuccessPayment?.id ||
                      currentBooking.invoice?.id ||
                      currentBooking.id;
                    downloadInvoicePdf(targetId, currentBooking.bookingReference);
                  }}
                  title={
                    successfulPayments.length > 1
                      ? 'Download latest invoice (or download individual receipts above in Payment Records)'
                      : 'Download Invoice'
                  }
                >
                  {successfulPayments.length > 1 ? 'Download Latest Invoice' : 'Download Invoice'}
                </Button>
              </>
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>

      {showPaymentModal && (
        <CompletePaymentModal
          booking={currentBooking}
          isOpen={showPaymentModal}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={() => {
            setShowPaymentModal(false);
            onRefresh?.();
            onClose();
          }}
          isAdminMode={true}
        />
      )}

      {showContractModal && isAdminOrStaff && (
        <ContractFormModal
          isOpen={showContractModal}
          onClose={() => setShowContractModal(false)}
          data={buildContractDataFromBooking(currentBooking)}
          bookingId={currentBooking.id}
          bookingReference={currentBooking.bookingReference}
          defaultRecipientEmail={currentBooking.contactEmail || currentBooking.company?.email || ''}
        />
      )}

      <ReceiptPdfModal
        isOpen={!!viewingReceipt}
        onClose={() => setViewingReceipt(null)}
        targetIdOrReference={viewingReceipt?.id || null}
        receiptNumber={viewingReceipt?.label}
      />
    </Modal>
  );
};
 