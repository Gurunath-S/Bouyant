import { Prisma } from '@prisma/client';

/**
 * Compute Indian Financial Year string ("2026-27") in Asia/Kolkata timezone (Apr 1 - Mar 31).
 */
export function getIndianFinancialYear(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);

  const fyStart = month >= 4 ? year : year - 1;
  const fyEndTwoDigits = String((fyStart + 1) % 100).padStart(2, '0');
  return `${fyStart}-${fyEndTwoDigits}`;
}

/**
 * Atomically allocate the next zero-padded sequential invoice number ("001", "002", ...)
 * scoped to the current Indian financial year inside the caller's Prisma transaction.
 */
export async function generateNextInvoiceNumber(
  tx: Prisma.TransactionClient,
  date: Date = new Date()
): Promise<{ financialYear: string; invoiceNumber: string }> {
  const financialYear = getIndianFinancialYear(date);

  const rows = await tx.$queryRaw<Array<{ lastNumber: number }>>`
    INSERT INTO "InvoiceSequence" ("financialYear", "lastNumber", "updatedAt")
    VALUES (${financialYear}, 1, NOW())
    ON CONFLICT ("financialYear")
    DO UPDATE SET
      "lastNumber" = "InvoiceSequence"."lastNumber" + 1,
      "updatedAt" = NOW()
    RETURNING "lastNumber"
  `;

  const nextNum = Number(rows[0]?.lastNumber || 1);
  return {
    financialYear,
    invoiceNumber: String(nextNum).padStart(3, '0'),
  };
}
