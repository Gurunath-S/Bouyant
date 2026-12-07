import React, { useEffect, useState, useCallback, } from 'react';
import { Link,useSearchParams} from 'react-router-dom';
import { apiClient } from '../../../services/api/apiClient';
import { Invoice } from '../../../types';
import { FileText, Download, Eye, Search, X,Receipt as ReceiptIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { formatDisplayDateTime } from '../../../utils/date';
import { downloadInvoicePdf } from '../../../utils/downloadInvoicePdf';
import { downloadReceiptPdf} from '../../../utils/downloadReceiptPdf';
import { TablePagination } from '../../../components/ui/TablePagination';
import { ReceiptPdfModal } from '../components/ReceiptPdfModal';
export const MyInvoicesPage: React.FC = () => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');


const [searchParams, setSearchParams] = useSearchParams();
const activeTab = searchParams.get('tab') === 'invoices' ? 'invoices' : 'receipts';

const [receipts, setReceipts] = useState<any[]>([]);
const [totalReceipts, setTotalReceipts] = useState(0);
const [previewReceipt, setPreviewReceipt] = useState<{
  id: string;
  receiptNumber: number;
} | null>(null);


  const reqIdRef = React.useRef(0);

  const extractListPayload = (res: any, key: 'invoices' | 'receipts') => {
    const payload = res?.data ?? res;
    const result =
      payload?.data && !Array.isArray(payload.data) ? payload.data : payload;
    const rawList = result?.[key];
    const list = Array.isArray(rawList)
      ? rawList
      : Array.isArray(result)
        ? result
        : Array.isArray(result?.data)
          ? result.data
          : [];
    const total = typeof result?.total === 'number' ? result.total : list.length;
    return { list, total };
  };

  const fetchInvoices = useCallback(
    async (page: number, limit: number, q: string) => {
      const reqId = ++reqIdRef.current;

      try {
        setLoading(true);
        const res: any = await apiClient.get('/invoices/my-invoices', {
          params: {
            page,
            limit,
            search: q || undefined,
          },
        });
        if (reqId !== reqIdRef.current) return;

        const { list, total } = extractListPayload(res, 'invoices');
        setInvoices(list);
        setTotalInvoices(total);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        console.error('Failed to load invoices:', err);
        setInvoices([]);
        setTotalInvoices(0);
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  const fetchReceipts = useCallback(
    async (page: number, limit: number, q: string) => {
      const reqId = ++reqIdRef.current;
      try {
        setLoading(true);
        const res: any = await apiClient.get('/receipt/my-receipts', {
          params: { page, limit, search: q || undefined },
        });
        if (reqId !== reqIdRef.current) return;

        const { list, total } = extractListPayload(res, 'receipts');
        setReceipts(list);
        setTotalReceipts(total);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        console.error('Failed to load receipts:', err);
        setReceipts([]);
        setTotalReceipts(0);
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    },
    []
  );

  // Preload companion tab total count so both badges show immediately
  useEffect(() => {
    let active = true;
    const endpoint = activeTab === 'receipts' ? '/invoices/my-invoices' : '/receipt/my-receipts';
    const key = activeTab === 'receipts' ? 'invoices' : 'receipts';
    apiClient
      .get(endpoint, { params: { page: 1, limit: 1 } })
      .then((res: any) => {
        if (!active) return;
        const { total } = extractListPayload(res, key);
        if (key === 'invoices') setTotalInvoices(total);
        else setTotalReceipts(total);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab]);
  // Debounce search input
useEffect(() => {
  const timer = setTimeout(() => {
    setCurrentPage(1);
    setSearch(searchInput.trim());
  }, 400);

  return () => clearTimeout(timer);
}, [searchInput]);

  useEffect(() => {
    if (activeTab === 'receipts') {
      fetchReceipts(currentPage, pageSize, search);
    } else {
      fetchInvoices(currentPage, pageSize, search);
    }
  }, [activeTab, currentPage, pageSize, search, fetchInvoices, fetchReceipts]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    setSearch(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSearch('');
    setCurrentPage(1);
  };

  const handleTabChange = (tab: 'invoices' | 'receipts') => {
  setSearchParams(tab === 'invoices' ? { tab: 'invoices' } : {});
  setCurrentPage(1);
  setSearchInput('');
  setSearch('');
};


  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />
          Invoices &amp; Receipts
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Official GST tax invoices and payment receipts for your stall bookings — view or download anytime.
        </p>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => handleTabChange('receipts')}
          className={`flex items-center gap-2 py-3 px-4 font-bold text-xs border-b-2 transition-all cursor-pointer ${
            activeTab === 'receipts'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <ReceiptIcon className="w-4 h-4" />
          <span>Receipts</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
              activeTab === 'receipts'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {totalReceipts}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('invoices')}
          className={`flex items-center gap-2 py-3 px-4 font-bold text-xs border-b-2 transition-all cursor-pointer ${
            activeTab === 'invoices'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Tax Invoices</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
              activeTab === 'invoices'
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {totalInvoices}
          </span>
        </button>
      </div>

      {/* Search Bar */}
      <form onSubmit={handleSearch} className="flex items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={ activeTab === 'receipts'
                  ? 'Search by receipt no., booking ref or exhibition...'
                  : 'Search by invoice no. or exhibition...'
              }
            className="w-full pl-8 pr-8 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-slate-200 placeholder:text-slate-400"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>  
      </form>

      {/* Content */}
       {activeTab === 'invoices' ? (
        loading ? (

        <div className="p-12 text-center text-slate-500 dark:text-slate-400 animate-pulse font-medium">
          Loading invoices…
        </div>
      ) : invoices.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <FileText className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
            {search ? 'No invoices match your search' : 'No Invoices Issued Yet'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {search
              ? 'Try a different invoice number or exhibition name.'
              : 'Invoices are generated automatically once a stall booking payment is completed.'}
          </p>
          {search && (
            <button
              onClick={handleClearSearch}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-bold">
                  <th className="w-10 py-3.5 px-3 text-center">S.No</th>
                  <th className="py-3.5 px-4">Invoice No.</th>
                  <th className="py-3.5 px-4">Exhibition</th>
                  <th className="py-3.5 px-4">Stalls</th>
                  <th className="py-3.5 px-4">Issue Date & Time</th>
                  <th className="py-3.5 px-4 text-right">Base (excl. GST)</th>
                  <th className="py-3.5 px-4 text-right">GST 18%</th>
                  <th className="py-3.5 px-4 text-right">Grand Total</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                {invoices.map((inv, idx) => {
                  const stallNumbers =
                    (inv as any).booking?.stalls
                      ?.map((s: any) => s.stall?.stallNumber || s.stallId)
                      .join(', ') || '—';
                  const exhibitionTitle =
                    (inv as any).booking?.exhibition?.title || '—';

                  return (
                    <tr
                      key={inv.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="w-10 py-3.5 px-3 text-center font-mono text-slate-400 font-bold">
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td
                        className="py-3.5 px-4 text-slate-700 dark:text-slate-300 max-w-[180px]"
                        title={exhibitionTitle}
                      >
                        {exhibitionTitle}
                      </td>
                      <td
                        className="py-3.5 px-4 text-slate-600 dark:text-slate-400 max-w-[120px] truncate"
                        title={stallNumbers}
                      >
                        {stallNumbers}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap font-medium">
                        {formatDisplayDateTime(inv.issueDate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        ₹{Number(inv.totalAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-amber-700 dark:text-amber-400">
                        ₹{Number(inv.taxAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        ₹{Number(inv.grandTotal || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <Link to={`/invoices/${inv.id}`}>
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<Eye className="w-3.5 h-3.5" />}
                            >
                              View
                            </Button>
                          </Link>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={
                              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            }
                            onClick={() =>
                              downloadInvoicePdf(inv.id, inv.invoiceNumber)
                            }
                          >
                            Invoice
                          </Button>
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
            totalItems={totalInvoices}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            itemLabel="invoices"
          />
        </div>
          )) : loading ? (
        <div className="p-12 text-center text-slate-500 dark:text-slate-400 animate-pulse font-medium">
          Loading receipts…
        </div>
      ) : receipts.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
          <ReceiptIcon className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
            {search ? 'No receipts match your search' : 'No Receipts Issued Yet'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {search
              ? 'Try a different receipt number, booking reference, or exhibition name.'
              : 'Payment receipts are generated automatically once a payment is verified.'}
          </p>
          {search && (
            <button
              onClick={handleClearSearch}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider font-bold">
                  <th className="w-10 py-3.5 px-3 text-center">S.No</th>
                  <th className="py-3.5 px-4">Receipt No.</th>
                  <th className="py-3.5 px-4">Booking Ref</th>
                  <th className="py-3.5 px-4">Exhibition</th>
                  <th className="py-3.5 px-4">Payment Mode</th>
                  <th className="py-3.5 px-4">Paid Date &amp; Time</th>
                  <th className="py-3.5 px-4 text-right">Amount</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                {receipts.map((rec, idx) => {
                  const exhibitionTitle = rec.booking?.exhibition?.title || '—';
                  const bookingRef = rec.booking?.bookingReference || '—';
                  const paidDate = rec.payment?.paidAt || rec.payment?.createdAt || rec.createdAt;
                  const rawChannel = rec.payment?.razorpayMethod || rec.payment?.paymentMethod;
                  const razorpayChannel = rawChannel ? String(rawChannel).trim().toUpperCase() : '';
                  const modeLabel =
                    rec.payment?.paymentMode === 'ONLINE_RAZORPAY'
                      ? razorpayChannel
                        ? `ONLINE (${razorpayChannel})`
                        : 'ONLINE RAZORPAY'
                      : rec.payment?.paymentMode || '—';

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="w-10 py-3.5 px-3 text-center font-mono text-slate-400 font-bold">
                        {(currentPage - 1) * pageSize + idx + 1}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        #{rec.receiptNumber}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {bookingRef}
                      </td>
                      <td
                        className="py-3.5 px-4 text-slate-700 dark:text-slate-300 max-w-[180px]"
                        title={exhibitionTitle}
                      >
                        {exhibitionTitle}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                        {modeLabel}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap font-medium">
                        {formatDisplayDateTime(paidDate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        ₹{Number(rec.payment?.amount ?? rec.grandTotal ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                           onClick={() => setPreviewReceipt({ id: rec.id, receiptNumber: rec.receiptNumber })}
                          >
                            View
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={
                              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            }
                            onClick={() =>
                              downloadReceiptPdf(rec.id, rec.receiptNumber)
                            }
                          >
                            Receipt
                          </Button>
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
            totalItems={totalReceipts}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            itemLabel="receipts"
          />
        </div>
      )}

      {/* Receipt PDF Preview Modal */}
      <ReceiptPdfModal
        receipt={previewReceipt}
        onClose={() => setPreviewReceipt(null)}
      />
    </div>
  );
};
 