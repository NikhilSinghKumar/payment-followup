export const dynamic = "force-dynamic";

import Link from "next/link";
import { FileText } from "lucide-react";
import { db } from "@/db";
import {
  clients,
  invoices,
  invoiceAwbs,
  payments,
  paymentAllocations,
} from "@/db/schema";
import { getClientById } from "@/app/actions/client";
import { enrichInvoices } from "@/lib/invoice-summary";
import { fetchClientFinancialSummary } from "@/lib/client-summary";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import ClientTabs from "@/app/components/client/clientTabs";
// import ClientOverviewTab from "@/app/components/client/tabs/clientOverviewTab";
import ClientSubClientsTab from "@/app/components/client/tabs/clientSubClientsTab";
import ClientInvoicesTab from "@/app/components/client/tabs/clientInvoicesTab";
import ClientLocationsTab from "@/app/components/client/tabs/clientLocationsTab";
import ClientContactsTab from "@/app/components/client/tabs/clientContactsTab";
import ClientPaymentsTab from "@/app/components/client/tabs/clientPaymentsTab";
import ClientFollowupsTab from "@/app/components/client/tabs/clientFollowupsTab";
import ExportInvoices from "@/app/components/invoice/ExportInvoices";
import SendClientReminderModal from "@/app/components/reminder/SendClientReminderModal";
import OpeningBalanceModal from "@/app/components/client/OpeningBalanceModal";
import { getOpeningBalanceByClientId } from "@/app/actions/openingBalance";
import { formatCurrency } from "@/lib/formatCurrency";
import { getClientLocationsByClientId } from "@/app/actions/clientLocations";
import { getClientContactsByClientId } from "@/app/actions/clientContacts";
import { getSubClientsByClientId } from "@/app/actions/sub-client";
import { getFollowupsByClient } from "@/app/actions/followup";
import { getPaymentsByClient } from "@/app/actions/payment";

export default async function ClientDetailPage({ params, searchParams }) {
  const { id } = await params;

  const resolvedSearchParams = await searchParams;

  const clientId = Number(id);
  const contacts = await getClientContactsByClientId(clientId);

  const activeTab = resolvedSearchParams?.tab || "invoices";

  let clientFollowups = [];
  let clientPayments = [];

  if (activeTab === "followups") {
    clientFollowups = await getFollowupsByClient(clientId);
  }

  if (activeTab === "payments") {
    clientPayments = await getPaymentsByClient(clientId);
  }

  const clientLocations = await getClientLocationsByClientId(clientId);
  const subClients = await getSubClientsByClientId(clientId);
  const openingBalanceRecord = await getOpeningBalanceByClientId(clientId);

  if (isNaN(clientId)) {
    return <div className="p-6 text-red-500">Invalid client ID</div>;
  }

  // =====================================
  // CLIENT
  // =====================================

  const client = await getClientById(clientId);

  if (!client) {
    return <div className="p-6 text-sm text-red-500">Client not found</div>;
  }

  // =====================================
  // INVOICE & FINANCIAL SUMMARY
  // =====================================
  const {
    totalInvoices,
    totalAmount,
    totalOutstanding,
    overdueInvoices,
    totalNetPayable,
    totalAllocated,
    paymentsReceived,
    totalVerifiedTds,
    totalPendingTds,
    totalTds,
    totalAllocatedCreditNotes,
    totalCreditNotesIssued,
    totalUnallocatedCreditNotes,
    onAccountAmount,
    netOutstanding,
    creditBalance,
    normalizedInvoices: normalizedInvoiceData,
  } = await fetchClientFinancialSummary(clientId);

  return (
    <div className="bg-zinc-50">
      {/* ===================================== */}
      {/* PAGE WRAPPER */}
      {/* ===================================== */}

      <div className="mx-auto max-w-7xl p-2 space-y-4">
        {/* ===================================== */}
        {/* HEADER */}
        {/* ===================================== */}

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            {/* LEFT */}
            <div>
              <div className="flex items-center gap-3">
                <div>
                  <h1 className="text-2xl font-semibold text-zinc-800">
                    {client.companyName}
                  </h1>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
                    <span>{client.companyCode}</span>

                    {client.gstNumber && (
                      <>
                        <span className="text-pink-500 text-md">•</span>
                        <span>{client.gstNumber}</span>
                      </>
                    )}

                    {client.tdsApplicable && (
                      <>
                        <span className="text-pink-500 text-md">•</span>
                        <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200/60">
                          TDS {Number(client.tdsRate || 2.0)}%
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-600">
                  {totalInvoices} Total Invoices
                </span>
                <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">
                  {overdueInvoices} Overdue
                </span>
              </div>

              {client.address && (
                <p className="mt-3 max-w-2xl text-sm text-zinc-500">
                  {client.address}
                </p>
              )}
            </div>

            {/* RIGHT ACTIONS */}
            <div className="flex flex-wrap items-center gap-2">
              <OpeningBalanceModal
                clientId={client.id}
                clientName={client.companyName}
                existingOpeningBalance={openingBalanceRecord}
              />
              <SendClientReminderModal
                clientId={client.id}
                clientName={client.companyName}
              />
              <a
                href={`/api/client-ledger-pdf?clientId=${client.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:border-emerald-500 hover:bg-emerald-50/40 hover:text-emerald-700"
                title="Download or view Ledger Account Statement PDF"
              >
                <FileText className="h-3.5 w-3.5 text-emerald-600" />
                <span>Ledger Statement</span>
              </a>
              <Link
                href={`/clients/${client.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 shadow-2xs transition hover:bg-zinc-50"
              >
                <span>Edit Client</span>
              </Link>
            </div>
          </div>
        </div>

        {/* ===================================== */}
        {/* FINANCIAL SUMMARY CARDS */}
        {/* ===================================== */}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {/* Invoice Amount */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Invoice Amount"
            >
              Invoice Amount
            </p>
            <h2
              className="mt-1 truncate text-base font-bold text-zinc-800"
              title={formatCurrency(totalAmount)}
            >
              {formatCurrency(totalAmount)}
            </h2>
          </div>

          {/* Net Receivable */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Net Receivable"
            >
              Net Receivable
            </p>
            <h2
              className="mt-1 truncate text-base font-bold text-blue-600"
              title={formatCurrency(totalNetPayable)}
            >
              {formatCurrency(totalNetPayable)}
            </h2>
          </div>

          {/* Payments Received */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Payments Received"
            >
              Received
            </p>
            <h2
              className="mt-1 truncate text-base font-bold text-emerald-600"
              title={formatCurrency(paymentsReceived)}
            >
              {formatCurrency(paymentsReceived)}
            </h2>
          </div>

          {/* Outstanding */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Client Net Outstanding"
            >
              Outstanding
            </p>
            <h2
              className={`mt-1 truncate text-base font-bold ${netOutstanding > 0 ? "text-orange-600" : "text-emerald-600"}`}
              title={formatCurrency(netOutstanding)}
            >
              {formatCurrency(netOutstanding)}
            </h2>
          </div>

          {/* TDS Summary */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              TDS Summary
            </p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">Verified</span>
                <span className="truncate text-sm font-bold text-emerald-700">
                  {formatCurrency(totalVerifiedTds || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">Pending</span>
                <span className="truncate text-sm font-bold text-amber-600">
                  {formatCurrency(totalPendingTds || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-1.5">
                <span className="text-[11px] font-medium text-zinc-600">
                  Total TDS
                </span>
                <span className="truncate text-sm font-bold text-zinc-800">
                  {formatCurrency(totalTds || 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Credit Notes Issued */}
          <div className="min-w-0 rounded-xl border border-violet-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Credit Notes Issued"
            >
              Credit Notes Issued
            </p>
            <h2
              className="mt-1 truncate text-base font-bold text-violet-700"
              title={formatCurrency(totalCreditNotesIssued || 0)}
            >
              {formatCurrency(totalCreditNotesIssued || 0)}
            </h2>
            <div className="mt-2 space-y-1 border-t border-zinc-100 pt-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">Allocated</span>
                <span className="truncate text-xs font-semibold text-zinc-700">
                  {formatCurrency(totalAllocatedCreditNotes || 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-500">Unallocated</span>
                <span className="truncate text-xs font-semibold text-zinc-700">
                  {formatCurrency(totalUnallocatedCreditNotes || 0)}
                </span>
              </div>
            </div>
          </div>

          {/* Credit Balance */}
          <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 shadow-2xs">
            <p
              className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500"
              title="Credit Balance"
            >
              Credit Balance
            </p>
            <h2
              className={`mt-1 truncate text-base font-bold ${creditBalance > 0 ? "text-violet-600" : "text-zinc-500"}`}
              title={formatCurrency(creditBalance)}
            >
              {formatCurrency(creditBalance)}
            </h2>
          </div>
        </div>

        <ClientTabs
          clientId={clientId}
          activeTab={activeTab}
          rightContent={
            activeTab === "invoices" ? (
              <ExportInvoices clientId={clientId} />
            ) : null
          }
        />

        {/* ===================================== */}
        {/* TAB CONTENT */}
        {/* ===================================== */}

        {activeTab === "sub-clients" && (
          <ClientSubClientsTab
            client={client}
            clientId={clientId}
            subClients={subClients}
          />
        )}

        {activeTab === "invoices" && (
          <ClientInvoicesTab
            clientId={clientId}
            invoices={normalizedInvoiceData}
          />
        )}

        {activeTab === "locations" && (
          <ClientLocationsTab clientId={clientId} locations={clientLocations} />
        )}

        {activeTab === "contacts" && (
          <ClientContactsTab clientId={clientId} contacts={contacts} />
        )}

        {activeTab === "payments" && (
          <ClientPaymentsTab clientId={clientId} payments={clientPayments} />
        )}

        {activeTab === "followups" && (
          <ClientFollowupsTab clientId={clientId} followups={clientFollowups} />
        )}
      </div>
    </div>
  );
}
