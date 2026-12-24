import React from 'react';
import { ContractFormViewData, buildContractTerms } from './contractUtils';

interface ContractFormDocumentProps {
  data: ContractFormViewData;
  showPage2?: boolean;
}

export const ContractFormDocument: React.FC<ContractFormDocumentProps> = ({
  data,
  showPage2 = true,
}) => {
  const terms = buildContractTerms(data.exhibition.startDate, data.exhibition.bookingEndDate);
  const accentColor = data.exhibition.accentColor || '#eab308';
  const showLogoBorder = data.exhibition.showLogoBorder !== false;
  const logoBorderColor = accentColor === '#eab308' ? '#facc15' : accentColor;

  const logoBoxes = (
    <div className="flex items-stretch gap-2 shrink-0">
      {[
        { url: data.exhibition.leftLogoUrl, fit: data.exhibition.leftFit, label: 'Logo 1' },
        { url: data.exhibition.rightLogoUrl, fit: data.exhibition.rightFit, label: 'Logo 2' },
      ].map((slot, idx) => (
        <div
          key={idx}
          className={`w-[104px] h-[94px] bg-white flex items-center justify-center overflow-hidden p-1 ${
            showLogoBorder ? 'border-2' : ''
          }`}
          style={showLogoBorder ? { borderColor: logoBorderColor } : undefined}
        >
          {slot.url ? (
            <img
              src={slot.url}
              alt={slot.label}
              className={`w-full h-full ${slot.fit === 'cover' ? 'object-cover' : 'object-contain'}`}
            />
          ) : (
            <span className="text-[9px] text-slate-300 font-semibold uppercase tracking-wider text-center select-none">
              {slot.label}
            </span>
          )}
        </div>
      ))}
    </div>
  );

  const headerText = (
    <div className="text-slate-900 leading-tight space-y-0.5 flex-1 min-w-0">
      <h2 className="text-[19px] font-black tracking-tight text-black leading-none mb-1">
        STALL REGISTRATION FORM
      </h2>
      <p className="text-[11px] font-medium text-slate-900">{data.exhibition.venueLine}</p>
      <p className="text-[11px] font-medium text-slate-900">{data.exhibition.cityStateLine}</p>
      <p className="text-[11px] font-medium text-slate-900">{data.exhibition.datesLine}</p>
      <p className="text-[11px] font-medium text-slate-900">{data.exhibition.timingLine}</p>
      <p className="text-[11px] font-medium text-slate-900">{data.exhibition.website}</p>
    </div>
  );

  return (
    <div className="space-y-6 text-slate-900 font-sans select-text">
      {/* ================= PAGE 1: STALL REGISTRATION FORM ================= */}
      <div
        className="bg-white mx-auto shadow-lg border border-slate-300 relative overflow-hidden"
        style={{ width: '100%', maxWidth: '794px' }}
      >
        <div className="px-7 py-5 space-y-2.5 text-[11px] leading-snug text-black">
          {/* Header Row */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            {data.exhibition.logosPosition === 'left' ? (
              <>
                {logoBoxes}
                {headerText}
              </>
            ) : (
              <>
                {headerText}
                {logoBoxes}
              </>
            )}
          </div>

          {/* Header Accent Horizontal Rule */}
          <div className="h-[3px] w-full" style={{ backgroundColor: accentColor }} />

          {/* Declaration */}
          <p className="text-[10.5px] leading-[1.35] text-black pt-0.5">
            We wish to participate in {data.exhibition.title.toUpperCase()},{' '}
            {data.exhibition.declarationLocation} as an Exhibitor. We acknowledge explicitly that we have
            read and accepted in full the Rules and Regulation of the Exhibition printed overleaf and by
            submitting this application, we undertake to comply with the same.
          </p>

          {/* DATE / SP CODE / REG NO */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[11.5px]">DATE:</span>
              <div className="border border-slate-800 px-2.5 py-1 min-w-[92px] h-[24px] flex items-center justify-center font-mono text-[11px] font-bold">
                {data.meta.dateStr}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[11.5px]">SP CODE:</span>
              <div className="border border-slate-800 px-2.5 py-1 min-w-[68px] h-[24px] flex items-center justify-center font-mono text-[11px] font-bold">
                {data.meta.spCode}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-[11.5px]">REG NO:</span>
              <div className="border border-slate-800 px-2.5 py-1 min-w-[105px] h-[24px] flex items-center justify-center font-mono text-[11px] font-bold">
                {data.meta.regNo}
              </div>
            </div>
          </div>

          {/* Exhibitor Details Table */}
          <table className="w-full border-collapse border border-slate-800 text-[11px]">
            <tbody>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 w-[108px] font-medium">Company Name:</td>
                <td colSpan={7} className="border border-slate-800 px-2 py-1.5 font-bold">
                  {data.exhibitor.companyName}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">Contact Person:</td>
                <td colSpan={3} className="border border-slate-800 px-2 py-1.5 font-semibold">
                  {data.exhibitor.contactPerson}
                </td>
                <td colSpan={2} className="border border-slate-800 px-2 py-1.5 font-medium w-[92px]">
                  Mobile No.
                </td>
                <td colSpan={2} className="border border-slate-800 px-2 py-1.5 font-semibold font-mono">
                  {data.exhibitor.mobile}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-2 font-medium align-top leading-tight">
                  Address/
                  <br />
                  Tel:
                </td>
                <td colSpan={7} className="border border-slate-800 px-2 py-2 align-top min-h-[34px]">
                  {data.exhibitor.address}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">City:</td>
                <td className="border border-slate-800 px-2 py-1.5 min-w-[85px]">{data.exhibitor.city}</td>
                <td className="border border-slate-800 px-2 py-1.5 font-medium w-[48px]">State</td>
                <td className="border border-slate-800 px-2 py-1.5 min-w-[75px]">{data.exhibitor.state}</td>
                <td className="border border-slate-800 px-2 py-1.5 font-medium w-[38px]">Pin</td>
                <td className="border border-slate-800 px-2 py-1.5 font-mono min-w-[60px]">
                  {data.exhibitor.pinCode}
                </td>
                <td className="border border-slate-800 px-2 py-1.5 font-medium w-[58px]">Country</td>
                <td className="border border-slate-800 px-2 py-1.5 min-w-[65px]">{data.exhibitor.country}</td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">GST NO:</td>
                <td colSpan={7} className="border border-slate-800 px-2 py-1.5 font-mono font-semibold">
                  {data.exhibitor.gstNo}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">Email:</td>
                <td colSpan={7} className="border border-slate-800 px-2 py-1.5">
                  {data.exhibitor.email}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">Product:</td>
                <td colSpan={3} className="border border-slate-800 px-2 py-1.5">
                  {data.exhibitor.product}
                </td>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">Website:</td>
                <td colSpan={3} className="border border-slate-800 px-2 py-1.5">
                  {data.exhibitor.website}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-800 px-2 py-1.5 font-medium">Remarks:</td>
                <td colSpan={7} className="border border-slate-800 px-2 py-1.5">
                  {data.exhibitor.remarks}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Stall & Pricing Table */}
          <table className="w-full border-collapse border border-slate-800 text-[10.5px] mt-2">
            <thead>
              <tr>
                <th className="border border-slate-800 px-2 py-1.5 font-semibold text-center w-[90px]">STALL NO.</th>
                <th className="border border-slate-800 px-1.5 py-1.5 w-[54px]" />
                <th className="border border-slate-800 px-1.5 py-1.5 w-[58px]" />
                <th colSpan={2} className="border border-slate-800 px-2 py-1.5 font-semibold text-center">
                  MEASUREMENT
                </th>
                <th className="border border-slate-800 px-2 py-1.5 font-semibold text-center w-[75px]">AREA</th>
                <th className="border border-slate-800 px-2 py-1.5 font-semibold text-center w-[95px]">
                  Rate Per Sq.mtr
                </th>
                <th className="border border-slate-800 px-2 py-1.5 font-semibold text-center w-[105px]">
                  TOTAL INR
                </th>
              </tr>
            </thead>
            <tbody>
              {(data.stalls.length > 0
                ? data.stalls
                : [
                    {
                      stallNumber: '',
                      isBare: false,
                      isShell: false,
                      measurement: '',
                      areaSqm: 0,
                      ratePerSqm: 0,
                      totalInr: 0,
                    },
                  ]
              ).map((s, idx) => (
                <tr key={idx}>
                  <td className="border border-slate-800 px-2 py-1.5 text-center font-bold font-mono">
                    {s.stallNumber}
                  </td>
                  <td
                    className={`border border-slate-800 px-1 py-1.5 text-center text-[10px] whitespace-nowrap ${
                      s.isBare ? 'bg-yellow-200/80 font-bold' : ''
                    }`}
                  >
                    <span className="inline-flex items-center justify-center gap-0.5">
                      <span>BARE</span>
                      {s.isBare && (
                        <span className="text-emerald-700 font-black leading-none" aria-label="Bare selected">
                          ✓
                        </span>
                      )}
                    </span>
                  </td>
                  <td
                    className={`border border-slate-800 px-1 py-1.5 text-center text-[10px] whitespace-nowrap ${
                      s.isShell ? 'bg-yellow-200/80 font-bold' : ''
                    }`}
                  >
                    <span className="inline-flex items-center justify-center gap-0.5">
                      <span>SHELL</span>
                      {s.isShell && (
                        <span className="text-emerald-700 font-black leading-none" aria-label="Shell selected">
                          ✓
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-center">{s.measurement}</td>
                  <td className="border border-slate-800 px-1.5 py-1.5 text-center text-[10px] w-[42px]">SQM</td>
                  <td className="border border-slate-800 px-2 py-1.5 text-center font-mono">
                    {s.areaSqm ? s.areaSqm : ''}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono">
                    {s.ratePerSqm ? s.ratePerSqm.toLocaleString('en-IN') : ''}
                  </td>
                  <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-bold">
                    {s.totalInr ? s.totalInr.toLocaleString('en-IN') : ''}
                  </td>
                </tr>
              ))}

                           <tr>
                <td colSpan={5} className="border-t border-slate-800" />
                <td colSpan={2} className="border border-slate-800 px-2 py-1.5 text-right font-medium">
                  Total Booking Amount
                </td>
                <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-semibold">
                  {data.pricing.baseTotal.toLocaleString('en-IN')}
                </td>
              </tr>
              {data.pricing.discountAmount > 0 && (
                <>
                  <tr>
                    <td colSpan={5} />
                    <td colSpan={2} className="border border-slate-800 px-2 py-1.5 text-right font-medium text-emerald-700">
                      Discount Applied
                    </td>
                    <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-semibold text-emerald-700">
                      -{data.pricing.discountAmount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={5} />
                    <td colSpan={2} className="border border-slate-800 px-2 py-1.5 text-right font-medium">
                      After Discount Total Amount
                    </td>
                    <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-semibold">
                      {Math.max(0, data.pricing.baseTotal - data.pricing.discountAmount).toLocaleString('en-IN')}
                    </td>
                  </tr>
                </>
              )}
              <tr>
                <td colSpan={5} />
                <td colSpan={2} className="border border-slate-800 px-2 py-1.5 text-right font-medium">
                  {data.pricing.discountAmount > 0 ? '18% GST Applied for After Discount Amount' : '18% (GST)'}
                </td>
                <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-semibold">
                  {data.pricing.gstAmount.toLocaleString('en-IN')}
                </td>
              </tr>
              <tr>
                <td colSpan={5} />
                <td colSpan={2} className="border border-slate-800 px-2 py-1.5 text-right font-bold">
                  GRAND TOTAL INR
                </td>
                <td className="border border-slate-800 px-2 py-1.5 text-right font-mono font-black">
                  {data.pricing.grandTotal.toLocaleString('en-IN')}
                </td>
              </tr>
            </tbody>
          </table>

          {/* NOTE Box */}
          <table className="w-full border-collapse border border-slate-800 text-[11px]">
            <tbody>
              <tr>
                <td className="border border-slate-800 px-2.5 py-2 font-semibold w-[64px]">NOTE:</td>
                <td className="border border-slate-800 px-2.5 py-2">{data.note}</td>
              </tr>
            </tbody>
          </table>

          {/* AMOUNT IN WORDS */}
          <div className="pt-1 text-[10.5px] flex items-baseline gap-1.5">
            <span className="shrink-0 font-medium">AMOUNT IN WORDS:</span>
            <span className="flex-1 border-b border-slate-800 font-bold pb-0.5">
              {data.pricing.amountInWords}
            </span>
          </div>

          {/* PAYMENT DETAILS */}
          <div className="pt-1.5 space-y-2">
            <div className="text-center">
              <span className="font-bold text-[11px] underline tracking-wide uppercase">
                PAYMENT DETAILS
              </span>
            </div>

            <div className="space-y-2 text-[9.5px]">
              {data.paymentRows.map((row, idx) => (
                               <div key={idx} className="flex items-baseline gap-2">
                  <div className="w-[21%] flex items-baseline gap-1 shrink-0">
                    <span className="shrink-0 text-[8.5px]">TOTAL AMOUNT</span>
                    <span className="flex-1 border-b border-slate-700 font-mono font-bold text-center min-h-[14px] whitespace-nowrap">
                      {row.isEmpty ? '' : row.totalAmount}
                    </span>
                  </div>
                  <div className="w-[33%] flex items-baseline gap-1 shrink-0">
                    <span className="shrink-0 text-[8.5px]">CASH/ONLINE/CHEQUE/DD/NEFT</span>
                    <span className="flex-1 border-b border-slate-700 font-bold text-center min-h-[14px] text-[9px] whitespace-nowrap">
                      {row.isEmpty ? '' : row.mode}
                    </span>
                  </div>
                  <div className="w-[28%] flex items-baseline gap-1 min-w-0">
                    <span className="shrink-0 text-[8.5px]">BANK / BRANCH</span>
                    <span className="flex-1 border-b border-slate-700 font-semibold text-center min-h-[14px] truncate">
                      {row.isEmpty ? '' : row.bankBranch}
                    </span>
                  </div>
                  <div className="w-[18%] flex items-baseline gap-1 shrink-0">
                    <span className="shrink-0 text-[8.5px]">DATED</span>
                    <span className="flex-1 border-b border-slate-700 font-mono font-semibold text-center min-h-[14px] whitespace-nowrap">
                      {row.isEmpty ? '' : row.dated}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ONLINE BANK DETAILS */}
          <div className="pt-2 space-y-0.5 text-[10.5px]">
            <p className="font-extrabold text-[12px] tracking-tight">ONLINE BANK DETAILS:</p>
            <p>COMPANY NAME: {data.bankDetails.companyName}</p>
            <p>BANK: {data.bankDetails.bankName}</p>
            <p>BRANCH: {data.bankDetails.branch}</p>
            <p>NO: {data.bankDetails.accountNo}</p>
            <p>IFSC: {data.bankDetails.ifsc}</p>
          </div>

          {/* SIGNATURES */}
          <div className="grid grid-cols-2 gap-6 pt-3 text-[10.5px]">
            <div>
              <p className="text-[8.5px]">For and on Behalf Of</p>
              <p className="font-bold text-[10px]">{data.bankDetails.companyName}</p>
              <p>Signature Of Organizer</p>
              <div className="h-7" />
              <div className="flex items-baseline gap-1.5 max-w-[230px]">
                <span>Name:</span>
                <span className="flex-1 border-b border-slate-800 min-h-[14px]" />
              </div>
            </div>
            <div className="flex flex-col items-end text-right">
              <div className="h-[22px]" />
              <p>Authorized Signatory of Exhibitor with Stamp</p>
              <div className="h-7" />
              <div className="flex items-baseline gap-1.5 w-[230px]">
                <span>Name</span>
                <span className="flex-1 border-b border-slate-800 min-h-[14px]" />
              </div>
            </div>
          </div>

          {/* OFFICE FOOTER */}
          <div className="pt-2 text-center text-[9.5px] font-semibold text-slate-900">
            {data.officeFooterText}
          </div>

          {/* Horizontal Divider above Office Verification Boxes */}
          <div className="border-t border-slate-500 pt-2.5">
            {/* CHECKED / ENTERED / VERIFIED */}
            <div className="flex flex-wrap items-center justify-start gap-8 text-[9.5px]">
              {['CHECKED', 'ENTERED', 'VERIFIED'].map((lbl) => (
                <div key={lbl} className="flex items-center gap-2">
                  <span className="font-medium tracking-wide">{lbl}</span>
                  <div className="w-11 h-5 border border-slate-700" />
                </div>
              ))}
             <p className="mt-2.5 text-center text-[11px] font-bold text-slate-700">
              ***This is a system-generated contract Form. No signature is required.***
            </p>
            </div>
          </div>
        </div>
      </div>

      {/* ================= PAGE 2: RULES & REGULATIONS ================= */}
      {showPage2 && (
        <div
          className="bg-white mx-auto shadow-lg border border-slate-300"
          style={{ width: '100%', maxWidth: '794px' }}
        >
          <div className="px-9 py-7 space-y-3 text-[10.5px] leading-[1.38] text-black">
            <p>
              <strong>{terms.introLead}</strong>
              {terms.introBody}
            </p>

            <ul className="list-disc pl-5 space-y-1">
              {terms.generalBullets.map((b, idx) => (
                <li key={idx}>{b}</li>
              ))}
            </ul>

            {terms.sections.map((sec, idx) => (
              <div key={idx} className="pt-1.5 space-y-1">
                <h3 className="font-extrabold text-[11px] tracking-tight">{sec.heading}</h3>
                <ul className="list-disc pl-5 space-y-1">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
