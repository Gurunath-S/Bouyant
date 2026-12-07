import React from 'react';
import { downloadInvoicePdf } from '../../../utils/downloadInvoicePdf';
import { PdfPreviewModal } from './PdfPreviewModal';

export interface InvoicePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetIdOrReference: string | null;
  invoiceNumber?: string;
  title?: string;
}

/**
 * Official Tax Invoice PDF viewer and download modal.
 */
export const InvoicePdfModal: React.FC<InvoicePdfModalProps> = ({
  isOpen,
  onClose,
  targetIdOrReference,
  invoiceNumber,
  title,
}) => {
  const endpointPath = targetIdOrReference
    ? `/invoices/${encodeURIComponent(targetIdOrReference)}/pdf`
    : null;

  return (
    <PdfPreviewModal
      isOpen={isOpen}
      onClose={onClose}
      endpointPath={endpointPath}
      modalTitle={title || `Official Tax Invoice${invoiceNumber ? `: ${invoiceNumber}` : ''}`}
      badgeLabel="OFFICIAL GST TAX INVOICE"
      referenceLabel={invoiceNumber}
      loadingTitle="Loading Official Tax Invoice..."
      loadingDescription="Rendering exact layout with GSTIN breakdown, HSN/SAC codes, and authorized verification."
      errorTitle="Unable to Preview Tax Invoice"
      errorFallbackMessage="Unable to retrieve official invoice from the server."
      iframeTitle={`Invoice ${invoiceNumber || targetIdOrReference || ''}`}
      onDownload={async () => {
        if (!targetIdOrReference) return;
        await downloadInvoicePdf(
          targetIdOrReference,
          invoiceNumber ? `Invoice-${invoiceNumber}.pdf` : undefined
        );
      }}
    />
  );
};
