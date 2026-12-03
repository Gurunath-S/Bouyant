/**
 * Helper to derive dynamic exhibition contract dates and structured rules & regulations
 * for Page 2 of the Stall Registration Contract Form.
 */

export interface ContractTermsSections {
  introLead: string;
  introBody: string;
  generalBullets: string[];
  sections: Array<{
    heading: string;
    bullets: string[];
  }>;
}

const formatOrdinalDateLong = (date?: Date | string | null): string => {
  if (!date) return 'the scheduled cut-off date';
  const d = new Date(date);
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

export const buildContractTerms = (
  startDate?: Date | string | null,
  bookingEndDate?: Date | string | null
): ContractTermsSections => {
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
