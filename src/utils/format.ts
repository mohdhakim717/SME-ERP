import type { Employee, Invoice } from '../types/erp';

export function formatRM(amount: number): string {
  return new Intl.NumberFormat('en-MY', {
    style: 'currency',
    currency: 'MYR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(amount || 0)
    .replace('MYR', 'RM');
}

export function formatDate(isoDate?: string): string {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Client-side image compression for construction site photos & receipts.
 * Reduces 4-8MB phone camera images to ~150-350KB JPEG for fast offline IndexedDB storage.
 */
export async function compressImageFile(file: File, maxDimension = 1280, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function exportToCSV(filename: string, rows: Record<string, string | number | boolean | undefined>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const s = String(val ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Simplified Malaysian statutory payroll calculation (EPF/KWSP, SOCSO/PERKESO, EIS/SIP, PCB estimate).
 * For production submission, reconcile against the latest official KWSP/PERKESO/LHDN schedule tables.
 */
export function calculateMalaysianPayroll(
  basicSalary: number,
  allowance: number,
  overtimePay: number,
  taxStatus: Employee['taxStatus']
) {
  const epfWage = basicSalary + allowance;
  const grossPay = basicSalary + allowance + overtimePay;

  // EPF (KWSP): Employee 11%; Employer 13% (<= RM5,000) or 12% (> RM5,000)
  const epfEmployee = Math.round(epfWage * 0.11);
  const epfEmployer = Math.round(epfWage * (epfWage <= 5000 ? 0.13 : 0.12));

  // SOCSO (PERKESO) capped at RM6,000 insured wage (approx 0.5% employee, 1.75% employer)
  const socsoBase = Math.min(grossPay, 6000);
  const socsoEmployee = Math.round(socsoBase * 0.005 * 100) / 100;
  const socsoEmployer = Math.round(socsoBase * 0.0175 * 100) / 100;

  // EIS (SIP) capped at RM6,000 insured wage (0.2% employee, 0.2% employer)
  const eisBase = Math.min(grossPay, 6000);
  const eisEmployee = Math.round(eisBase * 0.002 * 100) / 100;
  const eisEmployer = Math.round(eisBase * 0.002 * 100) / 100;

  // Simplified monthly PCB (MTD) estimate after personal relief & EPF relief
  const annualRelief =
    9000 + Math.min(epfEmployee * 12, 4000) + (taxStatus === 'Married (Spouse Not Working)' ? 4000 : 0);
  const chargeableAnnual = Math.max(0, grossPay * 12 - annualRelief);
  let annualTax = 0;
  if (chargeableAnnual > 70000) annualTax = 3700 + (chargeableAnnual - 70000) * 0.19;
  else if (chargeableAnnual > 50000) annualTax = 1500 + (chargeableAnnual - 50000) * 0.11;
  else if (chargeableAnnual > 35000) annualTax = 600 + (chargeableAnnual - 35000) * 0.06;
  else if (chargeableAnnual > 20000) annualTax = 150 + (chargeableAnnual - 20000) * 0.03;
  else if (chargeableAnnual > 5000) annualTax = (chargeableAnnual - 5000) * 0.01;
  const pcbTax = Math.round((annualTax / 12) * 100) / 100;

  const netPay = Math.round((grossPay - epfEmployee - socsoEmployee - eisEmployee - pcbTax) * 100) / 100;

  return {
    grossPay,
    epfEmployee,
    epfEmployer,
    socsoEmployee,
    socsoEmployer,
    eisEmployee,
    eisEmployer,
    pcbTax,
    netPay,
  };
}

/**
 * Generates an LHDN MyInvois UBL 2.1-aligned JSON payload preview for backend submission.
 */
export function buildMyInvoisPayload(invoice: Invoice) {
  return {
    _D: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
    Invoice: [
      {
        ID: [{ _: invoice.number }],
        IssueDate: [{ _: invoice.issueDate }],
        IssueTime: [{ _: '12:00:00Z' }],
        InvoiceTypeCode: [{ _: invoice.docType === 'Credit Note' ? '02' : '01', listVersionID: '1.1' }],
        DocumentCurrencyCode: [{ _: 'MYR' }],
        AccountingSupplierParty: [
          {
            Party: [
              {
                PartyIdentification: [
                  { ID: [{ _: 'C25849102030', schemeID: 'TIN' }] },
                  { ID: [{ _: '201801024680', schemeID: 'BRN' }] },
                ],
                PartyLegalEntity: [{ RegistrationName: [{ _: 'BinaCore Construction Sdn Bhd' }] }],
                PostalAddress: [
                  {
                    CityName: [{ _: 'Shah Alam' }],
                    PostalZone: [{ _: '40400' }],
                    CountrySubentityCode: [{ _: '10' }],
                    Country: [{ IdentificationCode: [{ _: 'MYS' }] }],
                  },
                ],
              },
            ],
          },
        ],
        AccountingCustomerParty: [
          {
            Party: [
              {
                PartyIdentification: [
                  { ID: [{ _: invoice.clientTin, schemeID: 'TIN' }] },
                  { ID: [{ _: invoice.clientSsm, schemeID: 'BRN' }] },
                ],
                PartyLegalEntity: [{ RegistrationName: [{ _: invoice.clientName }] }],
              },
            ],
          },
        ],
        TaxTotal: [
          {
            TaxAmount: [{ _: Number(invoice.sstAmount.toFixed(2)), currencyID: 'MYR' }],
          },
        ],
        LegalMonetaryTotal: [
          {
            LineExtensionAmount: [{ _: Number(invoice.subtotal.toFixed(2)), currencyID: 'MYR' }],
            TaxExclusiveAmount: [{ _: Number(invoice.subtotal.toFixed(2)), currencyID: 'MYR' }],
            TaxInclusiveAmount: [{ _: Number(invoice.totalAmount.toFixed(2)), currencyID: 'MYR' }],
            PayableAmount: [{ _: Number(invoice.totalAmount.toFixed(2)), currencyID: 'MYR' }],
          },
        ],
        InvoiceLine: invoice.lines.map((line, idx) => {
          const lineAmt = line.quantity * line.unitPrice;
          const taxAmt = line.sstApplicable ? lineAmt * (invoice.sstRate / 100) : 0;
          return {
            ID: [{ _: String(idx + 1) }],
            InvoicedQuantity: [{ _: line.quantity, unitCode: 'C62' }],
            LineExtensionAmount: [{ _: Number(lineAmt.toFixed(2)), currencyID: 'MYR' }],
            Item: [{ Description: [{ _: line.description }] }],
            TaxTotal: [
              {
                TaxAmount: [{ _: Number(taxAmt.toFixed(2)), currencyID: 'MYR' }],
              },
            ],
          };
        }),
      },
    ],
  };
}
