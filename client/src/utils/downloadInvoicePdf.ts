import {
  fetchAuthenticatedPdfBlob,
  showPdfDownloadToast,
  triggerPdfBlobDownload,
} from './pdfClient';

export { fetchAuthenticatedPdfBlob };

/**
 * Downloads the official Tax Invoice PDF for a given booking, payment, or invoice reference.
 * Guarantees that the resulting file is saved strictly as a .pdf file, never as an HTML or JSON document.
 */
export async function downloadInvoicePdf(
  target: string | { id?: string; bookingReference?: string; invoice?: { id?: string }; invoices?: Array<{ id?: string }> },
  customFilename?: string
): Promise<void> {
  let idOrReference = '';
  if (typeof target === 'string') {
    idOrReference = target.trim();
  } else if (target && typeof target === 'object') {
    const t = target as any;
    idOrReference =
      t.invoice?.id ||
      (t.paymentReference && t.id ? t.id : '') ||
      t.invoices?.[0]?.id ||
      t.invoiceId ||
      t.invoiceNumber ||
      t.paymentReference ||
      t.bookingReference ||
      t.id ||
      '';
  }

  if (!idOrReference) {
    console.error('Cannot download invoice PDF: missing ID or reference.');
    return;
  }

  let rawName = (customFilename || `Invoice-${idOrReference}`).replace(/\.html?$/i, '').trim();
  if (!rawName.toLowerCase().startsWith('invoice-')) {
    rawName = `Invoice-${rawName}`;
  }
  const safeFilename = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  showPdfDownloadToast('loading', safeFilename, 'Tax Invoice');

  const pdfBlob = await fetchAuthenticatedPdfBlob(`/invoices/${encodeURIComponent(idOrReference)}/pdf`);

  if (pdfBlob) {
    showPdfDownloadToast('success', safeFilename, 'Tax Invoice');
    triggerPdfBlobDownload(pdfBlob, safeFilename);
    return;
  }

  showPdfDownloadToast('error', safeFilename, 'Tax Invoice');
  console.error('Invoice PDF could not be generated as a binary PDF buffer.');
  window.open(`/invoices/${encodeURIComponent(idOrReference)}`, '_blank');
}
