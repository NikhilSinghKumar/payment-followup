"use server";

import { db } from "@/db";

import {
  invoices,
  clients,
  invoiceAwbs,
  payments,
  paymentAllocations,
  followups,
  followupInvoices,
  notificationLogs,
  creditNotes,
  creditNoteAllocations,
} from "@/db/schema";
import { revalidatePath } from "next/cache";
import { calculateInvoiceStatus } from "@/lib/invoice-status";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/auth";
import { updateInvoiceFinancials } from "@/lib/invoice/updateInvoiceFinancials";
import { processPaymentEvents } from "@/lib/notifications/event-services";
import { formatCurrency } from "@/lib/formatCurrency";

// =====================================
// SUMMARY
// =====================================

export async function getInvoiceSummary(id) {
  // =====================================
  // INVOICE
  // =====================================

  const invoiceResult = await db
    .select({
      companyCode: clients.companyCode,
      companyId: invoices.companyId,
      clientId: invoices.clientId,
      id: invoices.id,
      invoiceDate: invoices.invoiceDate,
      invoiceNumber: invoices.invoiceNumber,

      financialYear: invoices.financialYear,

      invoiceAmount: invoices.invoiceAmount,

      netPayableAmount: invoices.netPayableAmount,

      dueDate: invoices.dueDate,

      status: invoices.status,

      companyName: clients.companyName,
      basicAmount: invoices.basicAmount,

      cgstAmount: invoices.cgstAmount,

      sgstAmount: invoices.sgstAmount,

      igstAmount: invoices.igstAmount,

      tdsAmount: invoices.tdsAmount,

      deductionAmount: invoices.deductionAmount,

      otherCharges: invoices.otherCharges,

      netPayableAmount: invoices.netPayableAmount,

      gstNumberUsed: invoices.gstNumberUsed,
      tdsApplicableUsed: invoices.tdsApplicableUsed,
      tdsDeductedAmount: invoices.tdsDeductedAmount,
      isTdsVerified: invoices.isTdsVerified,
      tdsVerifiedAt: invoices.tdsVerifiedAt,
      tdsNotes: invoices.tdsNotes,
      tdsRateUsed: invoices.tdsRateUsed,
    })
    .from(invoices)
    .leftJoin(clients, eq(clients.id, invoices.clientId))
    .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)))
    .limit(1);

  if (!invoiceResult.length) {
    return null;
  }

  const invoice = invoiceResult[0];

  // =====================================
  // AWB COUNT
  // =====================================

  const awbResult = await db
    .select({
      count: count(),
    })
    .from(invoiceAwbs)
    .where(and(eq(invoiceAwbs.invoiceId, id), isNull(invoiceAwbs.deletedAt)));

  const awbCount = Number(awbResult[0]?.count || 0);

  // =====================================
  // TOTAL PAID
  // =====================================

  const paymentResult = await db
    .select({
      total: sql`
        COALESCE(
          SUM(${paymentAllocations.allocatedAmount}),
          0
        )
      `,
    })
    .from(paymentAllocations)
    .where(
      and(
        eq(paymentAllocations.invoiceId, id),

        isNull(paymentAllocations.deletedAt),
      ),
    );

  const totalPaid = Number(paymentResult[0]?.total || 0);

  // Active allocations from issued credit notes reduce this invoice's receivable.
  // Draft/void/deleted credit notes and deleted allocation rows are excluded.
  const creditNoteAllocationResult = await db
    .select({
      total: sql`COALESCE(SUM(${creditNoteAllocations.allocatedAmount}), 0)`,
    })
    .from(creditNoteAllocations)
    .innerJoin(
      creditNotes,
      eq(creditNotes.id, creditNoteAllocations.creditNoteId),
    )
    .where(
      and(
        eq(creditNoteAllocations.invoiceId, id),
        eq(creditNotes.companyId, invoice.companyId),
        eq(creditNotes.clientId, invoice.clientId),
        isNull(creditNoteAllocations.deletedAt),
        isNull(creditNotes.deletedAt),
        sql`${creditNotes.status} NOT IN ('draft', 'void')`,
      ),
    );
  const creditNoteAllocatedAmount = Number(
    creditNoteAllocationResult[0]?.total || 0,
  );

  const tdsDeducted = Number(
    invoice.tdsDeductedAmount !== null &&
      invoice.tdsDeductedAmount !== undefined &&
      Number(invoice.tdsDeductedAmount) > 0
      ? invoice.tdsDeductedAmount
      : invoice.tdsAmount || 0,
  );
  const isTdsVerified = Boolean(invoice.isTdsVerified);
  const verifiedTds = isTdsVerified ? tdsDeducted : 0;
  const pendingTds = !isTdsVerified ? tdsDeducted : 0;

  const grossInvoiceAmount = Number(invoice.invoiceAmount || 0);
  const deductions =
    Number(invoice.deductionAmount || 0) + Number(invoice.otherCharges || 0);
  const netBilled = Math.max(0, grossInvoiceAmount - deductions);
  const adjustedNetBilled = Math.max(
    0,
    Number((netBilled - creditNoteAllocatedAmount).toFixed(2)),
  );

  const paymentSummary = calculateInvoiceStatus({
    netPayable: adjustedNetBilled,
    paid: totalPaid,
    verifiedTds,
    dueDate: invoice.dueDate,
  });

  // =====================================
  // RETURN
  // =====================================

  return {
    ...invoice,
    awbCount,
    tdsDeducted,
    isTdsVerified,
    verifiedTds,
    pendingTds,
    creditNoteAllocatedAmount,
    ...paymentSummary,
  };
}

// =====================================
// AWBS
// =====================================

export async function getInvoiceAwbs(invoiceId) {
  return await db
    .select()
    .from(invoiceAwbs)
    .where(
      and(eq(invoiceAwbs.invoiceId, invoiceId), isNull(invoiceAwbs.deletedAt)),
    )
    .orderBy(desc(invoiceAwbs.id));
}

// =====================================
// PAYMENTS
// =====================================

export async function getInvoicePayments(invoiceId) {
  return await db
    .select({
      id: payments.id,
      amount: payments.amount,
      paymentDate: payments.paymentDate,
      method: payments.method,
      receiptNumber: payments.receiptNumber,
      reference: payments.reference,
      notes: payments.notes,
    })
    .from(paymentAllocations)

    .leftJoin(payments, eq(payments.id, paymentAllocations.paymentId))

    .where(
      and(
        eq(paymentAllocations.invoiceId, invoiceId),
        isNull(paymentAllocations.deletedAt),
      ),
    )

    .orderBy(desc(payments.paymentDate));
}

// =====================================
// FOLLOWUPS
// =====================================

export async function getInvoiceFollowups(invoiceId) {
  return await db
    .select({
      id: followups.id,
      clientId: followups.clientId,
      note: followups.note,
      followupDate: followups.followupDate,
      nextFollowupDate: followups.nextFollowupDate,
      createdAt: followups.createdAt,
    })
    .from(followupInvoices)
    .innerJoin(followups, eq(followupInvoices.followupId, followups.id))
    .where(
      and(
        eq(followupInvoices.invoiceId, Number(invoiceId)),
        isNull(followups.deletedAt),
      ),
    )
    .orderBy(desc(followups.createdAt));
}

// =====================================
// ACTIVITIES
// =====================================

export async function getInvoiceActivities(invoiceId) {
  const paymentActivities = await getInvoicePayments(invoiceId);
  const followupActivities = await getInvoiceFollowups(invoiceId);

  const notificationActivities = await db
    .select({
      id: notificationLogs.id,
      channel: notificationLogs.channel,
      recipient: notificationLogs.recipient,
      subject: notificationLogs.subject,
      status: notificationLogs.status,
      sentAt: notificationLogs.sentAt,
      createdAt: notificationLogs.createdAt,
    })
    .from(notificationLogs)
    .where(eq(notificationLogs.invoiceId, Number(invoiceId)))
    .orderBy(desc(notificationLogs.sentAt));

  return [
    ...paymentActivities.map((item) => ({
      type: "payment",
      message: `Payment received: ${formatCurrency(item.amount)}`,
      createdAt: item.paymentDate,
    })),

    ...followupActivities.map((item) => ({
      type: "followup",
      message: item.note,
      createdAt: item.createdAt,
    })),

    ...notificationActivities.map((item) => ({
      type: "reminder",
      message: `Reminder sent (${item.channel}) to ${item.recipient}: ${item.subject || "Payment Notice"}`,
      createdAt: item.sentAt || item.createdAt,
    })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function addInvoiceAwb(invoiceId, formData) {
  const awbNumber = formData.get("awbNumber")?.trim();

  const shipmentDate = formData.get("shipmentDate")
    ? new Date(formData.get("shipmentDate"))
    : null;

  const origin = formData.get("origin")?.trim();
  const destination = formData.get("destination")?.trim();
  const remarks = formData.get("remarks")?.trim();
  const weight = formData.get("weight") ? String(formData.get("weight")) : null;
  const amount = formData.get("amount") ? String(formData.get("amount")) : null;

  if (!awbNumber) {
    return {
      error: "AWB number required",
    };
  }

  await db.insert(invoiceAwbs).values({
    invoiceId,
    awbNumber,
    shipmentDate,
    origin,
    destination,
    weight,
    amount,
    remarks,
  });

  revalidatePath(`/invoices/${invoiceId}`);

  return {
    success: true,
  };
}

export async function addInvoicePayment(invoiceId, formData) {
  // =====================================
  // FORM VALUES
  // =====================================

  const currentUser = await getCurrentUser();

  if (!currentUser?.user || !currentUser?.companyId) {
    return {
      error: "Unauthorized",
    };
  }

  const receiptNumber = formData.get("receiptNumber")?.trim();
  const method = formData.get("method");
  const reference = formData.get("reference")?.trim();
  const notes = formData.get("notes")?.trim();
  const paymentDate = formData.get("paymentDate")
    ? new Date(formData.get("paymentDate"))
    : new Date();

  const amount = parseFloat(formData.get("amount"));

  // =====================================
  // VALIDATION
  // =====================================

  if (!amount || amount <= 0) {
    return {
      error: "Payment amount required",
    };
  }

  // =====================================
  // GET INVOICE
  // =====================================

  const invoice = await db
    .select()
    .from(invoices)
    .where(eq(invoices.id, invoiceId))
    .limit(1);

  if (!invoice.length) {
    return {
      error: "Invoice not found",
    };
  }

  const invoiceData = invoice[0];

  const outstanding = Number(invoiceData.outstandingAmount);

  if (amount > outstanding) {
    return {
      error: `Payment amount cannot exceed the outstanding amount of ₹${outstanding.toLocaleString(
        "en-IN",
        {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        },
      )}`,
    };
  }
  // =====================================
  // CREATE PAYMENT
  // =====================================

  try {
    let paymentId;
    await db.transaction(async (tx) => {
      const insertedPayment = await tx
        .insert(payments)
        .values({
          companyId: currentUser.companyId,
          invoiceId,
          clientId: invoiceData.clientId,
          subClientId: invoiceData.subClientId || null,
          amount: String(amount),
          paymentDate,
          receiptNumber,
          method,
          reference,
          notes,
        })
        .returning({
          id: payments.id,
        });

      paymentId = insertedPayment[0].id;

      await tx.insert(paymentAllocations).values({
        paymentId,
        invoiceId,
        allocatedAmount: String(amount),
      });
    });

    // transaction committed

    await updateInvoiceFinancials(invoiceId);

    await processPaymentEvents(invoiceId, paymentId);
  } catch (err) {
    console.error(err);
    throw err;
  }

  // =====================================
  // UPDATE INVOICE STATUS
  // =====================================

  // =====================================
  // REFRESH PAGE
  // =====================================

  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath(`/clients/${invoiceData.clientId}`);

  return {
    success: true,
  };
}

export async function addInvoiceFollowup(invoiceId, formData) {
  // =====================================
  // FORM VALUES
  // =====================================

  const currentUser = await getCurrentUser();

  if (!currentUser?.user || !currentUser?.companyId) {
    return {
      error: "Unauthorized",
    };
  }

  const note = formData.get("note")?.trim();

  const followupDate = formData.get("followupDate")
    ? new Date(formData.get("followupDate"))
    : null;

  const nextFollowupDate = formData.get("nextFollowupDate")
    ? new Date(formData.get("nextFollowupDate"))
    : null;

  // =====================================
  // VALIDATION
  // =====================================

  if (!note) {
    return {
      error: "Followup note required",
    };
  }

  // =====================================
  // INSERT
  // =====================================

  try {
    await db.insert(followups).values({
      companyId: currentUser.companyId,
      invoiceId,
      note,
      followupDate,
      nextFollowupDate,
    });
  } catch (err) {
    console.error(err);
    throw err;
  }

  // =====================================
  // REFRESH
  // =====================================

  revalidatePath(`/invoices/${invoiceId}`);

  return {
    success: true,
  };
}
