import pdfmake from 'pdfmake';
import { DateTime } from 'luxon';
import { acquirePdfRenderSlot } from './InvoicePdfService.js';
import { numberToIndianWords } from '../utils/numberToWords.js';
import { buildContractTerms } from './contractTerms.js';
import { getStallAreaSqMt } from '../utils/stallArea.js';

export interface ExhibitionContractConfig {
  logos?: {
    leftUrl?: string;
    rightUrl?: string;
    position?: 'right' | 'left';
    leftFit?: 'contain' | 'cover';
    rightFit?: 'contain' | 'cover';
    showBorder?: boolean;
  };
  accentColor?: string;
  website?: string;
  hallText?: string;
  bankDetails?: {
    companyName?: string;
    bankName?: string;
    branch?: string;
    accountNo?: string;
    ifsc?: string;
  };
  officeAddress?: string;
}

export interface ContractPaymentRow {
  totalAmount: string;
  mode: string;
  bankBranch: string;
  dated: string;
  isEmpty?: boolean;
}

export interface ContractStallRow {
  stallNumber: string;
  isBare: boolean;
  isShell: boolean;
  measurement: string;
  areaSqm: number;
  ratePerSqm: number;
  totalInr: number;
}

export interface ContractFormData {
  exhibition: {
    title: string;
    venueLine: string;
    cityStateLine: string;
    datesLine: string;
    timingLine: string;
    website: string;
    declarationLocation: string;
    startDate?: Date | string | null;
    bookingEndDate?: Date | string | null;
    logosPosition: 'right' | 'left';
    leftLogoUrl?: string | null;
    rightLogoUrl?: string | null;
    showLogoBorder: boolean;
    accentColor: string;
  };
  meta: {
    dateStr: string;
    spCode: string;
    regNo: string;
  };
  exhibitor: {
    companyName: string;
    contactPerson: string;
    mobile: string;
    address: string;
    city: string;
    state: string;
    pinCode: string;
    country: string;
    gstNo: string;
    email: string;
    product: string;
    website: string;
    remarks: string;
  };
  stalls: ContractStallRow[];
  pricing: {
    baseTotal: number;
    discountAmount: number;
    taxableAmount: number;
    gstAmount: number;
    grandTotal: number;
    amountInWords: string;
  };
  note: string;
  paymentRows: ContractPaymentRow[];
  bankDetails: {
    companyName: string;
    bankName: string;
    branch: string;
    accountNo: string;
    ifsc: string;
  };
  organizerName: string;
  exhibitorSignatoryName: string;
  officeFooterText: string;
}

const formatDMY = (d?: Date | string | null): string => {
  if (!d) return '';
  const dt = DateTime.fromJSDate(new Date(d)).setZone('Asia/Kolkata');
  if (!dt.isValid) return '';
  return dt.toFormat('dd/MM/yyyy');
};

const DEFAULT_CONTRACT_ACCENT_COLOR = '#eab308';

const normalizeContractAccentColor = (raw?: string | null): string => {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return DEFAULT_CONTRACT_ACCENT_COLOR;
};

const formatExhibitionHeaderDates = (
  startInput?: Date | string | null,
  endInput?: Date | string | null
): { datesLine: string; timingLine: string } => {
  if (!startInput) {
    return {
      datesLine: 'EXHIBITION DATES TBA',
      timingLine: '(Timing: 10:00am - 6:00pm)',
    };
  }
  const s = DateTime.fromJSDate(new Date(startInput)).setZone('Asia/Kolkata');
  const e = endInput ? DateTime.fromJSDate(new Date(endInput)).setZone('Asia/Kolkata') : s;

  if (!s.isValid) {
    return {
      datesLine: 'EXHIBITION DATES TBA',
      timingLine: '(Timing: 10:00am - 6:00pm)',
    };
  }

  const endDt = e.isValid && e >= s ? e : s;
  const startDay = s.startOf('day');
  const endDay = endDt.startOf('day');
  const totalDays = Math.max(1, Math.round(endDay.diff(startDay, 'days').days) + 1);

  let datesLine = '';
  let weekdaysStr = '';

  if (totalDays === 1) {
    datesLine = startDay.toFormat('dd LLLL yyyy').toUpperCase();
    weekdaysStr = startDay.toFormat('cccc');
  } else if (totalDays <= 4) {
    const shortDays: DateTime[] = [];
    for (let i = 0; i < totalDays; i++) {
      shortDays.push(startDay.plus({ days: i }));
    }

    if (startDay.month === endDay.month && startDay.year === endDay.year) {
      const dayNums = shortDays.map((d) => d.toFormat('dd'));
      const joinedDays = `${dayNums.slice(0, -1).join(', ')} & ${dayNums[dayNums.length - 1]}`;
      datesLine = `${joinedDays} ${startDay.toFormat('LLLL yyyy')}`.toUpperCase();
    } else if (startDay.year === endDay.year) {
      datesLine = `${startDay.toFormat('dd LLL')} - ${endDay.toFormat('dd LLL yyyy')}`.toUpperCase();
    } else {
      datesLine = `${startDay.toFormat('dd LLL yyyy')} - ${endDay.toFormat('dd LLL yyyy')}`.toUpperCase();
    }

    const weekdayNames = shortDays.map((d) => d.toFormat('cccc'));
    weekdaysStr = `${weekdayNames.slice(0, -1).join(', ')} & ${weekdayNames[weekdayNames.length - 1]}`;
  } else {
    if (startDay.month === endDay.month && startDay.year === endDay.year) {
      datesLine = `${startDay.toFormat('dd')} - ${endDay.toFormat('dd LLLL yyyy')}`.toUpperCase();
    } else if (startDay.year === endDay.year) {
      datesLine = `${startDay.toFormat('dd LLL')} - ${endDay.toFormat('dd LLL yyyy')}`.toUpperCase();
    } else {
      datesLine = `${startDay.toFormat('dd LLL yyyy')} - ${endDay.toFormat('dd LLL yyyy')}`.toUpperCase();
    }

    weekdaysStr =
      totalDays <= 6
        ? `${startDay.toFormat('cccc')} to ${endDay.toFormat('cccc')}`
        : 'Daily';
  }

  const fmtTime = (dt: DateTime) => {
    const mins = dt.minute;
    const base = mins === 0 ? dt.toFormat('h') : dt.toFormat('h:mm');
    return `${base}${dt.toFormat('a').toLowerCase()}`;
  };

  // Fallback sensible visiting hours if stored at midnight UTC/IST
  const startTimeStr =
    s.hour === 0 && s.minute === 0 ? '10am' : fmtTime(s);
  const endTimeStr =
    endDt.hour === 0 && endDt.minute === 0 ? '6pm' : fmtTime(endDt);

  const timingLine = `(${weekdaysStr} - Timing: ${startTimeStr} - ${endTimeStr})`;
  return { datesLine, timingLine };
};

const formatPaymentModeLabel = (
  paymentMode?: string | null,
  paymentMethod?: string | null,
  status?: string | null
): string => {
  const m = String(paymentMode || paymentMethod || '').toUpperCase();
  let label = 'ONLINE';
  if (m.includes('CHEQUE') || String(paymentMethod || '').toUpperCase().includes('CHEQUE')) label = 'CHEQUE';
  else if (m.includes('NEFT')) label = 'ONLINE NEFT';
  else if (m.includes('DD')) label = 'DD';
  else if (m.includes('CASH')) label = 'CASH';
  else if (m.includes('RAZORPAY') || m.includes('ONLINE')) label = 'ONLINE';
  if (status === 'PENDING' && label === 'CHEQUE') {
    return 'CHEQUE (PENDING)';
  }
  if (status === 'PENDING' && label === 'ONLINE NEFT') {
    return 'ONLINE NEFT (PENDING)';
  }
  return label;
};

const formatOnlineChannelLabel = (paymentMethod?: string | null): string => {
  const method = String(paymentMethod || '').toUpperCase();
  if (method.includes('UPI')) return 'UPI';
  if (method.includes('NETBANKING')) return 'NETBANKING';
  if (method.includes('CARD')) return 'CARD';
  if (method.includes('WALLET')) return 'WALLET';
  return 'RAZORPAY';
};

const buildStallRows = (rawStalls: any[], preferredSpaceType?: string | null): ContractStallRow[] => {
  const spaceOverride = String(preferredSpaceType || '').trim().toUpperCase();
  const hasExplicitSpace = spaceOverride === 'BARE' || spaceOverride === 'SHELL';

  return (rawStalls || []).map((item: any) => {
    const stall = item.stall || item;
    const price = Number(item.price ?? stall.price ?? 0);
    const areaSqm = Number(getStallAreaSqMt(stall).toFixed(2)) || 9;
    const w = stall.actualWidth || 3;
    const h = stall.actualHeight || 3;
    const nameStr = String(stall.name || '').toLowerCase();
    const isBare = hasExplicitSpace ? spaceOverride === 'BARE' : nameStr.includes('bare');
    const isShell = hasExplicitSpace ? spaceOverride === 'SHELL' : nameStr.includes('shell');
    const ratePerSqm = areaSqm > 0 ? Math.round(price / areaSqm) : price;
    return {
      stallNumber: stall.stallNumber || 'N/A',
      isBare,
      isShell,
      measurement: `${w}m x ${h}m`,
      areaSqm,
      ratePerSqm,
      totalInr: price,
    };
  });
};

const resolveLogoAsDataUri = async (rawUrl?: string | null): Promise<string | null> => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:image/png;base64,') || trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/jpg;base64,')) {
    return trimmed;
  }

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return null;
  }

  try {
    // Request PNG from Cloudinary if URL is Cloudinary so pdfmake never sees WebP/AVIF
    let fetchUrl = trimmed;
    if (fetchUrl.includes('res.cloudinary.com/') && fetchUrl.includes('/upload/') && !fetchUrl.includes('/f_png')) {
      fetchUrl = fetchUrl.replace('/upload/', '/upload/f_png,w_400,c_limit/');
    }

    const res = await fetch(fetchUrl, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('png') && !contentType.includes('jpeg') && !contentType.includes('jpg')) {
      return null;
    }
    const arrayBuf = await res.arrayBuffer();
    const mime = contentType.includes('png') ? 'image/png' : 'image/jpeg';
    return `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`;
  } catch {
    return null;
  }
};

export class ContractPdfService {
  static buildContractDataFromBooking(booking: any): ContractFormData {
    const exhibition = booking.exhibition || {};
    const company = booking.company || {};
    const cfg: ExhibitionContractConfig = (exhibition.contractConfig as ExhibitionContractConfig) || {};

    const venueUpper = (exhibition.venue || 'EXHIBITION CENTRE').toUpperCase();
    const hallSuffix = cfg.hallText?.trim() ? `, ${cfg.hallText.trim().toUpperCase()}` : '';
    const cityUpper = (exhibition.city || 'COIMBATORE').toUpperCase();
    const stateUpper = (exhibition.state || 'TAMILNADU').toUpperCase();
    const { datesLine, timingLine } = formatExhibitionHeaderDates(exhibition.startDate, exhibition.endDate);

    const startYear2 = exhibition.startDate
      ? String(new Date(exhibition.startDate).getFullYear()).slice(-2)
      : String(new Date().getFullYear()).slice(-2);
    const defaultRegPrefix = `${exhibition.edition || '01'}/${startYear2}/${exhibition.eventCode || 'EX'}/`;
    const regNo = company.regNo || `${defaultRegPrefix}${booking.bookingReference?.slice(-4) || ''}`;

    const spCode =
      booking.bookedByUser?.spcode ||
      company.spcode ||
      exhibition.spcode ||
      '';

    const stallRows = buildStallRows(booking.stalls || [], company.stallSpaceType);
    const baseTotal = Number(booking.totalAmount || stallRows.reduce((s, r) => s + r.totalInr, 0));
    const discountAmount = Number(booking.discountAmount || 0);
    const taxableAmount = Math.max(0, baseTotal - discountAmount);
    const gstAmount = Number(booking.taxAmount || Math.round(taxableAmount * 0.18));
    const grandTotal = Number(booking.grandTotal || taxableAmount + gstAmount);

    const allPayments = [...(booking.payments || [])].sort(
      (a: any, b: any) => new Date(a.createdAt || a.paidAt || 0).getTime() - new Date(b.createdAt || b.paidAt || 0).getTime()
    );

    const relevantPayments = allPayments.filter(
      (p: any) =>
        p.status === 'SUCCESS' ||
        (p.status === 'PENDING' && (p.paymentMode === 'CHEQUE' || p.paymentMode === 'ONLINE_NEFT'))
    );

    const paymentRows: ContractPaymentRow[] = relevantPayments.map((p: any) => {
      const modeLabel = formatPaymentModeLabel(p.paymentMode, p.paymentMethod, p.status);
      const bankBranch = modeLabel === 'ONLINE'
        ? formatOnlineChannelLabel(p.paymentMethod)
        : p.bankName
        ? (p.chequeNumber ? `${p.bankName} (Chq #${p.chequeNumber})` : p.bankName)
        : modeLabel.startsWith('CASH')
        ? 'OFFICE COUNTER'
        : '';
      return {
        totalAmount: `Rs. ${Number(p.amount || 0).toLocaleString('en-IN')}`,
        mode: modeLabel,
        bankBranch,
        dated: formatDMY(p.paidAt || p.neftDate || p.chequeDate || p.createdAt),
      };
    });

    const isFullyPaid =
      (booking.paymentStatus === 'PAID_FULL' || booking.paymentStatus === 'PAID') &&
      Number(booking.balanceAmount ?? 0) <= 0;

    if (!isFullyPaid) {
      paymentRows.push({
        totalAmount: '',
        mode: '',
        bankBranch: '',
        dated: '',
        isEmpty: true,
      });
    }

    const latestNote =
      relevantPayments.map((p: any) => p.referenceNote).filter(Boolean).pop() || '';

    return {
      exhibition: {
        title: exhibition.title || 'EXHIBITION EVENT',
        venueLine: `${venueUpper}${hallSuffix}`,
        cityStateLine: `${cityUpper}, ${stateUpper}, INDIA`,
        datesLine,
        timingLine,
        website: cfg.website?.trim() || 'www.buoyantevents.com',
        declarationLocation: `${venueUpper}, ${cityUpper}`,
        startDate: exhibition.startDate,
        bookingEndDate: exhibition.bookingEndDate,
        logosPosition: cfg.logos?.position === 'left' ? 'left' : 'right',
        leftLogoUrl: cfg.logos?.leftUrl || null,
        rightLogoUrl: cfg.logos?.rightUrl || null,
        showLogoBorder: cfg.logos?.showBorder !== false,
        accentColor: normalizeContractAccentColor(cfg.accentColor),
      },
      meta: {
        dateStr: formatDMY(booking.createdAt || new Date()),
        spCode: spCode || '',
        regNo,
      },
      exhibitor: {
        companyName: booking.billingName || company.name || '',
        contactPerson: booking.contactPerson || company.contactPerson || '',
        mobile: booking.contactPhone || company.mobile || '',
        address: booking.billingAddress || company.address || '',
        city: booking.billingCity || company.city || '',
        state: booking.billingState || company.state || '',
        pinCode: booking.billingPinCode || company.pinCode || '',
        country: booking.billingCountry || company.country || 'India',
        gstNo: booking.billingGst || company.gstNumber || '',
        email: booking.contactEmail || company.email || '',
        product: company.industry || '',
        website: company.website || '',
        remarks:
          company.remarks && company.remarks !== 'Not Provided'
            ? company.remarks
            : '',
      },
      stalls: stallRows,
      pricing: {
        baseTotal,
        discountAmount,
        taxableAmount,
        gstAmount,
        grandTotal,
        amountInWords: numberToIndianWords(grandTotal),
      },
      note: latestNote,
      paymentRows,
      bankDetails: {
        companyName: cfg.bankDetails?.companyName || 'BUOYANT MEDIA',
        bankName: cfg.bankDetails?.bankName || 'THE FEDERAL BANK LTD',
        branch: cfg.bankDetails?.branch || 'SAIBABA COLONY, COIMBATORE: 641011',
        accountNo: cfg.bankDetails?.accountNo || '18020200001046',
        ifsc: cfg.bankDetails?.ifsc || 'FDRL0001802',
      },
      organizerName: '',
      exhibitorSignatoryName: '',
      officeFooterText:
        cfg.officeAddress ||
        'No:57A, II Floor, Ramasamy Street, KK Pudur, NSR Road, Saibaba Colony, Coimbatore - 641011 Ph: 0422-4332337 / Mob: 95002 88222',
    };
  }

  static buildContractDataFromPreview(params: {
    exhibition: any;
    company: any;
    stalls: any[];
    paymentType: 'FULL' | 'PARTIAL';
    partialPercentage?: number;
    paymentMode: 'ONLINE_RAZORPAY' | 'CASH' | 'CHEQUE' | 'ONLINE_NEFT';
    chequeDetails?: { chequeNumber?: string; bankName?: string; chequeDate?: string };
    onlineNeftDetails?: { bankName?: string; neftDate?: string };
    discountAmount?: number;
    discountType?: 'AMOUNT' | 'PERCENT';
    referenceNote?: string;
    organizerSpCode?: string;
    organizerName?: string;
    stallSpaceType?: string | null;
  }): ContractFormData {
    const { exhibition, company, stalls, paymentType, partialPercentage = 50, paymentMode, chequeDetails, onlineNeftDetails } = params;
    const cfg: ExhibitionContractConfig = (exhibition?.contractConfig as ExhibitionContractConfig) || {};

    const stallRows = buildStallRows(stalls, params.stallSpaceType ?? company?.stallSpaceType);
    const fullBase = stallRows.reduce((sum, r) => sum + r.totalInr, 0);
    const isPartial = paymentType === 'PARTIAL';
    const pct = Math.max(10, Math.min(99, Number(partialPercentage) || 50));
    const billBase = isPartial ? Math.round(fullBase * (pct / 100)) : fullBase;

    const rawDiscount = Number(params.discountAmount || 0);
    const computedDiscount =
      params.discountType === 'PERCENT'
        ? Math.round(billBase * (Math.min(Math.max(rawDiscount, 0), 100) / 100))
        : Math.min(Math.max(rawDiscount, 0), billBase);

    const effectiveTotalBase = Math.max(0, fullBase - computedDiscount);
    const totalGst = Math.round(effectiveTotalBase * 0.18);
    const grandTotal = effectiveTotalBase + totalGst;

    // Payable today for Row 1 of Payment Details
    const discountedBillBase = Math.max(0, billBase - computedDiscount);
    const billGst = Math.round(discountedBillBase * 0.18);
    const payableToday = discountedBillBase + billGst;

    const modeLabel =
      paymentMode === 'CASH'
        ? 'CASH'
        : paymentMode === 'CHEQUE'
        ? 'CHEQUE'
        : paymentMode === 'ONLINE_NEFT'
        ? 'ONLINE NEFT'
        : 'ONLINE';
    const bankBranch =
      paymentMode === 'CHEQUE'
        ? chequeDetails?.bankName
          ? chequeDetails?.chequeNumber
            ? `${chequeDetails.bankName} (Chq #${chequeDetails.chequeNumber})`
            : chequeDetails.bankName
          : ''
        : paymentMode === 'ONLINE_NEFT'
        ? onlineNeftDetails?.bankName || ''
        : paymentMode === 'CASH'
        ? 'OFFICE COUNTER'
        : 'RAZORPAY';
    const dated =
      paymentMode === 'CHEQUE'
        ? chequeDetails?.chequeDate
          ? formatDMY(chequeDetails.chequeDate)
          : ''
        : paymentMode === 'ONLINE_NEFT'
        ? onlineNeftDetails?.neftDate
          ? formatDMY(onlineNeftDetails.neftDate)
          : ''
        : formatDMY(new Date());

    const paymentRows: ContractPaymentRow[] = [
      {
        totalAmount: `Rs. ${payableToday.toLocaleString('en-IN')}`,
        mode: modeLabel,
        bankBranch,
        dated,
      },
    ];

    if (isPartial) {
      paymentRows.push({
        totalAmount: '',
        mode: '',
        bankBranch: '',
        dated: '',
        isEmpty: true,
      });
    }

    const venueUpper = (exhibition?.venue || 'EXHIBITION CENTRE').toUpperCase();
    const hallSuffix = cfg.hallText?.trim() ? `, ${cfg.hallText.trim().toUpperCase()}` : '';
    const cityUpper = (exhibition?.city || 'COIMBATORE').toUpperCase();
    const stateUpper = (exhibition?.state || 'TAMILNADU').toUpperCase();
    const { datesLine, timingLine } = formatExhibitionHeaderDates(exhibition?.startDate, exhibition?.endDate);
    const startYear2 = exhibition?.startDate
      ? String(new Date(exhibition.startDate).getFullYear()).slice(-2)
      : String(new Date().getFullYear()).slice(-2);

    return {
      exhibition: {
        title: exhibition?.title || 'EXHIBITION EVENT',
        venueLine: `${venueUpper}${hallSuffix}`,
        cityStateLine: `${cityUpper}, ${stateUpper}, INDIA`,
        datesLine,
        timingLine,
        website: cfg.website?.trim() || 'www.buoyantevents.com',
        declarationLocation: `${venueUpper}, ${cityUpper}`,
        startDate: exhibition?.startDate,
        bookingEndDate: exhibition?.bookingEndDate,
        logosPosition: cfg.logos?.position === 'left' ? 'left' : 'right',
        leftLogoUrl: cfg.logos?.leftUrl || null,
        rightLogoUrl: cfg.logos?.rightUrl || null,
        showLogoBorder: cfg.logos?.showBorder !== false,
        accentColor: normalizeContractAccentColor(cfg.accentColor),
      },
      meta: {
        dateStr: formatDMY(new Date()),
        spCode: params.organizerSpCode || company?.spcode || exhibition?.spcode || '',
        regNo:
          company?.regNo ||
          `${exhibition?.edition || '01'}/${startYear2}/${exhibition?.eventCode || 'EX'}/`,
      },
      exhibitor: {
        companyName: company?.name || '',
        contactPerson: company?.contactPerson || '',
        mobile: company?.mobile || '',
        address: company?.address || '',
        city: company?.city || '',
        state: company?.state || '',
        pinCode: company?.pinCode || '',
        country: company?.country || 'India',
        gstNo: company?.gstNumber || '',
        email: company?.email || '',
        product: company?.industry || '',
        website: company?.website || '',
        remarks:
          company?.remarks && company.remarks !== 'Not Provided'
            ? company.remarks
            : '',
      },
      stalls: stallRows,
      pricing: {
        baseTotal: fullBase,
        discountAmount: computedDiscount,
        taxableAmount: effectiveTotalBase,
        gstAmount: totalGst,
        grandTotal,
        amountInWords: numberToIndianWords(grandTotal),
      },
      note: params.referenceNote?.trim() || '',
      paymentRows,
      bankDetails: {
        companyName: cfg.bankDetails?.companyName || 'BUOYANT MEDIA',
        bankName: cfg.bankDetails?.bankName || 'THE FEDERAL BANK LTD',
        branch: cfg.bankDetails?.branch || 'SAIBABA COLONY, COIMBATORE: 641011',
        accountNo: cfg.bankDetails?.accountNo || '18020200001046',
        ifsc: cfg.bankDetails?.ifsc || 'FDRL0001802',
      },
      organizerName: '',
      exhibitorSignatoryName: '',
      officeFooterText:
        cfg.officeAddress ||
        'No:57A, II Floor, Ramasamy Street, KK Pudur, NSR Road, Saibaba Colony, Coimbatore - 641011 Ph: 0422-4332337 / Mob: 95002 88222',
    };
  }

  static async generateContractPdf(data: ContractFormData): Promise<Buffer> {
    const [leftLogoDataUri, rightLogoDataUri] = await Promise.all([
      resolveLogoAsDataUri(data.exhibition.leftLogoUrl),
      resolveLogoAsDataUri(data.exhibition.rightLogoUrl),
    ]);

    const releaseSlot = await acquirePdfRenderSlot();
    try {
      const docDef = this.buildDocDefinition(data, leftLogoDataUri, rightLogoDataUri);
      const pdfDoc = pdfmake.createPdf(docDef);
      return await pdfDoc.getBuffer();
    } finally {
      releaseSlot();
    }
  }

  private static buildDocDefinition(
    data: ContractFormData,
    leftLogoDataUri: string | null,
    rightLogoDataUri: string | null
  ): any {
    const terms = buildContractTerms(data.exhibition.startDate, data.exhibition.bookingEndDate);

    const gridLayout = {
      hLineWidth: () => 0.65,
      vLineWidth: () => 0.65,
      hLineColor: () => '#1f2937',
      vLineColor: () => '#1f2937',
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    };

    const accentColor = normalizeContractAccentColor(data.exhibition.accentColor);
    const showLogoBorder = data.exhibition.showLogoBorder !== false;
    const logoBorderColor = accentColor === DEFAULT_CONTRACT_ACCENT_COLOR ? '#facc15' : accentColor;
    const borderWidth = showLogoBorder ? 1.2 : 0;

    const makeLogoBox = (dataUri: string | null) => ({
      table: {
        widths: ['*'],
        heights: [78],
        body: [
          [
            dataUri
              ? {
                  image: dataUri,
                  fit: [96, 72],
                  alignment: 'center',
                  margin: [2, 3, 2, 3],
                }
              : {
                  text: '',
                },
          ],
        ],
      },
      layout: {
        hLineWidth: () => borderWidth,
        vLineWidth: () => borderWidth,
        hLineColor: () => logoBorderColor,
        vLineColor: () => logoBorderColor,
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 0,
        paddingBottom: () => 0,
      },
    });

    const headerTextBlock = {
      stack: [
        { text: 'STALL REGISTRATION FORM', bold: true, fontSize: 14, color: '#000000', margin: [0, 0, 0, 2] },
        { text: data.exhibition.venueLine, fontSize: 8.5, color: '#111827' },
        { text: data.exhibition.cityStateLine, fontSize: 8.5, color: '#111827' },
        { text: data.exhibition.datesLine, fontSize: 8.5, color: '#111827' },
        { text: data.exhibition.timingLine, fontSize: 8.5, color: '#111827' },
        { text: data.exhibition.website, fontSize: 8.5, color: '#111827' },
      ],
    };

    const headerLogosBlock = {
      columns: [
        { width: '48%', ...makeLogoBox(leftLogoDataUri) },
        { width: '4%', text: '' },
        { width: '48%', ...makeLogoBox(rightLogoDataUri) },
      ],
    };

    const headerColumns =
      data.exhibition.logosPosition === 'left'
        ? [
            { width: '39%', ...headerLogosBlock },
            { width: '3%', text: '' },
            { width: '58%', ...headerTextBlock },
          ]
        : [
            { width: '58%', ...headerTextBlock },
            { width: '3%', text: '' },
            { width: '39%', ...headerLogosBlock },
          ];

    const tickSvg =
      '<svg width="9" height="9" viewBox="0 0 12 12"><path d="M2 6.5 L4.8 9.2 L10 2.8" stroke="#15803d" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    const buildSpaceOptionCell = (label: string, checked: boolean) =>
      checked
        ? {
            columns: [
              { text: label, fontSize: 6.8, bold: true, width: 'auto' },
              { svg: tickSvg, width: 8, margin: [2, 0.5, 0, 0] },
            ],
            fillColor: '#fef08a',
            margin: [1, 1, 1, 1],
          }
        : { text: label, alignment: 'center', fontSize: 7.5 };

    const stallDataRows =
      data.stalls.length > 0
        ? data.stalls.map((s) => [
            { text: s.stallNumber, bold: true, alignment: 'center', fontSize: 8 },
            buildSpaceOptionCell('BARE', s.isBare),
            buildSpaceOptionCell('SHELL', s.isShell),
            { text: s.measurement, alignment: 'center', fontSize: 8 },
            { text: 'SQM', alignment: 'center', fontSize: 7.5 },
            { text: String(s.areaSqm), alignment: 'center', fontSize: 8 },
            { text: s.ratePerSqm.toLocaleString('en-IN'), alignment: 'right', fontSize: 8 },
            { text: s.totalInr.toLocaleString('en-IN'), alignment: 'right', fontSize: 8, bold: true },
          ])
        : [
            [
              { text: '', alignment: 'center' },
              { text: 'BARE', alignment: 'center', fontSize: 7.5 },
              { text: 'SHELL', alignment: 'center', fontSize: 7.5 },
              { text: '', alignment: 'center' },
              { text: 'SQM', alignment: 'center', fontSize: 7.5 },
              { text: '', alignment: 'center' },
              { text: '', alignment: 'right' },
              { text: '', alignment: 'right' },
            ],
          ];

    const paymentLines = data.paymentRows.map((row) => ({
      columns: [
        {
          width: '23%',
          text: [
            { text: 'TOTAL AMOUNT ', fontSize: 7 },
            { text: row.isEmpty ? '_____________' : row.totalAmount, bold: !row.isEmpty, fontSize: 7.5, decoration: row.isEmpty ? undefined : 'underline' },
          ],
        },
        {
          width: '29%',
          text: [
            { text: 'CASH/ONLINE/CHEQUE/DD/NEFT ', fontSize: 6.5 },
            { text: row.isEmpty ? '__________' : row.mode, bold: !row.isEmpty, fontSize: 7.5, decoration: row.isEmpty ? undefined : 'underline' },
          ],
        },
        {
          width: '28%',
          text: [
            { text: 'BANK / BRANCH ', fontSize: 7 },
            { text: row.isEmpty ? '_____________' : (row.bankBranch || '_________'), bold: !row.isEmpty && Boolean(row.bankBranch), fontSize: 7, decoration: row.isEmpty || !row.bankBranch ? undefined : 'underline' },
          ],
        },
        {
          width: '20%',
          text: [
            { text: 'DATED ', fontSize: 7 },
            { text: row.isEmpty ? '___________' : (row.dated || '_________'), bold: !row.isEmpty && Boolean(row.dated), fontSize: 7.5, decoration: row.isEmpty || !row.dated ? undefined : 'underline' },
          ],
        },
      ],
      margin: [0, 3, 0, 5],
    }));

    return {
      pageSize: 'A4' as const,
      pageMargins: [24, 18, 24, 18] as [number, number, number, number],
      defaultStyle: {
        font: 'Helvetica',
        fontSize: 8,
        lineHeight: 1.15,
        color: '#111827',
      },
      content: [
        // =================== PAGE 1 ===================
        { columns: headerColumns, margin: [0, 0, 0, 5] },

        // Header Accent Horizontal Divider Line
        {
          canvas: [
            { type: 'line', x1: 0, y1: 0, x2: 547, y2: 0, lineWidth: 2.2, lineColor: accentColor },
          ],
          margin: [0, 2, 0, 6],
        },

        // Declaration
        {
          text: `We wish to participate in ${data.exhibition.title.toUpperCase()}, ${data.exhibition.declarationLocation} as an Exhibitor. We acknowledge explicitly that we have read and accepted in full the Rules and Regulation of the Exhibition printed overleaf and by submitting this application, we undertake to comply with the same.`,
          fontSize: 7.5,
          lineHeight: 1.25,
          margin: [0, 0, 0, 6],
        },

        // DATE / SP CODE / REG NO Metadata Row
        {
          columns: [
            {
              width: '32%',
              table: {
                widths: ['auto', 72],
                body: [
                  [
                    { text: 'DATE:', bold: true, fontSize: 8.5, border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: data.meta.dateStr, alignment: 'center', fontSize: 8, bold: true, margin: [2, 3, 2, 3] },
                  ],
                ],
              },
              layout: gridLayout,
            },
            {
              width: '34%',
              table: {
                widths: ['auto', 54],
                body: [
                  [
                    { text: 'SP CODE:', bold: true, fontSize: 8.5, border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: data.meta.spCode, alignment: 'center', fontSize: 8, bold: true, margin: [2, 3, 2, 3] },
                  ],
                ],
              },
              layout: gridLayout,
            },
            {
              width: '34%',
              alignment: 'right',
              table: {
                widths: ['*', 82],
                body: [
                  [
                    { text: 'REG NO:', bold: true, fontSize: 8.5, alignment: 'right', border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: data.meta.regNo, alignment: 'center', fontSize: 7.5, bold: true, margin: [2, 3, 2, 3] },
                  ],
                ],
              },
              layout: gridLayout,
            },
          ],
          margin: [0, 0, 0, 6],
        },

        // Exhibitor Details Table
        {
          table: {
            widths: [64, 98, 44, 52, 36, 48, 46, '*'],
            body: [
              [
                { text: 'Company Name:', bold: false, fontSize: 8 },
                { text: data.exhibitor.companyName, colSpan: 7, bold: true, fontSize: 8.5 },
                {}, {}, {}, {}, {}, {},
              ],
              [
                { text: 'Contact Person:', fontSize: 8 },
                { text: data.exhibitor.contactPerson, colSpan: 3, bold: true, fontSize: 8 },
                {}, {},
                { text: 'Mobile No.', colSpan: 2, fontSize: 8 },
                {},
                { text: data.exhibitor.mobile, colSpan: 2, bold: true, fontSize: 8 },
                {},
              ],
              [
                { text: 'Address/\nTel:', fontSize: 8, margin: [0, 4, 0, 4] },
                { text: data.exhibitor.address, colSpan: 7, fontSize: 8, margin: [0, 4, 0, 4] },
                {}, {}, {}, {}, {}, {},
              ],
              [
                { text: 'City:', fontSize: 8 },
                { text: data.exhibitor.city, fontSize: 8 },
                { text: 'State', fontSize: 8 },
                { text: data.exhibitor.state, fontSize: 8 },
                { text: 'Pin', fontSize: 8 },
                { text: data.exhibitor.pinCode, fontSize: 8 },
                { text: 'Country', fontSize: 8 },
                { text: data.exhibitor.country, fontSize: 8 },
              ],
              [
                { text: 'GST NO:', fontSize: 8 },
                { text: data.exhibitor.gstNo, colSpan: 7, bold: true, fontSize: 8 },
                {}, {}, {}, {}, {}, {},
              ],
              [
                { text: 'Email:', fontSize: 8 },
                { text: data.exhibitor.email, colSpan: 7, fontSize: 8 },
                {}, {}, {}, {}, {}, {},
              ],
              [
                { text: 'Product:', fontSize: 8 },
                { text: data.exhibitor.product, colSpan: 3, fontSize: 8 },
                {}, {},
                { text: 'Website:', fontSize: 8 },
                { text: data.exhibitor.website, colSpan: 3, fontSize: 8 },
                {}, {},
              ],
              [
                { text: 'Remarks:', fontSize: 8 },
                { text: data.exhibitor.remarks, colSpan: 7, fontSize: 8 },
                {}, {}, {}, {}, {}, {},
              ],
            ],
          },
          layout: gridLayout,
          margin: [0, 0, 0, 7],
        },

        // Stall & Pricing Grid Table
        {
          table: {
            widths: [70, 40, 44, 60, 34, 54, 72, '*'],
            body: [
              [
                { text: 'STALL NO.', bold: true, alignment: 'center', fontSize: 7.5 },
                { text: '', alignment: 'center' },
                { text: '', alignment: 'center' },
                { text: 'MEASUREMENT', colSpan: 2, bold: true, alignment: 'center', fontSize: 7.5 },
                {},
                { text: 'AREA', bold: true, alignment: 'center', fontSize: 7.5 },
                { text: 'Rate Per Sq.mtr', bold: true, alignment: 'center', fontSize: 7.5 },
                { text: 'TOTAL INR', bold: true, alignment: 'center', fontSize: 7.5 },
              ],
              ...stallDataRows,
              [
                { text: '', colSpan: 5, border: [false, true, true, false] },
                {}, {}, {}, {},
                { text: 'Total Booking Amount', colSpan: 2, alignment: 'right', fontSize: 8, border: [true, true, true, true] },
                {},
                { text: data.pricing.baseTotal.toLocaleString('en-IN'), alignment: 'right', fontSize: 8, bold: true },
              ],
              ...(data.pricing.discountAmount > 0
                ? [
                    [
                      { text: '', colSpan: 5, border: [false, false, true, false] },
                      {}, {}, {}, {},
                      { text: 'Discount Applied', colSpan: 2, alignment: 'right', fontSize: 8, color: '#047857', border: [true, true, true, true] },
                      {},
                      { text: `-${data.pricing.discountAmount.toLocaleString('en-IN')}`, alignment: 'right', fontSize: 8, bold: true, color: '#047857' },
                    ],
                    [
                      { text: '', colSpan: 5, border: [false, false, true, false] },
                      {}, {}, {}, {},
                      { text: 'After Discount Total Amount', colSpan: 2, alignment: 'right', fontSize: 8, border: [true, true, true, true] },
                      {},
                      { text: Math.max(0, data.pricing.baseTotal - data.pricing.discountAmount).toLocaleString('en-IN'), alignment: 'right', fontSize: 8, bold: true },
                    ],
                  ]
                : []),
              [
                { text: '', colSpan: 5, border: [false, false, true, false] },
                {}, {}, {}, {},
                {
                  text: data.pricing.discountAmount > 0 ? '18% GST Applied for After Discount Amount' : '18% (GST)',
                  colSpan: 2,
                  alignment: 'right',
                  fontSize: 8,
                  border: [true, true, true, true],
                },
                {},
                { text: data.pricing.gstAmount.toLocaleString('en-IN'), alignment: 'right', fontSize: 8, bold: true },
              ],
              [
                { text: '', colSpan: 5, border: [false, false, true, false] },
                {}, {}, {}, {},
                { text: 'GRAND TOTAL INR', colSpan: 2, alignment: 'right', bold: true, fontSize: 8, border: [true, true, true, true] },
                {},
                { text: data.pricing.grandTotal.toLocaleString('en-IN'), alignment: 'right', bold: true, fontSize: 8.5 },
              ],
            ],
          },
          layout: gridLayout,
          margin: [0, 0, 0, 7],
        },

        // NOTE Box
        {
          table: {
            widths: [52, '*'],
            body: [
              [
                { text: 'NOTE:', bold: true, fontSize: 8, margin: [2, 4, 2, 4] },
                { text: data.note, fontSize: 8, margin: [2, 4, 2, 4] },
              ],
            ],
          },
          layout: gridLayout,
          margin: [0, 0, 0, 7],
        },

        // AMOUNT IN WORDS
        {
          text: [
            { text: 'AMOUNT IN WORDS: ', fontSize: 7.5 },
            { text: data.pricing.amountInWords, bold: true, fontSize: 8, decoration: 'underline' },
          ],
          margin: [0, 0, 0, 7],
        },

        // PAYMENT DETAILS
        {
          text: 'PAYMENT DETAILS',
          alignment: 'center',
          bold: true,
          decoration: 'underline',
          fontSize: 8.5,
          margin: [0, 0, 0, 5],
        },
        ...paymentLines,

        // ONLINE BANK DETAILS
        {
          stack: [
            { text: 'ONLINE BANK DETAILS:', bold: true, fontSize: 9, margin: [0, 6, 0, 2] },
            { text: `COMPANY NAME: ${data.bankDetails.companyName}`, fontSize: 8 },
            { text: `BANK: ${data.bankDetails.bankName}`, fontSize: 8 },
            { text: `BRANCH: ${data.bankDetails.branch}`, fontSize: 8 },
            { text: `NO: ${data.bankDetails.accountNo}`, fontSize: 8 },
            { text: `IFSC: ${data.bankDetails.ifsc}`, fontSize: 8 },
          ],
          margin: [0, 0, 0, 12],
        },

        // SIGNATURES
        {
          columns: [
            {
              width: '50%',
              stack: [
                { text: 'For and on Behalf Of', fontSize: 6.5 },
                { text: data.bankDetails.companyName, bold: true, fontSize: 8 },
                { text: 'Signature Of Organizer', fontSize: 8, margin: [0, 0, 0, 18] },
                {
                  text: [
                    { text: 'Name: ', fontSize: 8 },
                    { text: '___________________________', fontSize: 8 },
                  ],
                },
              ],
            },
            {
              width: '50%',
              alignment: 'right',
              stack: [
                { text: ' ', fontSize: 6.5 },
                { text: ' ', fontSize: 8 },
                { text: 'Authorized Signatory of Exhibitor with Stamp', fontSize: 8, margin: [0, 0, 0, 18] },
                {
                  text: [
                    { text: 'Name ', fontSize: 8 },
                    { text: '___________________________', fontSize: 8 },
                  ],
                },
              ],
            },
          ],
          margin: [0, 0, 0, 10],
        },

        // FOOTER ADDRESS
        {
          text: data.officeFooterText,
          alignment: 'center',
          fontSize: 7.5,
          bold: true,
          margin: [0, 0, 0, 5],
        },

        // Horizontal Divider above Office Verification Boxes
        {
          canvas: [
            { type: 'line', x1: 0, y1: 0, x2: 547, y2: 0, lineWidth: 0.75, lineColor: '#64748b' },
          ],
          margin: [0, 0, 0, 6],
        },

        // CHECKED / ENTERED / VERIFIED BOXES
        {
          columns: [
            {
              width: '30%',
              table: {
                widths: ['auto', 44],
                body: [
                  [
                    { text: 'CHECKED', fontSize: 7.5, border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: ' ', margin: [0, 2, 0, 2] },
                  ],
                ],
              },
              layout: gridLayout,
            },
            {
              width: '30%',
              table: {
                widths: ['auto', 44],
                body: [
                  [
                    { text: 'ENTERED', fontSize: 7.5, border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: ' ', margin: [0, 2, 0, 2] },
                  ],
                ],
              },
              layout: gridLayout,
            },
            {
              width: '30%',
              table: {
                widths: ['auto', 44],
                body: [
                  [
                    { text: 'VERIFIED', fontSize: 7.5, border: [false, false, false, false], margin: [0, 3, 4, 0] },
                    { text: ' ', margin: [0, 2, 0, 2] },
                  ],
                ],
              },
              layout: gridLayout,
            },
          ],
        },
        {
          text: '***This is a system-generated contract form. No signature is required.***',
          fontSize: 9,
          bold: true,
          color: '#334155',
          alignment: 'center',
          margin: [0, 8, 0, 0],
        },

        // =================== PAGE 2 (OVERLEAF TERMS) ===================
        {
          text: [
            { text: terms.introLead, bold: true },
            { text: terms.introBody },
          ],
          fontSize: 8.5,
          lineHeight: 1.25,
          pageBreak: 'before',
          margin: [0, 6, 0, 8],
        },
        {
          ul: terms.generalBullets,
          fontSize: 8,
          lineHeight: 1.25,
          margin: [8, 0, 0, 10],
        },
        ...terms.sections.flatMap((sec) => [
          {
            text: sec.heading,
            bold: true,
            fontSize: 8.5,
            margin: [0, 6, 0, 4],
          },
          {
            ul: sec.bullets,
            fontSize: 8,
            lineHeight: 1.25,
            margin: [8, 0, 0, 6],
          },
        ]),
      ],
    };
  }
}
