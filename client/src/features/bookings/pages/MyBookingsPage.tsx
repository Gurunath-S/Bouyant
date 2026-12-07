import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { bookingService } from '../../../services/bookings/bookingService';
import { Booking } from '../../../types';
import { BookingStatusBadge, PaymentStatusBadge } from '../../../components/ui/Badge';
import { BookmarkCheck, FileText, CreditCard, Download, Eye, Filter, Info } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { BackButton } from '../../../components/ui/BackButton';
import { Tooltip } from '../../../components/ui/Tooltip';
import { CompletePaymentModal } from '../../payments/components/CompletePaymentModal';
import { BookingDetailModal } from '../components/BookingDetailModal';
import { downloadInvoicePdf } from '../../../utils/downloadInvoicePdf';
import { TablePagination } from '../../../components/ui/TablePagination';
import { formatDisplayDate, formatDisplayTime } from '../../../utils/date';

type PaymentFilter = 'ALL' | 'PENDING' | 'PAID';

const getBookingAmounts = (b: Booking) => {
  const grandTotal = Number(b.grandTotal || 0);
  const paidAmount = Number(
    b.paidAmount || (b.paymentStatus === 'PAID' || (b.paymentStatus as string) === 'PAID_FULL' ? grandTotal : 0)
  );
  const balanceDue = Number(b.balanceAmount ?? Math.max(0, grandTotal - paidAmount));
  return { grandTotal, paidAmount, balanceDue };
};

const isBookingPaymentPending = (b: Booking): boolean => {
  if (b.status === 'CANCELLED' || b.status === 'EXPIRED') return false;
  const { balanceDue } = getBookingAmounts(b);
  const ps = b.paymentStatus as string;
  if (ps === 'PAID' || ps === 'PAID_FULL') return balanceDue > 0;
  return (
    balanceDue > 0 ||
    ps === 'UNPAID' ||
    ps === 'PARTIAL' ||
    b.status === 'PENDING_CHEQUE_VERIFICATION'
  );
};

export const MyBookingsPage: React.FC = () => {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('ALL');
  const PAGE_SIZE = 10;

  // Payment Modal State
  const [selectedPaymentBooking, setSelectedPaymentBooking] = useState<Booking | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedDetailBooking, setSelectedDetailBooking] = useState<Booking | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  async function fetchBookings() {
    try {
      setLoading(true);
      const data = await bookingService.getMyBookings();
      setBookings(data);
    } catch (err) {
      console.error('Failed to load bookings:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBookings();
  }, []);

  const filterCounts = useMemo(() => {
    const pending = bookings.filter(isBookingPaymentPending).length;
    const paid = bookings.filter((b) => {
      if (b.status === 'CANCELLED' || b.status === 'EXPIRED') return false;
      const { paidAmount, balanceDue } = getBookingAmounts(b);
      return !isBookingPaymentPending(b) && paidAmount > 0 && balanceDue <= 0;
    }).length;
    return { all: bookings.length, pending, paid };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (paymentFilter === 'PENDING') {
      return bookings.filter(isBookingPaymentPending);
    }
    if (paymentFilter === 'PAID') {
      return bookings.filter((b) => {
        if (b.status === 'CANCELLED' || b.status === 'EXPIRED') return false;
        const { paidAmount, balanceDue } = getBookingAmounts(b);
        return !isBookingPaymentPending(b) && paidAmount > 0 && balanceDue <= 0;
      });
    }
    return bookings;
  }, [bookings, paymentFilter]);

  const paginatedBookings = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredBookings.slice(start, start + PAGE_SIZE);
  }, [filteredBookings, currentPage]);

  const handleFilterChange = (next: PaymentFilter) => {
    setPaymentFilter(next);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Back to Dashboard */}
      <div>
        <BackButton to="/dashboard" label="Back to Dashboard" />
      </div>

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BookmarkCheck className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            My Bookings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Complete record of your reserved exhibition stalls, payment verification status, and tax invoices.
          </p>
        </div>

        {!loading && bookings.length > 0 && (
          <div className="inline-flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 shadow-xs w-fit max-w-full lg:shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mr-1">
              <Filter className="w-3.5 h-3.5" />
              Payment Filter:
            </span>
            {(
              [
                { id: 'ALL' as const, label: 'All Bookings', count: filterCounts.all },
                { id: 'PENDING' as const, label: 'Pending Payment', count: filterCounts.pending },
                { id: 'PAID' as const, label: 'Fully Paid', count: filterCounts.paid },
              ]
            ).map((tab) => {
              const isActive = paymentFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleFilterChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                      isActive
                        ? 'bg-blue-500 text-white'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="p-12 text-center text-slate-500 dark:text-slate-400 animate-pulse font-medium">
          Loading Bookings...
        </div>
      ) : bookings.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <BookmarkCheck className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">No Stall Bookings Yet</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Explore trade fairs to select and reserve exhibition stalls.</p>
          <Link to="/exhibitions" className="inline-block pt-2">
            <Button variant="primary" size="sm">
              Explore Exhibitions
            </Button>
          </Link>
        </div>
      ) : filteredBookings.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
              <BookmarkCheck className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {paymentFilter === 'PENDING'
                  ? 'No Pending Payment Bookings'
                  : 'No Fully Paid Bookings Yet'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {paymentFilter === 'PENDING'
                  ? 'All your active stall bookings have been settled.'
                  : 'Bookings with settled full payments will appear here.'}
              </p>
              <button
                type="button"
                onClick={() => handleFilterChange('ALL')}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Show All Bookings
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[950px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-bold">
                    <th className="w-12 py-3.5 px-3 text-center">S.No</th>
                    <th className="py-3.5 px-4">Booking Ref</th>
                    <th className="py-3.5 px-4">Booked Date & Time</th>
                    <th className="py-3.5 px-4">Exhibition Event</th>
                    <th className="py-3.5 px-4">Stall Number</th>
                    <th className="py-3.5 px-4">Company Entity</th>
                    <th className="py-3.5 px-4">Status & Payment</th>
                    <th className="py-3.5 px-4 text-right">Financials (Total / Paid / Due)</th>
                    <th className="py-3.5 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                  {paginatedBookings.map((b, idx) => {
                    const { grandTotal, paidAmount, balanceDue } = getBookingAmounts(b);
                    const isEligibleForPayment =
                      b.status !== 'CANCELLED' &&
                      b.status !== 'EXPIRED' &&
                      b.status !== 'PENDING_CHEQUE_VERIFICATION' &&
                      b.paymentStatus !== 'PAID' &&
                      (b.paymentStatus as string) !== 'PAID_FULL' &&
                      balanceDue > 0 &&
                      paidAmount > 0;

                return (
                  <tr key={b.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/60 transition-colors">
                    <td className="w-12 py-3.5 px-3 text-center font-mono font-bold text-slate-400">
                      {(currentPage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-blue-700 dark:text-blue-400">{b.bookingReference}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-700 dark:text-slate-300">
                        {formatDisplayDate(b.createdAt)}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                        {formatDisplayTime(b.createdAt)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">{b.exhibition?.title}</td>
                    <td className="py-3.5 px-4 font-bold text-slate-700 dark:text-slate-300">Stall(s) {b.stalls?.map(bs => bs.stall?.stallNumber).join(', ')}</td>
                    <td className="py-3.5 px-4">{b.company?.name}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <BookingStatusBadge status={b.status} />
                        <PaymentStatusBadge status={b.paymentStatus || 'UNPAID'} />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <span className="font-mono font-extrabold text-slate-900 dark:text-slate-100 block">
                        ₹{grandTotal.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono block">
                        Paid: ₹{paidAmount.toLocaleString()}
                      </span>
                      {balanceDue > 0 ? (
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-mono font-bold block">
                          Due: ₹{balanceDue.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block">
                          Settled
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<Eye className="w-3.5 h-3.5 text-blue-600" />}
                          onClick={() => {
                            setSelectedDetailBooking(b);
                            setIsDetailModalOpen(true);
                          }}
                          title="View full booking & payment transactions"
                        >
                          Details
                        </Button>
                        {isEligibleForPayment && (
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<CreditCard className="w-3.5 h-3.5" />}
                            onClick={() => {
                              setSelectedPaymentBooking(b);
                              setIsPaymentModalOpen(true);
                            }}
                          >
                            Pay Remaining (₹{balanceDue.toLocaleString()})
                          </Button>
                        )}
                        {(() => {
                          const isSettled =
                            paidAmount > 0 &&
                            balanceDue <= 0 &&
                            (b.paymentStatus === 'PAID' || (b.paymentStatus as string) === 'PAID_FULL');

                          if (paidAmount <= 0) {
                            return <span className="text-[11px] text-slate-400 italic">No Payment</span>;
                          }

                          return (
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              {isSettled ? (
                                <>
                                  {b.invoice && (
                                    <Link to={`/invoices/${b.invoice.id}`}>
                                      <Button variant="outline" size="sm" leftIcon={<FileText className="w-3.5 h-3.5" />}>
                                        View Invoice
                                      </Button>
                                    </Link>
                                  )}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    leftIcon={<Download className="w-3.5 h-3.5" />}
                                    onClick={() => {
                                      const sp = (b.payments || []).filter((p: any) => p.status === 'SUCCESS');
                                      const latest = sp[sp.length - 1];
                                      downloadInvoicePdf(
                                        latest?.invoice?.id || latest?.id || b.invoice?.id || b.id,
                                        b.bookingReference
                                      );
                                    }}
                                    title="Download Official Tax Invoice"
                                  >
                                    Invoice
                                  </Button>
                                </>
                              ) : (
                                <Tooltip
                                  content="Invoice on Full Pay"
                                  description="Official tax invoice is generated once the full booking amount is paid."
                                  position="left"
                                  delay={50}
                                  animate={false}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toast.info('Invoice on Full Pay', {
                                        description: 'Official tax invoice is generated once the full booking amount is paid.',
                                      })
                                    }
                                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
                                    aria-label="Invoice on Full Pay"
                                  >
                                    <Info className="w-3.5 h-3.5" />
                                  </button>
                                </Tooltip>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          <TablePagination
            currentPage={currentPage}
            totalItems={filteredBookings.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
            itemLabel="bookings"
          />
        </div>
      )}

      {/* Complete Payment Modal */}
      <CompletePaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedPaymentBooking(null);
        }}
        booking={selectedPaymentBooking}
        onSuccess={fetchBookings}
      />

      {/* Booking Detail & Payment Transactions Audit Modal */}
      <BookingDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false);
          setSelectedDetailBooking(null);
        }}
        booking={selectedDetailBooking}
        onRefresh={fetchBookings}
      />
    </div>
  );
};
