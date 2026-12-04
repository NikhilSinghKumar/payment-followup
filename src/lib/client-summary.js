import { db } from "@/db";
import {
  invoices,
  invoiceAwbs,
  payments,
  creditNotes,
  creditNoteAllocations,
} from "@/db/schema";
import { and, eq, isNull, sql, count, desc } from "drizzle-orm";
import { enrichInvoices } from "@/lib/invoice-summary";

/**
 * Build client level summary from enriched invoices.
 * Matches calculations used on clients/[id]/page.js.
 *
 * @param {Array<Object>} invoices
 * @param {number} paymentsReceived
 * @returns {Object}
 */
export function calculateClientSummary(invoices, paymentsReceived = 0) {
  const invoiceList = Array.isArray(invoices) ? invoices : [];

  const totalInvoices = invoiceList.length;

  const totalAmount = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.invoiceAmount || 0),
    0,
  );

  const totalNetPayable = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.netPayableAmount ?? inv.invoiceAmount ?? 0),
    0,
  );

  const totalAllocated = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.paidAmount ?? inv.paid ?? 0),
    0,
  );

  const payments =
    paymentsReceived !== null &&
    paymentsReceived !== undefined &&
    Number(paymentsReceived) > 0
      ? Number(paymentsReceived)
      : totalAllocated;

  const totalAllocatedCreditNotes = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.creditNoteAllocatedAmount || 0),
    0,
  );
  const netOutstanding = Math.max(
    totalNetPayable - payments - totalAllocatedCreditNotes,
    0,
  );

  const totalOutstanding = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.due || 0),
    0,
  );

  const overdueInvoices = invoiceList.filter((inv) => inv.isOverdue).length;

  const overdueAmount = invoiceList.reduce(
    (sum, inv) => (inv.isOverdue ? sum + Number(inv.due || 0) : sum),
    0,
  );

  const totalVerifiedTds = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.verifiedTds || 0),
    0,
  );

  const totalPendingTds = invoiceList.reduce(
    (sum, inv) => sum + Number(inv.pendingTds || 0),
    0,
  );

  return {
    totalInvoices,
    totalAmount,
    totalInvoicedAmount: totalAmount,
    totalNetPayable,
    netPayableAmount: totalNetPayable,
    totalPaidAmount: totalAllocated,
    totalAllocated,
    totalAllocatedCreditNotes,
    totalCreditNotesIssued,
    totalUnallocatedCreditNotes,
    totalVerifiedTds,
    totalPendingTds,
    totalTds: totalVerifiedTds + totalPendingTds,
    paymentsReceived: payments,
    onAccountAmount: Math.max(payments - totalAllocated, 0),
    netOutstanding,
    restDueAmount: netOutstanding,
    outstandingAmount: netOutstanding,
    creditBalance: Math.max(payments - totalNetPayable, 0),
    totalOutstanding,
    overdueInvoices,
    overdueAmount,
  };
}

/**
 * Fetches and calculates client-level financial summary matching clients/[id]/page.js {/* SUMMARY CARDS *\/}.
 *
 * Source of Truth from clients/[id]/page.js:
 * 1. totalNetPayable = normalizedInvoiceData.reduce((sum, item) => sum + Number(item.netPayableAmount || 0), 0)
 * 2. paymentsReceived = COALESCE(SUM(payments.amount), 0) where isVoided = false and deletedAt is null
 * 3. totalAllocated = normalizedInvoiceData.reduce((sum, item) => sum + Number(item.paidAmount || 0), 0)
 * 4. onAccountAmount = Math.max(paymentsReceived - totalAllocated, 0)
 * 5. netOutstanding = Math.max(totalNetPayable - paymentsReceived, 0)
 * 6. creditBalance = Math.max(paymentsReceived - totalNetPayable, 0)
 * 7. totalAmount = normalizedInvoiceData.reduce((sum, item) => sum + Number(item.invoiceAmount || 0), 0)
 * 8. totalOutstanding = normalizedInvoiceData.reduce((sum, item) => sum + Number(item.due || 0), 0)
 *
 * @param {number|string} clientId
 * @param {number|string|null} companyId
 * @returns {Promise<Object>}
 */
export async function fetchClientFinancialSummary(clientId, companyId = null) {
  const parsedClientId = Number(clientId);
  if (!parsedClientId || isNaN(parsedClientId)) {
    return {
      totalInvoices: 0,
      totalAmount: 0,
      totalInvoicedAmount: 0,
      totalNetPayable: 0,
      netPayableAmount: 0,
      paymentsReceived: 0,
      totalAllocated: 0,
      onAccountAmount: 0,
      netOutstanding: 0,
      restDueAmount: 0,
      creditBalance: 0,
      totalOutstanding: 0,
      outstandingAmount: 0,
      overdueAmount: 0,
      overdueInvoices: 0,
      totalCreditNotesIssued: 0,
      totalAllocatedCreditNotes: 0,
      totalUnallocatedCreditNotes: 0,
      normalizedInvoices: [],
    };
  }

  // 1. Subquery for AWB counts
  const creditNoteAllocationsByInvoice = db
    .select({
      invoiceId: creditNoteAllocations.invoiceId,
      allocatedAmount:
        sql`COALESCE(SUM(${creditNoteAllocations.allocatedAmount}), 0)`
          .mapWith(Number)
          .as("allocated_amount"),
    })
    .from(creditNoteAllocations)
    .innerJoin(
      creditNotes,
      eq(creditNotes.id, creditNoteAllocations.creditNoteId),
    )
    .where(
      and(
        isNull(creditNoteAllocations.deletedAt),
        isNull(creditNotes.deletedAt),
        sql`${creditNotes.status} NOT IN ('draft', 'void')`,
      ),
    )
    .groupBy(creditNoteAllocations.invoiceId)
    .as("credit_note_allocations_by_invoice");

  const awbCounts = db
    .select({
      invoiceId: invoiceAwbs.invoiceId,
      awbCount: count(invoiceAwbs.id).as("awb_count"),
    })
    .from(invoiceAwbs)
    .where(isNull(invoiceAwbs.deletedAt))
    .groupBy(invoiceAwbs.invoiceId)
    .as("awb_counts");

  // 2. Query all client invoices
  const invoiceData = await db
    .select({
      id: invoices.id,
      financialYear: invoices.financialYear,
      invoiceNumber: invoices.invoiceNumber,
      invoiceDate: invoices.invoiceDate,
      invoiceAmount: invoices.invoiceAmount,
      netPayableAmount: invoices.netPayableAmount,
      paidAmount: invoices.paidAmount,
      tdsAmount: invoices.tdsAmount,
      tdsDeductedAmount: invoices.tdsDeductedAmount,
      isTdsVerified: invoices.isTdsVerified,
      tdsApplicableUsed: invoices.tdsApplicableUsed,
      tdsRateUsed: invoices.tdsRateUsed,
      outstandingAmount: invoices.outstandingAmount,
      creditNoteAllocatedAmount:
        sql`COALESCE(${creditNoteAllocationsByInvoice.allocatedAmount}, 0)`.mapWith(
          Number,
        ),
      status: invoices.status,
      dueDate: invoices.dueDate,
      isOpeningBalance: invoices.isOpeningBalance,
      awbCount: sql`COALESCE(${awbCounts.awbCount}, 0)`.mapWith(Number),
    })
    .from(invoices)
    .leftJoin(awbCounts, eq(awbCounts.invoiceId, invoices.id))
    .leftJoin(
      creditNoteAllocationsByInvoice,
      eq(creditNoteAllocationsByInvoice.invoiceId, invoices.id),
    )
    .where(
      and(
        eq(invoices.clientId, parsedClientId),
        isNull(invoices.deletedAt),
        ...(companyId ? [eq(invoices.companyId, Number(companyId))] : []),
      ),
    )
    .orderBy(desc(invoices.id));

  // 3. Normalize invoice data
  const normalizedInvoiceData = enrichInvoices(invoiceData);

  // 4. Query total unvoided payments received
  const paymentSummary = await db
    .select({
      paymentsReceived: sql`COALESCE(SUM(${payments.amount}), 0)`.mapWith(
        Number,
      ),
    })
    .from(payments)
    .where(
      and(
        eq(payments.clientId, parsedClientId),
        isNull(payments.deletedAt),
        eq(payments.isVoided, false),
        ...(companyId ? [eq(payments.companyId, Number(companyId))] : []),
      ),
    );

  const paymentsReceived = Number(paymentSummary[0]?.paymentsReceived || 0);

  // 5. Summarize active (issued and non-voided) credit notes for this client.
  const creditNoteSummary = await db
    .select({
      totalCreditNotesIssued:
        sql`COALESCE(SUM(${creditNotes.totalAmount}), 0)`.mapWith(Number),
    })
    .from(creditNotes)
    .where(
      and(
        eq(creditNotes.clientId, parsedClientId),
        isNull(creditNotes.deletedAt),
        sql`${creditNotes.status} NOT IN ('draft', 'void')`,
        ...(companyId ? [eq(creditNotes.companyId, Number(companyId))] : []),
      ),
    );

  const totalCreditNotesIssued = Number(
    creditNoteSummary[0]?.totalCreditNotesIssued || 0,
  );

  // 6. Calculate summary totals from normalized invoice data.
  const totalInvoices = normalizedInvoiceData.length;

  const totalAmount = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.invoiceAmount || 0),
    0,
  );

  const totalOutstanding = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.due || 0),
    0,
  );

  const overdueInvoices = normalizedInvoiceData.filter(
    (invoice) => invoice.isOverdue,
  ).length;

  const overdueAmount = normalizedInvoiceData.reduce(
    (sum, item) => (item.isOverdue ? sum + Number(item.due || 0) : sum),
    0,
  );

  const totalNetPayable = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.netPayableAmount || 0),
    0,
  );

  const totalAllocated = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.paidAmount || 0),
    0,
  );

  const totalVerifiedTds = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.verifiedTds || 0),
    0,
  );

  const totalPendingTds = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.pendingTds || 0),
    0,
  );

  const totalAllocatedCreditNotes = normalizedInvoiceData.reduce(
    (sum, item) => sum + Number(item.creditNoteAllocatedAmount || 0),
    0,
  );

  // Allocated CNs are already included in each invoice's `due` amount.
  // Therefore only on-account payments and unallocated CNs are deducted here.
  const totalUnallocatedCreditNotes = Math.max(
    totalCreditNotesIssued - totalAllocatedCreditNotes,
    0,
  );

  const onAccountAmount = Math.max(paymentsReceived - totalAllocated, 0);
  const clientNetPosition = Number(
    (totalOutstanding - onAccountAmount - totalUnallocatedCreditNotes).toFixed(
      2,
    ),
  );
  const netOutstanding = Math.max(clientNetPosition, 0);
  const creditBalance = Math.max(-clientNetPosition, 0);

  return {
    totalInvoices,
    totalAmount,
    totalInvoicedAmount: totalAmount,
    totalNetPayable,
    netPayableAmount: totalNetPayable,
    totalPaidAmount: totalAllocated,
    totalAllocated,
    totalAllocatedCreditNotes,
    totalCreditNotesIssued,
    totalUnallocatedCreditNotes,
    totalVerifiedTds,
    totalPendingTds,
    totalTds: totalVerifiedTds + totalPendingTds,
    paymentsReceived,
    onAccountAmount,
    netOutstanding,
    restDueAmount: netOutstanding,
    outstandingAmount: netOutstanding,
    creditBalance,
    totalOutstanding,
    overdueInvoices,
    overdueAmount,
    normalizedInvoices: normalizedInvoiceData,
  };
}
