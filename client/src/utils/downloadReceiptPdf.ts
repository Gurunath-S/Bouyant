import {
  fetchAuthenticatedPdfBlob,
  showPdfDownloadToast,
  triggerPdfBlobDownload,
} from './pdfClient';

/**
 * Resolve the target ID and display label for a specific payment's Receipt / Bill.
 */
export function getPaymentReceiptTarget(payment: any): { id: string; label?: string } | null {
  if (!payment) return null;
  const id = payment.receipt?.id || payment.id || payment.paymentReference;
  if (!id) return null;
  const label =
    payment.receipt?.receiptNumber != null
      ? String(payment.receipt.receiptNumber)
      : payment.paymentReference || undefined;
  return { id, label };
}

/**
 * Resolve the latest successful payment's Receipt / Bill target on a booking.
 */
export function getLatestBookingReceiptTarget(booking: any): { id: string; label?: string } | null {
  if (!booking) return null;
  const successPayments = (booking.payments || []).filter((p: any) => p.status === 'SUCCESS');
  const latest = successPayments[successPayments.length - 1];
  if (latest) {
    return getPaymentReceiptTarget(latest);
  }
  const latestReceipt = booking.receipts?.[0];
  if (latestReceipt?.id) {
    return {
      id: latestReceipt.id,
      label: latestReceipt.receiptNumber != null ? String(latestReceipt.receiptNumber) : undefined,
    };
  }
  return null;
}

/**
 * Fetch an object URL for previewing a Receipt PDF in the browser.
 */
export async function fetchReceiptPdfBlobUrl(receiptIdOrRef: string): Promise<string> {
  const blob = await fetchAuthenticatedPdfBlob(`/receipt/${encodeURIComponent(receiptIdOrRef)}/receipt`);
  if (!blob || blob.size === 0) {
    throw new Error('Unable to retrieve payment bill PDF from the server.');
  }
  return URL.createObjectURL(blob);
}

/**
 * Downloads a Payment Bill / Receipt PDF by receiptId, paymentId, paymentReference, or receiptNumber.
 */
export async function downloadReceiptPdf(
  target:
    | string
    | { id?: string; paymentReference?: string; receipt?: { id?: string; receiptNumber?: number | string } | null },
  customFilenameOrNumber?: string | number
): Promise<void> {
  let idOrReference = '';
  let receiptNum: string | number | undefined;
  if (typeof target === 'string') {
    idOrReference = target.trim();
  } else if (target && typeof target === 'object') {
    const t = target as any;
    receiptNum = t.receipt?.receiptNumber ?? t.receiptNumber;
    idOrReference =
      t.receipt?.id ||
      t.receiptId ||
      t.id ||
      t.paymentReference ||
      (receiptNum != null ? String(receiptNum) : '');
  }

  if (!idOrReference) {
    console.error('Cannot download receipt PDF: missing receipt or payment ID.');
    return;
  }

  const fallbackLabel = customFilenameOrNumber != null ? String(customFilenameOrNumber) : undefined;
  let rawName = (fallbackLabel || `Receipt-${receiptNum ?? idOrReference}`).replace(/\.html?$/i, '').trim();
  if (!rawName.toLowerCase().startsWith('receipt-') && !rawName.toLowerCase().startsWith('bill-')) {
    rawName = `Receipt-${rawName}`;
  }
  const safeFilename = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  showPdfDownloadToast('loading', safeFilename, 'Payment Receipt');
  const pdfBlob = await fetchAuthenticatedPdfBlob(`/receipt/${encodeURIComponent(idOrReference)}/receipt`);

  if (pdfBlob) {
    showPdfDownloadToast('success', safeFilename, 'Payment Receipt');
    triggerPdfBlobDownload(pdfBlob, safeFilename);
    return;
  }

  showPdfDownloadToast('error', safeFilename, 'Payment Receipt');
  console.error('Receipt PDF could not be generated as a binary PDF buffer.');
}
