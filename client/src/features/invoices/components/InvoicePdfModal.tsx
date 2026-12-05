import React, { useEffect, useState, useRef } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { downloadInvoicePdf, downloadReceiptPdf, fetchAuthenticatedPdfBlob } from '../../../utils/downloadInvoicePdf';
import {
  FileText,
  Download,
  ExternalLink,
  Printer,
  RefreshCw,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

export interface InvoicePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetIdOrReference: string | null;
  invoiceNumber?: string;
  title?: string;
  documentType?: 'INVOICE' | 'RECEIPT';
}

export const InvoicePdfModal: React.FC<InvoicePdfModalProps> = ({
  isOpen,
  onClose,
  targetIdOrReference,
  invoiceNumber,
  title,
  documentType = 'INVOICE',
}) => {
  const isReceipt = documentType === 'RECEIPT';
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pdfCanvasContainerRef = useRef<HTMLDivElement>(null);
  const [mobileRenderLoading, setMobileRenderLoading] = useState(false);
  const isMobile = typeof window !== 'undefined' && (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    window.innerWidth < 1024 ||
    ('ontouchstart' in window)
  );
  useEffect(() => {
    if (!isOpen || !targetIdOrReference) {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setError(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const fetchPdfBlob = async () => {
      setLoading(true);
      setError(null);

      try {
        const endpoint = isReceipt
          ? `/receipt/${encodeURIComponent(targetIdOrReference)}/receipt`
          : `/invoices/${encodeURIComponent(targetIdOrReference)}/pdf`;

        const pdfBlob = await fetchAuthenticatedPdfBlob(endpoint);

        if (cancelled) return;

        if (!pdfBlob || pdfBlob.size === 0) {
          throw new Error(
            isReceipt
              ? 'Unable to retrieve payment bill PDF from the server.'
              : 'Unable to retrieve official PDF buffer from the server.'
          );
        }

        objectUrl = URL.createObjectURL(pdfBlob);
        setPdfUrl(objectUrl);
      } catch (err: any) {
        if (!cancelled) {
          console.error('Failed to load PDF for viewing:', err);
          setError(
            err?.response?.data?.message ||
              err?.message ||
              (isReceipt
                ? 'Failed to load the payment bill PDF.'
                : 'Failed to load the official invoice PDF.')
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchPdfBlob();

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [isOpen, targetIdOrReference, isReceipt, retryCount]);
    // Render full visual invoice on mobile devices using Canvas
  useEffect(() => {
    if (!isMobile || !pdfUrl || !isOpen) return;

    let isMounted = true;

    const renderPdf = async () => {
      setMobileRenderLoading(true);
      try {
        if (!(window as any).pdfjsLib) {
          await new Promise<void>((resolve, reject) => {
            const existingScript = document.querySelector('script[src*="pdf.js"]');
            if (existingScript) existingScript.remove();
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
            script.async = true;
            script.onload = () => {
              try {
                (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc =
                  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
              } catch (_) {}
              resolve();
            };
            script.onerror = () => reject(new Error('Failed to load PDF engine'));
            document.head.appendChild(script);
          });
        }

        const pdfjs = (window as any).pdfjsLib;
        const loadingTask = pdfjs.getDocument(pdfUrl);
        const pdf = await loadingTask.promise;

        if (!isMounted || !pdfCanvasContainerRef.current) return;
        pdfCanvasContainerRef.current.innerHTML = '';

        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const containerWidth = pdfCanvasContainerRef.current.clientWidth || window.innerWidth - 48;
          const unscaledViewport = page.getViewport({ scale: 1 });
          const scale = containerWidth / unscaledViewport.width;
          const viewport = page.getViewport({ scale: Math.max(scale, 1.2) });

          const canvas = document.createElement('canvas');
          canvas.className = 'w-full shadow-md rounded-lg mb-4 bg-white border border-slate-200 dark:border-slate-700 block';
          const ctx = canvas.getContext('2d');
          canvas.height = viewport.height;
          canvas.width = viewport.width;

          await page.render({ canvasContext: ctx, viewport }).promise;

          if (isMounted && pdfCanvasContainerRef.current) {
            pdfCanvasContainerRef.current.appendChild(canvas);
          }
        }
      } catch (err) {
        console.error('Failed to render PDF on modal canvas:', err);
      } finally {
        if (isMounted) setMobileRenderLoading(false);
      }
    };

    renderPdf();

    return () => {
      isMounted = false;
    };
  }, [isMobile, pdfUrl, isOpen]);

  const handlePrint = () => {
    if (iframeRef.current && iframeRef.current.contentWindow) {
      try {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
        return;
      } catch (e) {
        console.warn('Iframe print failed, falling back to window.open print:', e);
      }
    }
    if (pdfUrl) {
      const printWindow = window.open(pdfUrl, '_blank');
      printWindow?.addEventListener('load', () => {
        printWindow.print();
      });
    }
  };

  const handleDownload = async () => {
    if (!targetIdOrReference) return;
    setIsDownloading(true);
    try {
      if (isReceipt) {
        await downloadReceiptPdf(
          targetIdOrReference,
          invoiceNumber ? `Receipt-${invoiceNumber}.pdf` : undefined
        );
      } else {
        await downloadInvoicePdf(
          targetIdOrReference,
          invoiceNumber ? `Invoice-${invoiceNumber}.pdf` : undefined
        );
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const modalTitle =
    title ||
    (isReceipt
      ? `Payment Bill / Receipt${invoiceNumber ? ` #${invoiceNumber}` : ''}`
      : `Official Tax Invoice & Bill${invoiceNumber ? `: ${invoiceNumber}` : ''}`);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      maxWidth="6xl"
    >
      <div className="space-y-4">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md text-[11px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 flex items-center gap-1.5 shadow-sm">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isReceipt ? 'PAYMENT BILL / RECEIPT' : 'OFFICIAL GST TAX INVOICE'}</span>
            </span>
            {invoiceNumber && (
              <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                {invoiceNumber}
              </span>
            )}
            <span className="hidden sm:inline-flex text-[11px] text-slate-500 dark:text-slate-400 italic">
              Exact 1:1 view of downloaded PDF
            </span>
          </div>

          <div className="flex items-center gap-2">
            {pdfUrl && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrint}
                  leftIcon={<Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />}
                  className="text-xs"
                  title="Print this invoice directly"
                >
                  Print
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(pdfUrl, '_blank')}
                  leftIcon={<ExternalLink className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />}
                  className="text-xs"
                  title="Open PDF in new tab"
                >
                  Full Page
                </Button>
              </>
            )}

            <Button
              variant="primary"
              size="sm"
              disabled={isDownloading || !targetIdOrReference}
              onClick={handleDownload}
              leftIcon={
                isDownloading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-white" />
                )
              }
              className="bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm"
              title="Download official PDF copy (.pdf)"
            >
              {isDownloading ? 'Downloading...' : 'Download PDF (.pdf)'}
            </Button>
          </div>
        </div>

        {/* PDF Viewer Container */}
        <div
          className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 shadow-inner w-full relative"
          style={{ height: '75vh', minHeight: '620px', width: '100%' }}
        >
          {loading ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[620px] gap-3 text-slate-600 dark:text-slate-400 p-8">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-purple-600 dark:text-purple-400 animate-spin" />
              </div>
              <div className="text-center space-y-1">
                <p className="font-bold text-sm text-slate-800 dark:text-slate-200">
                  {isReceipt ? 'Loading Payment Bill / Receipt PDF...' : 'Loading Official Tax Invoice & Bill PDF...'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  {isReceipt
                    ? 'Preparing payment receipt details, payment mode verification, and formatting.'
                    : 'Rendering exact layout with GSTIN breakdown, HSN/SAC codes, and authorized verification.'}
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center h-full min-h-[500px] gap-4 p-8 text-center bg-white dark:bg-slate-900">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <FileText className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                  {isReceipt ? 'Unable to Preview Payment Bill' : 'Unable to Preview Tax Invoice'}
                </h3>
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              </div>
              <div className="flex gap-2 mt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setError(null);
                    setRetryCount((c) => c + 1);
                  }}
                  leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                >
                  Retry Loading
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleDownload}
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                  className="bg-purple-600 hover:bg-purple-700 text-white"
                >
                  Download Directly
                </Button>
              </div>
            </div>
            ) : pdfUrl ? (
            isMobile ? (
              /* Mobile View: High Quality Canvas */
              <div className="p-2 sm:p-4 bg-slate-100 dark:bg-slate-900 overflow-y-auto max-h-[70vh]">
                {mobileRenderLoading && (
                  <div className="flex flex-col items-center justify-center py-8 text-slate-500 gap-2">
                    <Loader2 className="w-6 h-6 text-purple-600 animate-spin" />
                    <p className="text-xs">Rendering mobile invoice preview...</p>
                  </div>
                )}
                <div ref={pdfCanvasContainerRef} className="flex flex-col items-center w-full" />
              </div>
            ) : (
              /* Desktop View: Standard iframe */
              <iframe
                ref={iframeRef}
                src={`${pdfUrl}#toolbar=1&view=FitH`}
                title={`Invoice ${invoiceNumber || targetIdOrReference || ''}`}
                className="w-full border-0 bg-white"
                style={{ width: '100%', height: '100%', minHeight: '620px', display: 'block' }}
              />
            )
          ) : null}
        </div>
      </div>
    </Modal>
  );
};
