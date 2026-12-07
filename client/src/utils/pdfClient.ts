import { toast } from 'sonner';
import { apiClient } from '../services/api/apiClient';

const PDF_DOWNLOAD_TOAST_ID = 'global-invoice-download-toast';

/**
 * Show a floating PDF download status toast with document-specific wording.
 */
export function showPdfDownloadToast(
  status: 'loading' | 'success' | 'error',
  filename: string,
  docLabel: 'Tax Invoice' | 'Payment Receipt' = 'Tax Invoice'
) {
  const isReceipt = docLabel === 'Payment Receipt';
  const subtitle = isReceipt
    ? 'Compiling payment verification & receipt formatting...'
    : 'Compiling GST breakdown, HSN items & formatting...';

  if (status === 'loading') {
    toast.loading(`Preparing ${docLabel}`, {
      id: PDF_DOWNLOAD_TOAST_ID,
      description: subtitle,
    });
    return;
  }

  if (status === 'success') {
    toast.success(`${docLabel} Ready!`, {
      id: PDF_DOWNLOAD_TOAST_ID,
      description: filename,
      duration: 2800,
    });
    return;
  }

  toast.warning(isReceipt ? 'Receipt Download Failed' : 'Opening Invoice Viewer', {
    id: PDF_DOWNLOAD_TOAST_ID,
    description: isReceipt ? 'Please try again in a moment.' : 'Opening printable web invoice...',
    duration: 3200,
  });
}

/**
 * Fetch an authenticated PDF binary buffer and validate its `%PDF` header.
 */
export async function fetchAuthenticatedPdfBlob(endpointPath: string): Promise<Blob | null> {
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;

  try {
    const authRes: any = await apiClient.get(cleanPath, {
      responseType: 'arraybuffer',
      timeout: 30000,
    });

    let rawBuffer: ArrayBuffer | null = null;
    if (authRes instanceof ArrayBuffer) {
      rawBuffer = authRes;
    } else if (authRes instanceof Blob) {
      rawBuffer = await authRes.arrayBuffer();
    } else if (authRes?.data instanceof ArrayBuffer) {
      rawBuffer = authRes.data;
    } else if (authRes?.data instanceof Blob) {
      rawBuffer = await authRes.data.arrayBuffer();
    } else if (authRes && typeof authRes.byteLength === 'number') {
      rawBuffer = authRes;
    }

    if (rawBuffer && rawBuffer.byteLength > 0) {
      const uint8 = new Uint8Array(rawBuffer.slice(0, 4));
      const header = String.fromCharCode(...uint8);
      if (header.startsWith('%PDF')) {
        return new Blob([rawBuffer], { type: 'application/pdf' });
      }
    }
  } catch (authErr: any) {
    console.warn('apiClient PDF request attempt failed, trying direct fetch fallback...', authErr);
  }

  try {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('accessToken') : null;
    let baseUrl = (import.meta as any).env?.VITE_API_BASE_URL || '';
    if (!baseUrl && typeof window !== 'undefined') {
      baseUrl =
        window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
          ? 'http://localhost:5000/api/v1'
          : '/api/v1';
    }
    baseUrl = baseUrl.trim().replace(/^["']+|["']+$/g, '').replace(/\/$/, '');
    const fetchUrl = `${baseUrl}${cleanPath}`;

    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(fetchUrl, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    if (res.ok) {
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf && arrayBuf.byteLength > 0) {
        const uint8 = new Uint8Array(arrayBuf.slice(0, 4));
        const header = String.fromCharCode(...uint8);
        if (header.startsWith('%PDF')) {
          return new Blob([arrayBuf], { type: 'application/pdf' });
        }
      }
    }
  } catch (fetchErr) {
    console.warn('Direct fetch PDF request fallback also failed:', fetchErr);
  }

  return null;
}

/**
 * Trigger a browser download for an in-memory PDF Blob and clean up the object URL.
 */
export function triggerPdfBlobDownload(pdfBlob: Blob, safeFilename: string) {
  const url = window.URL.createObjectURL(pdfBlob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = safeFilename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    window.URL.revokeObjectURL(url);
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
  }, 2000);
}
