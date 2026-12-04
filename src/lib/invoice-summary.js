import { calculateInvoiceStatus } from "@/lib/invoice-status";

/**
 * Enrich a single invoice with calculated payment summary.
 *
 * @param {Object} invoice
 * @returns {Object}
 */
export function enrichInvoice(invoice) {
  let creditDays = 0;
  if (invoice?.invoiceDate && invoice?.dueDate) {
    const start = new Date(invoice.invoiceDate);
    const end = new Date(invoice.dueDate);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    creditDays = Math.max(
      0,
      Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
    );
  }

  const isOpening =
    Boolean(invoice?.isOpeningBalance) ||
    String(invoice?.invoiceNumber || "")
      .toUpperCase()
      .startsWith("OPENING");

  const rawTdsDeducted = Number(
    invoice?.tdsDeductedAmount !== undefined &&
      invoice?.tdsDeductedAmount !== null &&
      Number(invoice?.tdsDeductedAmount) > 0
      ? invoice.tdsDeductedAmount
      : invoice?.tdsAmount || 0,
  );
  const tdsDeducted = isOpening ? 0 : rawTdsDeducted;
  const isTdsVerified = isOpening ? false : Boolean(invoice?.isTdsVerified);
  const verifiedTds = isTdsVerified ? tdsDeducted : 0;
  const pendingTds = !isTdsVerified ? tdsDeducted : 0;

  const grossInvoiceAmount = Number(
    invoice?.invoiceAmount ?? invoice?.netPayableAmount ?? 0,
  );
  const deductions =
    Number(invoice?.deductionAmount || 0) + Number(invoice?.otherCharges || 0);
  const netBilled = Math.max(0, grossInvoiceAmount - deductions);
  const paid = Number(invoice?.paidAmount ?? invoice?.paid ?? 0);
  const creditNoteAllocatedAmount = Math.max(
    0,
    Number(invoice?.creditNoteAllocatedAmount ?? 0),
  );

  // Statutory Net Payable: what client owes after TDS deduction (before cash payments)
  const statutoryNetPayable = isOpening
    ? netBilled
    : invoice?.netPayableAmount !== null &&
        invoice?.netPayableAmount !== undefined &&
        Number(invoice?.netPayableAmount) > 0
      ? Number(invoice.netPayableAmount)
      : Math.max(0, Number((netBilled - tdsDeducted).toFixed(2)));

  // Remaining Net Payable to be paid via cash/bank payment
  const netPayableDue = Math.max(
    0,
    Number((statutoryNetPayable - paid - creditNoteAllocatedAmount).toFixed(2)),
  );

  // Applied credit notes reduce the invoice receivable just like a settlement,
  // but remain separately identified from cash payments.
  const adjustedNetBilled = Math.max(
    0,
    Number((netBilled - creditNoteAllocatedAmount).toFixed(2)),
  );
  const totalOutstanding = Math.max(
    0,
    Number((adjustedNetBilled - paid - verifiedTds).toFixed(2)),
  );

  return {
    ...invoice,
    creditDays,
    tdsDeducted,
    isTdsVerified,
    verifiedTds,
    pendingTds,
    netPayableAmount: statutoryNetPayable,
    netPayableDue,
    totalOutstanding,
    creditNoteAllocatedAmount,

    ...calculateInvoiceStatus({
      netPayable: adjustedNetBilled,
      paid,
      verifiedTds,
      dueDate: invoice?.dueDate,
    }),
  };
}

/**
 * Enrich multiple invoices.
 *
 * @param {Array<Object>} invoices
 * @returns {Array<Object>}
 */
export function enrichInvoices(invoices) {
  return invoices.map(enrichInvoice);
}
