import React, { useState, useEffect } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { bookingService } from '../../../services/bookings/bookingService';
import { ContractFormDocument } from './ContractFormDocument';
import { ContractFormViewData } from './contractUtils';
import {
  Download,
  Printer,
  Send,
  FileText,
  CheckCircle2,
  AlertCircle,
  Mail,
  Loader2,
} from 'lucide-react';

interface ContractFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: ContractFormViewData;
  bookingId?: string;
  bookingReference?: string;
  defaultRecipientEmail?: string;
  /** Preview mode for Step 3 before booking is created in DB */
  previewPdfPayload?: {
    exhibitionId: string;
    companyId: string;
    stallIds: string[];
    paymentType: 'FULL' | 'PARTIAL';
    partialPercentage?: number;
    paymentMode: 'ONLINE_RAZORPAY' | 'CASH' | 'CHEQUE';
    chequeDetails?: { chequeNumber: string; bankName: string; chequeDate: string };
    discountAmount?: number;
    discountType?: 'AMOUNT' | 'PERCENT';
    referenceNote?: string;
  };
}

export const ContractFormModal: React.FC<ContractFormModalProps> = ({
  isOpen,
  onClose,
  data,
  bookingId,
  bookingReference,
  defaultRecipientEmail = '',
  previewPdfPayload,
}) => {
  const [recipientEmail, setRecipientEmail] = useState(defaultRecipientEmail || data.exhibitor.email || '');
  const [customMessage, setCustomMessage] = useState('');
  const [showSendPanel, setShowSendPanel] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRecipientEmail(defaultRecipientEmail || data.exhibitor.email || '');
      setCustomMessage('');
      setShowSendPanel(false);
      setFeedback(null);
    }
  }, [isOpen, defaultRecipientEmail, data.exhibitor.email]);

  const handleDownloadPdf = async () => {
    try {
      setDownloading(true);
      setFeedback(null);
      if (bookingId) {
        await bookingService.downloadBookingContractPdf(bookingId, bookingReference);
      } else if (previewPdfPayload) {
        await bookingService.previewContractFormPdf(
          previewPdfPayload,
          `Contract-${data.exhibitor.companyName || 'Preview'}.pdf`
        );
      }
      setFeedback({ type: 'success', text: 'Contract Form PDF downloaded successfully.' });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Failed to download Contract Form PDF.',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintPdf = async () => {
    try {
      setPrinting(true);
      setFeedback(null);
      if (bookingId) {
        await bookingService.printBookingContractPdf(bookingId);
      } else if (previewPdfPayload) {
        await bookingService.printPreviewContractFormPdf(previewPdfPayload);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Failed to prepare Contract Form for printing.',
      });
    } finally {
      setPrinting(false);
    }
  };

  const handleSendToClient = async () => {
    if (!bookingId) return;
    const trimmed = recipientEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setFeedback({ type: 'error', text: 'Please enter a valid recipient email address.' });
      return;
    }

    try {
      setSending(true);
      setFeedback(null);
      const res = await bookingService.sendBookingContractToClient(bookingId, {
        email: trimmed,
        customMessage: customMessage.trim() || undefined,
      });
      setShowSendPanel(false);
      setFeedback({
        type: 'success',
        text: `Contract Form PDF emailed to ${res?.sentTo || trimmed}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Failed to email Contract Form PDF.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Stall Registration Contract Form${bookingReference ? ` — ${bookingReference}` : ' (Pre-Payment Preview)'}`}
      maxWidth="5xl"
    >
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <FileText className="w-4 h-4 text-[#09539b] dark:text-blue-400 shrink-0" />
            <div>
              <p className="font-bold text-slate-900 dark:text-slate-100">
                {bookingId ? 'Admin Contract Agreement Document' : 'Live Pre-Payment Contract Preview'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {data.paymentRows.some((r) => r.isEmpty)
                  ? 'Pending payment detected — includes recorded payment line(s) + 1 blank balance line.'
                  : 'Fully settled — displays completed payment details without extra blank row.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrintPdf}
              disabled={printing || downloading}
              leftIcon={printing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
            >
              {printing ? 'Preparing Print...' : 'Print'}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={downloading || printing}
              leftIcon={downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            >
              {downloading ? 'Preparing PDF...' : 'Download PDF'}
            </Button>

            {bookingId && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  setShowSendPanel((prev) => !prev);
                  setFeedback(null);
                }}
                leftIcon={<Send className="w-3.5 h-3.5" />}
                className="bg-[#09539b] hover:bg-[#07427d] text-white"
              >
                Send to Client
              </Button>
            )}
          </div>
        </div>

        {/* Send Email Panel (Only when Admin explicitly chooses Send on a booking) */}
        {bookingId && showSendPanel && (
          <div className="p-4 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-[#012970] dark:text-blue-300 flex items-center gap-1.5">
                <Mail className="w-4 h-4" /> Send Stall Registration Contract Form to Client
              </h4>
              <span className="text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                Manual Admin Dispatch Only
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Client Recipient Email <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Optional Note to Exhibitor
                </label>
                <input
                  type="text"
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  placeholder="e.g. Please review, sign, and return with stamp."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowSendPanel(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleSendToClient}
                disabled={sending}
                leftIcon={sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {sending ? 'Sending...' : 'Confirm & Send Email'}
              </Button>
            </div>
          </div>
        )}

        {/* Feedback Alert */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* 2-Page Document Preview Canvas */}
        <div className="bg-slate-200/70 dark:bg-slate-950 p-3 sm:p-5 rounded-xl border border-slate-300 dark:border-slate-800 max-h-[68vh] overflow-y-auto">
          <ContractFormDocument data={data} showPage2={true} />
        </div>
      </div>
    </Modal>
  );
};
