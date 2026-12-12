import pdfmake from 'pdfmake';
import {numberToIndianWords} from "../utils/numberToWords.js"
import{acquirePdfRenderSlot} from "../services/InvoicePdfService.js"
import type {TDocumentDefinitions } from 'pdfmake/interfaces';
import fs from 'fs';
import path from 'path';
type Content = any;

// Restrict external URL fetches for security
pdfmake.setUrlAccessPolicy(() => false);
// Allow standard font definitions
pdfmake.setLocalAccessPolicy(() => true);

pdfmake.setFonts({
  Helvetica: {
    normal: 'Helvetica',
    bold: 'Helvetica-Bold',
    italics: 'Helvetica-Oblique',
    bolditalics: 'Helvetica-BoldOblique',
  },
});


interface ReceiptPdfData {

  receiptDate: Date;
  receiptNumber: number;
  logoDataUrl?: string;

  company: {
    name: string;
    address: string;
    phone: string;
    gstin: string;
  };

  paymentInfo: {
    paymentMode: string;
    amount: number;
    paymentReference?: string;
    razorpayMethod?: string;
    transactionId?: string;
    chequeNumber?: string;
    chequeDate?: Date | string;
    neftDate?: Date | string;
    bankName?: string;
  };

  amountInWords: string;
}


export class ReceiptPdfService {

static buildReceiptPdfData(
  receipt:any,
  booking: any,
  payment: any
): ReceiptPdfData {
  let logoBase64: string | undefined;
  try {
    const candidatePaths = [
      path.join(process.cwd(), 'assets', 'logo.png'),
      path.join(process.cwd(), 'server', 'assets', 'logo.png'),
      ...(typeof __dirname !== 'undefined' ? [path.resolve(__dirname, '../../assets/logo.png')] : []),
    ];
    const logoPath = candidatePaths.find((p) => fs.existsSync(p));
    if (logoPath) {
      const logoData = fs.readFileSync(logoPath);
      logoBase64 = `data:image/png;base64,${logoData.toString('base64')}`;
    }
  } catch (err) {
    console.warn('Receipt logo image could not be loaded, falling back to text header:', err);
  }

  const amount = Number(payment?.amount ?? receipt?.grandTotal ?? 0);
  const rawDate = payment?.createdAt ?? receipt?.createdAt;

  return {
    logoDataUrl:logoBase64,
    receiptNumber: receipt.receiptNumber,

    receiptDate: rawDate
      ? new Date(rawDate)
      : new Date(),

    company: {
      name:
        booking?.billingName ||
        booking?.company?.name ||
        '',
      address: booking?.billingAddress || '',

      phone: booking?.contactPhone || '',

      gstin: booking?.billingGst || '',
    },

    paymentInfo: {
      paymentReference: payment?.paymentReference || '',
      razorpayMethod:
        payment?.razorpayMethod ||
        (['UPI', 'CARD', 'NETBANKING', 'WALLET'].includes(String(payment?.paymentMethod || '').toUpperCase())
          ? payment?.paymentMethod
          : ''),
      transactionId: payment?.transactionId || payment?.razorpayPaymentId || '',

      paymentMode:
        payment?.paymentMode ||
        payment?.provider ||
        payment?.paymentMethod ||
        '',

    amount,
        // Cheque Details
     chequeNumber: payment?.chequeNumber || '',

     chequeDate: payment?.chequeDate
      ? new Date(payment.chequeDate)
      : undefined,
      neftDate: payment?.neftDate ? new Date(payment.neftDate) : undefined,
      bankName: payment?.bankName || '',
    },

    amountInWords: numberToIndianWords(amount),

  };
}

  static async generateReceiptPdf(
  data: ReceiptPdfData
): Promise<Buffer> {
  const releaseSlot = await acquirePdfRenderSlot();

  try {
    const docDef: TDocumentDefinitions =
      this.buildDocDefinition(data);

    const pdfDoc = pdfmake.createPdf(docDef);
    const buffer = await pdfDoc.getBuffer();

    return buffer;
  } finally {
    releaseSlot();
  }
}

static buildDocDefinition(data: ReceiptPdfData): TDocumentDefinitions {
  const dateFormatter = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  const formatDate = (d?: string | Date | null): string =>
    d ? dateFormatter.format(new Date(d)) : '';

  const formattedReceiptDate = formatDate(data.receiptDate);

  const gstNumber = (data.company.gstin || '').toUpperCase().replace(/\s/g, '');

  // ---------- PAYMENT MODE ----------
  const mode = String(data.paymentInfo.paymentMode || '').toLowerCase();
  const isCash = mode.includes('cash');
   const isNeft = !isCash && mode.includes('neft');
  const isCheque =
    !isCash && !isNeft && (mode.includes('cheque') || mode.includes('check') || mode.includes('bank'));
  const isBankTransfer = isCheque || isNeft;
  const isOnline = !isCash && !isBankTransfer && /razorpay|online|gpay|upi|card/.test(mode);
 const hasAmount =
  data.paymentInfo.amount !== undefined &&
  data.paymentInfo.amount !== null &&
  `${data.paymentInfo.amount}` !== '';
const amountText = hasAmount
  ? new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(data.paymentInfo.amount))
  : '';
  const chequeText = isNeft
    ? formatDate(data.paymentInfo.neftDate)
    : isCheque
    ? [data.paymentInfo.chequeNumber, formatDate(data.paymentInfo.chequeDate)].filter(Boolean).join(' / ')
    : '';
  const bankText = isBankTransfer ? data.paymentInfo.bankName || '' : '';
  const onlineDateText = isOnline ? formatDate(data.receiptDate) : '';
  const onlineMethod = isOnline ? (data.paymentInfo.razorpayMethod || '').toUpperCase() : '';
  const onlineTitle = onlineMethod ? `ONLINE RAZORPAY (${onlineMethod})` : 'ONLINE RAZORPAY';
  const transactionIdText = isOnline ? data.paymentInfo.transactionId || '' : '';

  const BLACK = '#000000';
  const LINE = 0.7;

  // ---------- LAYOUTS ----------
  const ruled = {
    hLineWidth: () => LINE,
    vLineWidth: () => LINE,
    hLineColor: () => BLACK,
    vLineColor: () => BLACK,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0,
  };

  // outer frame. Line index 2 (Section 2 / Section 3 divider) is drawn manually
  // in section 3, so the PAYMENT DETAILS tag can sit in a gap of that line.
  const frame = {
    hLineWidth: (i: number) => (i === 2 ? 0 : 0.9),
    vLineWidth: () => 0.9,
    hLineColor: () => BLACK,
    vLineColor: () => BLACK,
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 0,
    paddingBottom: () => 0,
  };

  const NO_BORDER: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  const UNDERLINE: [boolean, boolean, boolean, boolean] = [false, false, false, true];
  const BOX: [boolean, boolean, boolean, boolean] = [true, true, true, true];

  // ---------- HELPERS ----------

  // LABEL ______________ (underline)
  const underlineRow = (
    label: string,
    value: string,
    labelWidth: number,
    top = 0,
    height = 24,
    valueSize = 10
  ): Content => ({
    margin: [0, top, 0, 0],
    table: {
      widths: [labelWidth, '*'],
      heights: [height],
      body: [
        [
          {
            text: label,
            fontSize: 11,
            border: NO_BORDER,
            margin: [0, height - 16, 0, 0],
          },
          {
            text: value,
            fontSize: valueSize,
            border: UNDERLINE,
            margin: [0, height - 15, 0, 2],
          },
        ],
      ],
    },
    layout: ruled,
  });

  // AMOUNT [   value centered   ]
  const amountBox = (labelWidth: number, top = 0, value = ''): Content => ({
    margin: [0, top, 0, 0],
    table: {
      widths: [labelWidth, '*'],
      heights: [24],
      body: [
        [
          { text: 'AMOUNT:', fontSize: 11, border: NO_BORDER, margin: [0, 8, 0, 0] },
          {
            text: value,
            fontSize: 11,
            bold: true,
            alignment: 'center',
            margin: [0, 7, 0, 0],
            border: BOX,
          },
        ],
      ],
    },
    layout: ruled,
  });

  // NOTE: always create NEW objects (pdfmake breaks when the same object is reused)
  const checkbox = (checked: boolean): Content => ({
    width: 24,
    canvas: [
      { type: 'rect', x: 0, y: 0, w: 20, h: 20, lineWidth: LINE, lineColor: BLACK },
      ...(checked
        ? [
            {
              type: 'polyline',
              lineWidth: 1.8,
              lineColor: BLACK,
              closePath: false,
              points: [
                { x: 4, y: 10 },
                { x: 8.5, y: 15 },
                { x: 16, y: 4.5 },
              ],
            },
          ]
        : []),
    ],
  });

  const checkboxTitle = (title: string, checked: boolean, fontSize = 12): Content => ({
    columns: [checkbox(checked), { text: title, fontSize, margin: [4, 3, 0, 0] }],
  });

  const separator = (): Content => ({
    width: 16,
    canvas: [
      {
        type: 'line',
        x1: 8,
        y1: 0,
        x2: 8,
        y2: 105,
        lineWidth: 0.6,
        lineColor: BLACK,
        dash: { length: 2, space: 2 },
      },
    ],
  });

  // ---------- SECTION 1 : HEADER ----------
  const logo: Content = data.logoDataUrl
    ? { image: data.logoDataUrl, fit: [155, 50], width: 160 }
    : { text: 'BUOYANT media', fontSize: 20, bold: true, width: 160, margin: [0, 10, 0, 0] };

  const headerLeft: Content = {
    border: NO_BORDER,
    margin: [12, 8, 6, 0],
    columns: [
      logo,
      {
        width: 12,
        canvas: [{ type: 'line', x1: 5, y1: 0, x2: 5, y2: 58, lineWidth: 1, lineColor: BLACK }],
      },
      {
        width: '*',
        stack: [
          { text: 'BUOYANT MEDIA', fontSize: 16, margin: [0, 0, 0, 5] },
          { text: 'No: 57A, II FLOOR, RAMASAMY STREET, KK PUDUR,', fontSize: 8, lineHeight: 1.3 },
          { text: 'SAIBABA COLONY, COIMBATORE - 641038', fontSize: 8, lineHeight: 1.3 },
          {
            text: 'Ph: 95002 88222 / 333, Email: buoyantevent@gmail.com',
            fontSize: 8,
            lineHeight: 1.3,
          },
        ],
      },
    ],
  };

  const headerRight: Content = {
    text: 'RECEIPT',
    fontSize: 38,
    bold: true,
    alignment: 'center',
    margin: [0, 14, 0, 0],
    border: [true, false, false, false],
  };

  const section1: Content = {
    table: {
      widths: [452, '*'],
      heights: [76],
      body: [[headerLeft, headerRight]],
    },
    layout: ruled,
  };

  // ---------- SECTION 2 : RECEIPT DETAILS ----------
  const LABEL_W = 172;

  const dateRow: Content = {
    table: {
      widths: [58, 75, '*', 78, 75],
      heights: [24],
      body: [
        [
          { text: 'DATE:', fontSize: 11, border: NO_BORDER, margin: [0, 8, 0, 0] },
          { text: formattedReceiptDate, fontSize: 10, border: UNDERLINE, margin: [2, 9, 0, 2] },
          { text: '', border: NO_BORDER },
          { text: 'RECEIPT NO:', fontSize: 11, border: NO_BORDER, margin: [0, 8, 0, 0] },
          {
            text: data.receiptNumber?.toString() || '',
            fontSize: 10,
            border: UNDERLINE,
            margin: [2, 9, 0, 2],
          },
        ],
      ],
    },
    layout: ruled,
  };

  const gstBoxes: Content = {
    table: {
      widths: Array(15).fill(18.5),
      heights: [20],
      body: [
        Array.from({ length: 15 }, (_, i) => ({
          text: gstNumber[i] || '',
          fontSize: 10,
          bold: true,
          alignment: 'center',
          margin: [0, 4.5, 0, 0],
          border: BOX,
        })),
      ],
    },
    layout: ruled,
  };

  const gstRow: Content = {
    margin: [0, 8, 0, 0],
    table: {
      widths: [LABEL_W, '*'],
      body: [
        [
          { text: 'GST NO:', fontSize: 11, border: NO_BORDER, margin: [0, 3, 0, 0] },
          { stack: [gstBoxes], border: NO_BORDER },
        ],
      ],
    },
    layout: ruled,
  };

  const addressText =
    (data.company.address || '') + (data.company.phone ? `  |  ${data.company.phone}` : '');

  const section2: Content = {
    margin: [16, 8, 20, 0],
    stack: [
      dateRow,
      underlineRow('COMPANY NAME:', data.company.name || '', LABEL_W, 6),
      underlineRow('ADDRESS & PHONE:', addressText, LABEL_W, 6),
      underlineRow('', '', LABEL_W, 4),
      gstRow,
      underlineRow('REMARKS / REF No:', '', LABEL_W, 6),
    ],
  };

  // ---------- SECTION 3 : PAYMENT DETAILS ----------
  // divider line with a gap in the middle + the PAYMENT DETAILS tag inside the gap
  const paymentTag: Content = {
    columns: [
      {
        width: 342,
        canvas: [{ type: 'line', x1: 0, y1: 9, x2: 342, y2: 9, lineWidth: 0.9, lineColor: BLACK }],
      },
      {
        width: 120,
        table: {
          widths: [120],
          heights: [18],
          body: [
            [
              {
                text: 'PAYMENT DETAILS',
                fontSize: 11,
                alignment: 'center',
                margin: [0, 3.5, 0, 0],
                border: BOX,
              },
            ],
          ],
        },
        layout: ruled,
      },
      {
        width: '*',
        canvas: [{ type: 'line', x1: 0, y1: 9, x2: 342, y2: 9, lineWidth: 0.9, lineColor: BLACK }],
      },
    ],
  };

  // CHEQUE / BANK TRANSFER  -> cheque no, bank name, amount
  const bankCol: Content = {
    width: '*',
    stack: [
      checkboxTitle(isNeft ? 'BANK TRANSFER / NEFT' : 'BANK TRANSFER / CHEQUE', isBankTransfer),
      underlineRow(isNeft ? 'NEFT DATE:' : 'CHEQUE NO / DATE:', chequeText, 110, 8, 22),
      underlineRow('BANK / BRANCH:', bankText, 110, 8, 22),
      amountBox(110, 8, isBankTransfer ? amountText : ''),
    ],
  };

  // ONLINE (Razorpay / GPay) -> tick + date + amount.  NAME / GPAY NO stay blank (UI only)
   const gpayCol: Content = {
    width: '*',
    stack: [
      checkboxTitle(onlineTitle, isOnline, 9.5),
      underlineRow('DATE:', onlineDateText, 85, 8, 22),
      underlineRow('TRANSACTION ID:', transactionIdText, 85, 4, 22, 8.5),
      amountBox(85, 8, isOnline ? amountText : ''),
    ],
  };

  // CASH -> tick + amount (centered in the box)
  const cashCol: Content = {
    width: '*',
    stack: [
      checkboxTitle('CASH', isCash),
      {
        margin: [0, 8, 0, 0],
        stack: [
          { text: '500 x ______ = ______', fontSize: 9, margin: [0, 0, 0, 3] },
          { text: '200 x ______ = ______', fontSize: 9, margin: [0, 0, 0, 3] },
          { text: '100 x ______ = ______', fontSize: 9 },
        ],
      },
      amountBox(70, 10, isCash ? amountText : ''),
    ],
  };

  const section3: Content = {
    stack: [
      paymentTag,
      {
        margin: [16, 8, 16, 0],
        columns: [bankCol, separator(), gpayCol, separator(), cashCol],
      },
    ],
  };

  // ---------- SECTION 4 : INWORDS + SIGNATURES ----------
  const signature = (caption: string): Content => ({
    width: 170,
    stack: [
      {
        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 170, y2: 0, lineWidth: LINE, lineColor: BLACK }],
      },
      { text: caption, fontSize: 8, alignment: 'center', margin: [0, 4, 0, 0] },
    ],
  });

  const section4: Content = {
    margin: [16, 8, 20, 0],
    stack: [
      underlineRow('INWORDS:', data.amountInWords || '', 146, 0, 24, 9),
      {
        margin: [14, 10, 0, 0],
        columns: [
          { text: 'BEHALF OF BUOYANT MEDIA', fontSize: 8, width: '*' },
          {
            text: 'SIGNATURE OF THE CUSTOMER WITH STAMP',
            fontSize: 8,
            alignment: 'right',
            width: '*',
          },
        ],
      },
      {
        margin: [26, 26, 26, 0],
        columns: [signature('SIGNATORY'), { width: '*', text: '' }, signature('SIGNATORY')],
      },
      {
        text: '***This is a system-generated document. No signature is required.***',
        fontSize: 9,
        bold: true,
        color: '#334155',
        alignment: 'center',
        margin: [0, 8, 0, 0],
      },
    ],
  };

  // ---------- FINAL DOCUMENT ----------
  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [18, 18, 18, 18],

    defaultStyle: {
      font: 'Helvetica',
      fontSize: 10,
      color: BLACK,
    },

    content: [
      {
        table: {
          widths: ['*'],
          heights: [76, 200, 150, 112],
          body: [[section1], [section2], [section3], [section4]],
        },
        layout: frame,
      },
    ],
  };
}



}