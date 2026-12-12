import { Booking, Company, Exhibition, ExhibitionContractConfig, Stall } from '../../../types';
import { getStallAreaSqMt } from '../../../utils/stallArea';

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

export interface ContractFormViewData {
  exhibition: {
    title: string;
    venueLine: string;
    cityStateLine: string;
    datesLine: string;
    timingLine: string;
    website: string;
    declarationLocation: string;
    startDate?: string;
    bookingEndDate?: string | null;
    logosPosition: 'right' | 'left';
    leftLogoUrl?: string | null;
    rightLogoUrl?: string | null;
    leftFit: 'contain' | 'cover';
    rightFit: 'contain' | 'cover';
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

export function numberToIndianWords(amount: number): string {
  if (isNaN(amount) || amount <= 0) return 'INR Rupees Zero Only';
  const singleDigits = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    let str = '';
    if (n > 19) {
      str += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    }
    if (n > 0) {
      str += singleDigits[n] + ' ';
    }
    return str;
  };

  const convert = (n: number): string => {
    let str = '';
    if (Math.floor(n / 10000000) > 0) {
      str += convert(Math.floor(n / 10000000)) + 'Crore ';
      n %= 10000000;
    }
    if (Math.floor(n / 100000) > 0) {
      str += convert(Math.floor(n / 100000)) + 'Lakh ';
      n %= 100000;
    }
    if (Math.floor(n / 1000) > 0) {
      str += convert(Math.floor(n / 1000)) + 'Thousand ';
      n %= 1000;
    }
    if (Math.floor(n / 100) > 0) {
      str += convert(Math.floor(n / 100)) + 'Hundred ';
      n %= 100;
    }
    if (n > 0) {
      str += inWords(n);
    }
    return str;
  };

  return `INR Rupees ${convert(Math.floor(amount)).trim()} Only`;
}

const formatDMY = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const formatOrdinalDateLong = (dateInput?: string | Date | null): string => {
  if (!dateInput) return 'the scheduled cut-off date';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return 'the scheduled cut-off date';
  const day = d.getDate();
  const suffix =
    day >= 11 && day <= 13
      ? 'th'
      : ['th', 'st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th', 'th'][day % 10];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${String(day).padStart(2, '0')}${suffix} ${months[d.getMonth()]}, ${d.getFullYear()}`;
};

export const DEFAULT_CONTRACT_ACCENT_COLOR = '#eab308';

export const normalizeContractAccentColor = (raw?: string | null): string => {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    return raw.trim().toLowerCase();
  }
  return DEFAULT_CONTRACT_ACCENT_COLOR;
};

export const formatContractHeaderDates = (
  startInput?: string | null,
  endInput?: string | null,
  explicitStartTime?: string | null,
  explicitEndTime?: string | null
): { datesLine: string; timingLine: string } => {
  if (!startInput) {
    return {
      datesLine: 'EXHIBITION DATES TBA',
      timingLine: '(Timing: 10:00am – 6:00pm)',
    };
  }
  const s = new Date(startInput);
  const e = endInput ? new Date(endInput) : s;
  if (isNaN(s.getTime())) {
    return {
      datesLine: 'EXHIBITION DATES TBA',
      timingLine: '(Timing: 10:00am – 6:00pm)',
    };
  }
  const endDt = !isNaN(e.getTime()) && e >= s ? e : s;
  const startDay = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  const endDay = new Date(endDt.getFullYear(), endDt.getMonth(), endDt.getDate());
  const totalDays = Math.max(
    1,
    Math.round((endDay.getTime() - startDay.getTime()) / 86400000) + 1
  );

  const monthsUpper = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
  ];
  const monthsShort = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const padDay = (d: Date) => String(d.getDate()).padStart(2, '0');

  let datesLine = '';
  let weekdaysStr = '';

  if (totalDays === 1) {
    datesLine = `${padDay(startDay)} ${monthsUpper[startDay.getMonth()]} ${startDay.getFullYear()}`;
    weekdaysStr = weekdays[startDay.getDay()];
  } else if (totalDays <= 4) {
    const shortDays: Date[] = [];
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(startDay);
      d.setDate(startDay.getDate() + i);
      shortDays.push(d);
    }

    if (
      startDay.getMonth() === endDay.getMonth() &&
      startDay.getFullYear() === endDay.getFullYear()
    ) {
      const nums = shortDays.map((d) => padDay(d));
      const joined = `${nums.slice(0, -1).join(', ')} & ${nums[nums.length - 1]}`;
      datesLine = `${joined} ${monthsUpper[startDay.getMonth()]} ${startDay.getFullYear()}`;
    } else if (startDay.getFullYear() === endDay.getFullYear()) {
      datesLine = `${padDay(startDay)} ${monthsShort[startDay.getMonth()]} – ${padDay(endDay)} ${monthsShort[endDay.getMonth()]} ${endDay.getFullYear()}`;
    } else {
      datesLine = `${padDay(startDay)} ${monthsShort[startDay.getMonth()]} ${startDay.getFullYear()} – ${padDay(endDay)} ${monthsShort[endDay.getMonth()]} ${endDay.getFullYear()}`;
    }

    const dayNames = shortDays.map((d) => weekdays[d.getDay()]);
    weekdaysStr = `${dayNames.slice(0, -1).join(', ')} & ${dayNames[dayNames.length - 1]}`;
  } else {
    if (
      startDay.getMonth() === endDay.getMonth() &&
      startDay.getFullYear() === endDay.getFullYear()
    ) {
      datesLine = `${padDay(startDay)} – ${padDay(endDay)} ${monthsUpper[startDay.getMonth()]} ${startDay.getFullYear()}`;
    } else if (startDay.getFullYear() === endDay.getFullYear()) {
      datesLine = `${padDay(startDay)} ${monthsShort[startDay.getMonth()]} – ${padDay(endDay)} ${monthsShort[endDay.getMonth()]} ${endDay.getFullYear()}`;
    } else {
      datesLine = `${padDay(startDay)} ${monthsShort[startDay.getMonth()]} ${startDay.getFullYear()} – ${padDay(endDay)} ${monthsShort[endDay.getMonth()]} ${endDay.getFullYear()}`;
    }

    weekdaysStr =
      totalDays <= 6
        ? `${weekdays[startDay.getDay()]} to ${weekdays[endDay.getDay()]}`
        : 'Daily';
  }

  const formatTime12 = (time24?: string | null, dtFallback?: Date, defaultStr = '10:00am') => {
    if (time24 && /^\d{1,2}:\d{2}$/.test(time24)) {
      const [hStr, mStr] = time24.split(':');
      const h = parseInt(hStr, 10);
      const m = parseInt(mStr, 10);
      const ampm = h >= 12 ? 'pm' : 'am';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}${m > 0 ? `:${String(m).padStart(2, '0')}` : ''}${ampm}`;
    }
    if (dtFallback && (dtFallback.getHours() !== 0 || dtFallback.getMinutes() !== 0)) {
      const h = dtFallback.getHours();
      const m = dtFallback.getMinutes();
      const ampm = h >= 12 ? 'pm' : 'am';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}${m > 0 ? `:${String(m).padStart(2, '0')}` : ''}${ampm}`;
    }
    return defaultStr;
  };

  const startTimeStr = formatTime12(explicitStartTime, s, '10am');
  const endTimeStr = formatTime12(explicitEndTime, endDt, '6pm');

  return {
    datesLine,
    timingLine: `(${weekdaysStr} – Timing: ${startTimeStr} – ${endTimeStr})`,
  };
};

export const buildContractTerms = (startDate?: string | null, bookingEndDate?: string | null) => {
  const startDt = startDate ? new Date(startDate) : null;
  const validStart = startDt && !isNaN(startDt.getTime()) ? startDt : null;
  const finalPayDt = bookingEndDate
    ? new Date(bookingEndDate)
    : validStart
    ? new Date(validStart.getTime() - 12 * 86400000)
    : null;
  const cancellationCutoffDt = validStart
    ? new Date(validStart.getTime() - 32 * 86400000)
    : finalPayDt;

  const finalPayLabel = formatOrdinalDateLong(finalPayDt);
  const cancelCutoffLabel = formatOrdinalDateLong(cancellationCutoffDt);
  const erectionLabel = validStart
    ? `12 noon on ${formatOrdinalDateLong(validStart)}`
    : '12 noon on the opening day of the exhibition';

  return {
    introLead: 'To Participate in the exhibition, ',
    introBody:
      'the participant shall submit the application form duly completed with all required particulars together with the applicable participation charges and security deposit.',
    generalBullets: [
      'The organizer retains full authority to accept or decline any application for exhibition participation, and to determine which products or exhibits may be displayed. All decisions by the organizer in this regard are final and binding.',
      `Applicants must remit at least 50% of the participation fee when submitting the registration form. Full and final settlement must be completed prior to ${finalPayLabel}.`,
      'Constructed-up indoor space includes international-standard modular shell stalls equipped with 1 display table, 2 chairs, 3 spotlights, 1 waste paper basket, fascia board displaying the company/brand name, synthetic carpeting, general security, and conservancy.',
      'Additional items such as extra display tables, shelves, power loads, or strong-room storage must be requested in advance as per the Exhibitor Manual and will be provided subject to availability on an actual-cost basis.',
      'The organizer reserves the right to reallocate stall space, adjust layout geometry, or modify corridors in the floor plan where required; any such operational decision by the organizer shall be final.',
    ],
    sections: [
      {
        heading: '01. CANCELLATION OF EXHIBITION:',
        bullets: [
          'The organizer reserves the right to cancel the exhibition at any time without assigning any reason. In the event of full cancellation by the organizer, paid participation charges will be refunded without interest, and exhibitors shall have no further claims.',
          'Should the organizer cancel one or more exhibition days without assigning any reason, no refund or compensation shall be payable to exhibitors.',
          'If an exhibitor cancels or reduces reserved space, cancellation charges will apply as follows:',
          `Cancellation received in writing on or before ${cancelCutoffLabel}: 50% of participation charges will be deducted and the remaining 50% refunded.`,
          `Cancellation received after ${cancelCutoffLabel}: No refund will be granted and the full participation charges stand forfeited. The effective date is when written notice (letter or email) is received by the organizer, plus any direct costs already incurred on the exhibitor's behalf.`,
        ],
      },
      {
        heading: '02. STALL CONSTRUCTION & DESIGNING:',
        bullets: [
          'Built-in modular stalls follow standard dimensions and include a uniform fascia board with the registered exhibitor name. Unauthorized modifications to standard fascia lettering are not permitted. Open pavilions (such as 6m x 6m) are allotted as bare space.',
          `Exhibitors appointing independent contractors for custom stall fabrication must submit detailed stall layout plans for organizer approval on or before ${cancelCutoffLabel}.`,
          `All stall erection, decoration, and approved modifications must be completed by ${erectionLabel}. Exhibitors must confine all displays strictly within their allotted boundary.`,
          'Exhibitors using external contractors are responsible for clearing all packing materials, debris, and construction waste before the hall opens and immediately after dismantling. Storage inside exhibition halls is not provided.',
          'Posters, wallpaper, paint, drilling, nails, or screws must not be applied to modular aluminum frames or wall panels. Exhibitors are liable for any structural damage or replacement charges.',
          'Only non-damaging single- or double-sided tapes may be used on panels. Glue, scotch tape, self-adhesive vinyl stickers, nails, spikes, pins, or paint are strictly prohibited on hall floors, walls, pillars, and exhibition surfaces.',
        ],
      },
      {
        heading: '05. OPERATION OF STALLS DURING EXHIBITION:',
        bullets: [
          'Stalls must remain staffed throughout official exhibition hours. Exhibitor personnel should report at least 30 minutes prior to opening and vacate within 30 minutes after closing. Exhibitors are accountable for the conduct of all staff and representatives.',
          'All commercial activity and product promotion must stay within the allotted stall space; canvassing or advertising in aisles, gangways, or registration areas is prohibited.',
          'Exhibits and audio-visual equipment must be operated considerately without causing disturbance to neighboring booths. The organizer reserves the right to disconnect equipment deemed disruptive or inappropriate.',
          'Exhibitors must declare particulars of all exhibits, equipment, weights, and dimensions to the organizer in advance for operational approval.',
          'Moving or operating machinery must carry clear safety guards and visible "DO NOT TOUCH" warning signage. Full technical details of working machinery must be submitted prior to the event.',
          'Adequate fire-safety precautions must be observed by the exhibitor to the satisfaction of the organizer.',
          'Any repair, alteration, or restocking inside stalls may only be carried out outside public visiting hours with prior organizer consent.',
          'No exhibits may be removed from a stall prior to the official close of the exhibition, except for overnight safe storage with prior intimation to the organizer.',
        ],
      },
    ],
  };
};

const buildStallRows = (rawStalls: any[], preferredSpaceType?: string | null): ContractStallRow[] => {
  const spaceOverride = String(preferredSpaceType || '').trim().toUpperCase();
  const hasExplicitSpace = spaceOverride === 'BARE' || spaceOverride === 'SHELL';

  return (rawStalls || []).map((item: any) => {
    const stall: Stall = item.stall || item;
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
      measurement: `${w}m × ${h}m`,
      areaSqm,
      ratePerSqm,
      totalInr: price,
    };
  });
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
if (status === 'PENDING' && label === 'CHEQUE') return 'CHEQUE (PENDING)';
if (status === 'PENDING' && label === 'ONLINE NEFT') return 'ONLINE NEFT (PENDING)';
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

export function buildContractDataFromBooking(booking: Booking): ContractFormViewData {
  const exhibition = (booking.exhibition || {}) as Partial<Exhibition>;
  const company = (booking.company || {}) as Partial<Company>;
  const cfg: ExhibitionContractConfig = exhibition.contractConfig || {};

  const venueUpper = (exhibition.venue || 'EXHIBITION CENTRE').toUpperCase();
  const hallSuffix = cfg.hallText?.trim() ? `, ${cfg.hallText.trim().toUpperCase()}` : '';
  const cityUpper = (exhibition.city || 'COIMBATORE').toUpperCase();
  const stateUpper = (exhibition.state || 'TAMILNADU').toUpperCase();
  const { datesLine, timingLine } = formatContractHeaderDates(
    exhibition.startDate,
    exhibition.endDate,
    exhibition.startTime,
    exhibition.endTime
  );

  const startYear2 = exhibition.startDate
    ? String(new Date(exhibition.startDate).getFullYear()).slice(-2)
    : String(new Date().getFullYear()).slice(-2);
  const regNo =
    company.regNo ||
    `${exhibition.edition || '01'}/${startYear2}/${exhibition.eventCode || 'EX'}/${booking.bookingReference?.slice(-4) || ''}`;
  const spCode = booking.bookedByUser?.spcode || company.spcode || exhibition.spcode || '';

  const stallRows = buildStallRows(booking.stalls || [], company.stallSpaceType);
  const baseTotal = Number(booking.totalAmount || stallRows.reduce((s, r) => s + r.totalInr, 0));
  const discountAmount = Number(booking.discountAmount || 0);
  const taxableAmount = Math.max(0, baseTotal - discountAmount);
  const gstAmount = Number(booking.taxAmount || Math.round(taxableAmount * 0.18));
  const grandTotal = Number(booking.grandTotal || taxableAmount + gstAmount);

  const allPayments = [
    ...(booking.payments && booking.payments.length > 0
      ? booking.payments
      : booking.payment
      ? [booking.payment]
      : []),
  ].sort(
    (a, b) => new Date(a.createdAt || a.paidAt || 0).getTime() - new Date(b.createdAt || b.paidAt || 0).getTime()
  );

  const relevantPayments = allPayments.filter(
   (p) => p.status === 'SUCCESS' || (p.status === 'PENDING' && (p.paymentMode === 'CHEQUE' || p.paymentMode === 'ONLINE_NEFT'))
  );

  const paymentRows: ContractPaymentRow[] = relevantPayments.map((p) => {
    const modeLabel = formatPaymentModeLabel(p.paymentMode, p.paymentMethod, p.status);
    const bankBranch = modeLabel === 'ONLINE'
      ? formatOnlineChannelLabel(p.paymentMethod)
      : p.bankName
      ? p.chequeNumber
        ? `${p.bankName} (Chq #${p.chequeNumber})`
        : p.bankName
      : modeLabel.startsWith('CASH')
      ? 'OFFICE COUNTER'
      : '';
    return {
      totalAmount: `₹${Number(p.amount || 0).toLocaleString('en-IN')}`,
      mode: modeLabel,
      bankBranch,
      dated: formatDMY(p.paidAt || p.neftDate || p.chequeDate || p.createdAt),
    };
  });

  const isFullyPaid =
    (booking.paymentStatus === 'PAID_FULL' || booking.paymentStatus === 'PAID') &&
    Number(booking.balanceAmount ?? 0) <= 0;

  if (!isFullyPaid) {
    paymentRows.push({ totalAmount: '', mode: '', bankBranch: '', dated: '', isEmpty: true });
  }

  const latestNote = relevantPayments.map((p) => p.referenceNote).filter(Boolean).pop() || '';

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
      leftFit: cfg.logos?.leftFit === 'cover' ? 'cover' : 'contain',
      rightFit: cfg.logos?.rightFit === 'cover' ? 'cover' : 'contain',
      showLogoBorder: cfg.logos?.showBorder !== false,
      accentColor: normalizeContractAccentColor(cfg.accentColor),
    },
    meta: {
      dateStr: formatDMY(booking.createdAt || new Date()),
      spCode,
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
      remarks: company.remarks && company.remarks !== 'Not Provided' ? company.remarks : '',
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
      'No:57A, II Floor, Ramasamy Street, KK Pudur, NSR Road, Saibaba Colony, Coimbatore – 641011 Ph: 0422-4332337 / Mob: 95002 88222',
  };
}

export function buildContractDataFromPreview(params: {
  exhibition: Exhibition;
  company: Company;
  stalls: Stall[];
  paymentType: 'FULL' | 'PARTIAL';
  partialPercentage?: number;
  paymentMode: 'ONLINE_RAZORPAY' | 'CASH' | 'CHEQUE'|'ONLINE_NEFT';
  onlineNeftDetails?: { bankName?: string; neftDate?: string };
  chequeDetails?: { chequeNumber?: string; bankName?: string; chequeDate?: string };
  discountAmount?: number;
  discountType?: 'AMOUNT' | 'PERCENT';
  referenceNote?: string;
  organizerSpCode?: string;
  organizerName?: string;
  stallSpaceType?: 'BARE' | 'SHELL' | null;
}): ContractFormViewData {
  const { exhibition, company, stalls, paymentType, partialPercentage = 50, paymentMode, chequeDetails,onlineNeftDetails } = params;
  const cfg: ExhibitionContractConfig = exhibition?.contractConfig || {};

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
        ? chequeDetails.chequeNumber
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
      totalAmount: `₹${payableToday.toLocaleString('en-IN')}`,
      mode: modeLabel,
      bankBranch,
      dated,
    },
  ];

  if (isPartial) {
    paymentRows.push({ totalAmount: '', mode: '', bankBranch: '', dated: '', isEmpty: true });
  }

  const venueUpper = (exhibition?.venue || 'EXHIBITION CENTRE').toUpperCase();
  const hallSuffix = cfg.hallText?.trim() ? `, ${cfg.hallText.trim().toUpperCase()}` : '';
  const cityUpper = (exhibition?.city || 'COIMBATORE').toUpperCase();
  const stateUpper = (exhibition?.state || 'TAMILNADU').toUpperCase();
  const { datesLine, timingLine } = formatContractHeaderDates(
    exhibition?.startDate,
    exhibition?.endDate,
    exhibition?.startTime,
    exhibition?.endTime
  );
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
      leftFit: cfg.logos?.leftFit === 'cover' ? 'cover' : 'contain',
      rightFit: cfg.logos?.rightFit === 'cover' ? 'cover' : 'contain',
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
      remarks: company?.remarks && company.remarks !== 'Not Provided' ? company.remarks : '',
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
      'No:57A, II Floor, Ramasamy Street, KK Pudur, NSR Road, Saibaba Colony, Coimbatore – 641011 Ph: 0422-4332337 / Mob: 95002 88222',
  };
}
