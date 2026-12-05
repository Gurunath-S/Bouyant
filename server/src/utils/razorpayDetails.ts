const RAZORPAY_BANK_NAME_MAP: Record<string, string> = {
  HDFC: 'HDFC BANK',
  ICIC: 'ICICI BANK',
  SBIN: 'STATE BANK OF INDIA',
  FDRL: 'FEDERAL BANK',
  UTIB: 'AXIS BANK',
  KKBK: 'KOTAK MAHINDRA BANK',
  YESB: 'YES BANK',
  IDFB: 'IDFC FIRST BANK',
  INDB: 'INDUSIND BANK',
  CNRB: 'CANARA BANK',
  BARB: 'BANK OF BARODA',
  BARB_R: 'BANK OF BARODA',
  BARB_C: 'BANK OF BARODA',
  PUNB: 'PUNJAB NATIONAL BANK',
  PUNB_R: 'PUNJAB NATIONAL BANK',
  PUNB_C: 'PUNJAB NATIONAL BANK',
  IOBA: 'INDIAN OVERSEAS BANK',
  IDIB: 'INDIAN BANK',
  UBIN: 'UNION BANK OF INDIA',
  BKID: 'BANK OF INDIA',
  MAHB: 'BANK OF MAHARASHTRA',
  CBIN: 'CENTRAL BANK OF INDIA',
  PSIB: 'PUNJAB & SIND BANK',
  UCBA: 'UCO BANK',
  CITI: 'CITIBANK',
  HSBC: 'HSBC BANK',
  SCBL: 'STANDARD CHARTERED',
  DEUT: 'DEUTSCHE BANK',
  DBSS: 'DBS BANK',
  KARB: 'KARNATAKA BANK',
  KVBL: 'KARUR VYSYA BANK',
  TMBL: 'TAMILNAD MERCANTILE BANK',
  SIBL: 'SOUTH INDIAN BANK',
  CSBK: 'CSB BANK',
  DCBL: 'DCB BANK',
  RBLB: 'RBL BANK',
  AUBL: 'AU SMALL FINANCE BANK',
  ESFB: 'EQUITAS SMALL FINANCE BANK',
  UJVN: 'UJJIVAN SMALL FINANCE BANK',
  JAKA: 'JAMMU & KASHMIR BANK',
  CIUB: 'CITY UNION BANK',
  PYTM: 'PAYTM PAYMENTS BANK',
  AIRP: 'AIRTEL PAYMENTS BANK',
};

/**
 * Resolve a Razorpay bank code (e.g. "FDRL", "HDFC") to a human-readable bank name.
 */
export function resolveRazorpayBankName(code?: string | null): string {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) return '';
  return RAZORPAY_BANK_NAME_MAP[normalized] || normalized;
}

/**
 * Extract normalized payment method ("UPI", "CARD", "NETBANKING", etc.) and concise
 * bank / card / UPI details from a Razorpay payment entity for persistence & contract display.
 */
export function extractRazorpayPaymentDetails(rzpPayment: any): {
  paymentMethod: string;
  bankName: string | null;
} {
  const method = String(rzpPayment?.method || '').trim().toLowerCase();
  const acquirer = rzpPayment?.acquirer_data || {};

  if (method === 'netbanking') {
    const bankDisplay = resolveRazorpayBankName(rzpPayment?.bank);
    const bankTxn = acquirer?.bank_transaction_id
      ? String(acquirer.bank_transaction_id).trim()
      : '';
    const details = bankDisplay
      ? bankTxn
        ? `${bankDisplay} (Ref: ${bankTxn})`
        : bankDisplay
      : bankTxn || 'NETBANKING';
    return { paymentMethod: 'NETBANKING', bankName: details };
  }

  if (method === 'card') {
    const card = rzpPayment?.card || {};
    const issuerName = resolveRazorpayBankName(card.issuer);
    const network = card.network ? String(card.network).trim().toUpperCase() : '';
    const cardType = card.type ? String(card.type).trim().toUpperCase() : '';
    const last4 = card.last4 ? String(card.last4).trim() : '';

    const parts = [
      issuerName,
      network,
      !network && cardType ? cardType : '',
      last4 ? `•••• ${last4}` : '',
    ].filter(Boolean);

    const details =
      parts.length > 0
        ? parts.join(' ')
        : resolveRazorpayBankName(rzpPayment?.bank) || 'CARD';
    return { paymentMethod: 'CARD', bankName: details };
  }

  if (method === 'upi') {
    const vpa = rzpPayment?.vpa ? String(rzpPayment.vpa).trim() : '';
    const rrn = String(acquirer?.rrn || acquirer?.upi_transaction_id || '').trim();
    const details = vpa
      ? rrn
        ? `${vpa} (RRN: ${rrn})`
        : vpa
      : rrn
      ? `RRN: ${rrn}`
      : 'UPI';
    return { paymentMethod: 'UPI', bankName: details };
  }

  if (method === 'wallet') {
    const walletName = rzpPayment?.wallet
      ? String(rzpPayment.wallet).trim().toUpperCase()
      : 'WALLET';
    return { paymentMethod: 'WALLET', bankName: walletName };
  }

  if (method) {
    const normalizedMethod = method.toUpperCase();
    const bankDisplay = resolveRazorpayBankName(rzpPayment?.bank);
    return {
      paymentMethod: normalizedMethod,
      bankName: bankDisplay || normalizedMethod,
    };
  }

  return { paymentMethod: 'RAZORPAY', bankName: null };
}
