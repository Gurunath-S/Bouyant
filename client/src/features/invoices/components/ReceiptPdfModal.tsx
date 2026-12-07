import React from 'react';
import { downloadReceiptPdf } from '../../../utils/downloadReceiptPdf';
import { PdfPreviewModal } from './PdfPreviewModal';

export interface ReceiptPdfModalProps {
  isOpen?: boolean;
  onClose: () => void;
  targetIdOrReference?: string | null;
  receiptNumber?: string | number;
  receipt?: { id: string; receiptNumber?: number | string } | null;
  title?: string;
}

/**
 * Payment Receipt / Bill PDF viewer and download modal.
 */
export const ReceiptPdfModal: React.FC<ReceiptPdfModalProps> = ({
  isOpen,
  onClose,
  targetIdOrReference,
  receiptNumber,
  receipt,
  title,
}) => {
  const resolvedTarget = targetIdOrReference ?? receipt?.id ?? null;
  const resolvedOpen = isOpen !== undefined ? isOpen : Boolean(receipt?.id);
  const rawNumber = receiptNumber ?? receipt?.receiptNumber;
  const resolvedLabel = rawNumber != null ? String(rawNumber) : undefined;

  const endpointPath = resolvedTarget
    ? `/receipt/${encodeURIComponent(resolvedTarget)}/receipt`
    : null;

  return (
    <PdfPreviewModal
      isOpen={resolvedOpen}
      onClose={onClose}
      endpointPath={endpointPath}
      modalTitle={title || `Payment Receipt${resolvedLabel ? ` #${resolvedLabel}` : ''}`}
      badgeLabel="PAYMENT RECEIPT"
      referenceLabel={resolvedLabel}
      loadingTitle="Loading Payment Receipt..."
      loadingDescription="Preparing payment receipt details, payment mode verification, and formatting."
      errorTitle="Unable to Preview Payment Receipt"
      errorFallbackMessage="Unable to retrieve payment receipt from the server."
      iframeTitle={`Receipt ${resolvedLabel || resolvedTarget || ''}`}
      onDownload={async () => {
        if (!resolvedTarget) return;
        await downloadReceiptPdf(
          resolvedTarget,
          resolvedLabel ? `Receipt-${resolvedLabel}.pdf` : undefined
        );
      }}
    />
  );
};
