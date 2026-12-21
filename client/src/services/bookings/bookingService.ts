import { apiClient } from '../api/apiClient';
import { Booking,PaymentExecutionMethod,ChequeDetails,OnlineNeftDetails} from '../../types';

export interface AdminBookingPayload {
  exhibitionId: string;
  stallIds: string[];
  companyId?: string;
  confirmDirectly?: boolean;
  paymentMethod?: string;
  paymentMode?: PaymentExecutionMethod;
  notes?: string;
}
export interface CreateBookingPayload {
  exhibitionId?: string;
  stallIds: string[];
  companyId: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  billingName?: string;
  billingGst?: string | null;
  billingPan?: string | null;
  billingAddress?: string;
  billingCity?: string;
  billingState?: string;
  billingPinCode?: string;
  billingCountry?: string;
  discountAmount?: number;
  discountType?: 'PERCENT' | 'AMOUNT';
  paymentType: 'Partial' | 'FullPayment';
  percentage?: number;
  customAdvanceAmount?: number;
  confirmDirectly?: boolean;
  paymentMethod?: string;
  paymentMode?: PaymentExecutionMethod;
  chequeDetails?: ChequeDetails;
  onlineNeftDetails?: OnlineNeftDetails;
  notes?: string;
  paymentReminderDate?: string | null;
  referenceNote?: string; 
}

export interface CreateBookingResponse {
  amount: number;
  bookingId: string;
  bookingReference: string;
  currency: string;
  paymentId: string;
  razorpayKeyId: string;
  razorpayOrderId: string;
}

export interface CreateBookingApiResponse {
  success: boolean;
  message: string;
  data: CreateBookingResponse;
}

export interface ContractPreviewPdfPayload {
  exhibitionId: string;
  companyId: string;
  stallIds: string[];
  paymentType: 'FULL' | 'PARTIAL';
  partialPercentage?: number;
  paymentMode: 'ONLINE_RAZORPAY' | 'CASH' | 'CHEQUE'| 'ONLINE_NEFT' ;
  chequeDetails?: ChequeDetails;
  discountAmount?: number;
  discountType?: 'AMOUNT' | 'PERCENT';
  referenceNote?: string;
  stallSpaceType?: 'BARE' | 'SHELL' | null;
}

const extractPdfBlob = (response: any): Blob =>
  response instanceof Blob
    ? response
    : response?.data instanceof Blob
    ? response.data
    : new Blob([response?.data], { type: 'application/pdf' });

const triggerPdfDownload = (blob: Blob, filename: string) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

const printPdfBlob = (blob: Blob) => {
  const url = window.URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');

  const removeIframe = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  const cleanupAll = () => {
    removeIframe();
    window.URL.revokeObjectURL(url);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.addEventListener('afterprint', cleanupAll, { once: true });
        win.focus();
        win.print();
        setTimeout(cleanupAll, 60000);
        return;
      }
    } catch {
      // Fallback to opening in new tab if iframe print is restricted
    }
    removeIframe();
    const printWin = window.open(url, '_blank');
    printWin?.addEventListener('load', () => {
      printWin.print();
    });
    setTimeout(() => window.URL.revokeObjectURL(url), 60000);
  };

  iframe.src = url;
  document.body.appendChild(iframe);
};

export const bookingService = {
  createBooking: async (
    payload: CreateBookingPayload | AdminBookingPayload,
    options?: { token?: string | null }
  ): Promise<any> => {
    const config: any = {};
    if (options?.token) {
      config.headers = { Authorization: `Bearer ${options.token}` };
    } else if (options?.token === null) {
      config.headers = { Authorization: '' };
    }
    const response = await apiClient.post<any>(
      '/bookings',
      payload,
      config
    );
    return response.data?.data || response.data || response;
  },

  getMyBookings: async (): Promise<Booking[]> => {
    const res: any = await apiClient.get('/bookings/my-bookings');
    const rawData = res?.data ?? res;
    if (Array.isArray(rawData)) return rawData;
    if (Array.isArray(rawData?.bookings)) return rawData.bookings;
    return rawData || [];
  },

  getBookingById: async (id: string): Promise<Booking> => {
    const res: any = await apiClient.get(`/bookings/${id}`);
    return res.data;
  },

  getPublicBookingSummary: async (idOrRef: string): Promise<any> => {
    const res: any = await apiClient.get(`/bookings/public/summary/${idOrRef}`);
    return res.data;
  },

  getAllBookings: async (params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    paymentStatus?: string;
    hasBalanceOnly?: boolean | string;
    registeredByRole?: string;
    exhibitionId?: string;
    userId?: string;
    bookedByUserId?: string;
    bookingSource?: string;
    paymentMethod?: string;
  }) => {
    const res: any = await apiClient.get('/bookings', { params });
    return res;
  },

  cancelBooking: async (
    bookingId: string,
    options?: { token?: string; reason?: string }
  ): Promise<any> => {
    const config: any = {};
    if (options?.token) {
      config.headers = { Authorization: `Bearer ${options.token}` };
    }
    const res: any = await apiClient.post(
      `/bookings/${bookingId}/cancel`,
      { reason: options?.reason },
      config
    );
    return res.data?.data || res.data || res;
  },

  deleteBooking: async (bookingId: string): Promise<any> => {
    const res: any = await apiClient.delete(`/bookings/${bookingId}`);
    return res.data?.data || res.data || res;
  },

  previewContractFormPdf: async (
    payload: ContractPreviewPdfPayload,
    filename = 'Contract-Form-Preview.pdf'
  ): Promise<void> => {
    const response: any = await apiClient.post('/bookings/contract-form/preview-pdf', payload, {
      responseType: 'blob',
    });
    triggerPdfDownload(extractPdfBlob(response), filename);
  },

  printPreviewContractFormPdf: async (payload: ContractPreviewPdfPayload): Promise<void> => {
    const response: any = await apiClient.post('/bookings/contract-form/preview-pdf', payload, {
      responseType: 'blob',
    });
    printPdfBlob(extractPdfBlob(response));
  },

  downloadBookingContractPdf: async (bookingId: string, bookingReference?: string): Promise<void> => {
    const response: any = await apiClient.get(`/bookings/${bookingId}/contract-form/pdf`, {
      responseType: 'blob',
    });
    triggerPdfDownload(extractPdfBlob(response), `Contract-${bookingReference || bookingId}.pdf`);
  },

  printBookingContractPdf: async (bookingId: string): Promise<void> => {
    const response: any = await apiClient.get(`/bookings/${bookingId}/contract-form/pdf`, {
      responseType: 'blob',
    });
    printPdfBlob(extractPdfBlob(response));
  },

  sendBookingContractToClient: async (
    bookingId: string,
    payload?: { email?: string; customMessage?: string }
  ): Promise<{ sentTo: string; bookingReference: string; message?: string }> => {
    const res: any = await apiClient.post(`/bookings/${bookingId}/contract-form/send`, payload || {});
    return res?.data || res;
  },
};


