import Link from "next/link";
import DownloadInvoiceSample from "../../invoice/DownloadInvoiceSample";
import ImportInvoices from "../../invoice/ImportInvoices";
import ExportInvoices from "../../invoice/ExportInvoices";
import { formatCurrency } from "@/lib/formatCurrency";
import { formatDateDisplay } from "@/lib/date-parser";

export default function ClientInvoicesTab({ clientId, invoices = [] }) {
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto [scrollbar-width:thin]">
          <table className="w-full min-w-[860px] table-auto border-collapse">
            {/* TABLE HEADER */}
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-100 text-left text-xs font-semibold uppercase tracking-wide text-zinc-600">
                <th className="px-4 py-3">Invoice</th>
                <th className="whitespace-nowrap px-3 py-3">FY</th>
                <th className="whitespace-nowrap px-3 py-3 text-right">
                  Invoice Amount
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-right">
                  Net Payable
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-right">Paid</th>
                <th className="whitespace-nowrap px-3 py-3 text-right">
                  Credit Note
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-right">TDS</th>
                <th className="whitespace-nowrap px-3 py-3 text-right">
                  Outstanding
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-right">
                  Due Date
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-center">
                  Status
                </th>
              </tr>
            </thead>

            {/* TABLE BODY */}
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="p-10 text-center text-sm text-zinc-500"
                  >
                    No invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((invoice) => {
                  const isOpening =
                    Boolean(invoice.isOpeningBalance) ||
                    String(invoice.invoiceNumber || "")
                      .toUpperCase()
                      .startsWith("OPENING");
                  // Use the normalized outstanding calculated by enrichInvoices.
                  // The database outstandingAmount may be stale because credit note
                  // allocations are applied at read time in this stage.
                  const outstanding = Number(
                    invoice.due ??
                      invoice.totalOutstanding ??
                      invoice.outstandingAmount ??
                      0,
                  );
                  const tdsVal = isOpening
                    ? 0
                    : Number(
                        invoice.tdsDeducted ||
                          invoice.tdsDeductedAmount ||
                          invoice.tdsAmount ||
                          0,
                      );
                  const isVerified =
                    !isOpening && Boolean(invoice.isTdsVerified);

                  return (
                    <tr
                      key={invoice.id}
                      className="cursor-pointer border-b border-zinc-100 text-sm transition hover:bg-blue-50/40"
                    >
                      {/* Invoice */}
                      <td className="px-4 py-3">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="flex items-center gap-2 font-medium text-zinc-800"
                        >
                          <span>{invoice.invoiceNumber}</span>
                          {invoice.isOpeningBalance && (
                            <span className="inline-flex items-center rounded-md bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                              Opening Bal
                            </span>
                          )}
                        </Link>
                      </td>

                      {/* FY */}
                      <td className="whitespace-nowrap px-3 py-3 text-zinc-600">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {invoice.financialYear}
                        </Link>
                      </td>

                      {/* Invoice Amount */}
                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-zinc-800">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {formatCurrency(invoice.invoiceAmount)}
                        </Link>
                      </td>

                      {/* Net Payable */}
                      <td className="whitespace-nowrap px-3 py-3 text-right font-medium text-zinc-800">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {formatCurrency(invoice.netPayableAmount)}
                        </Link>
                      </td>

                      {/* Paid */}
                      <td className="whitespace-nowrap px-3 py-3 text-right text-emerald-600">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {formatCurrency(invoice.paidAmount || 0)}
                        </Link>
                      </td>

                      {/* Credit Note Allocated */}
                      <td className="whitespace-nowrap px-3 py-3 text-right text-violet-700">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {formatCurrency(
                            invoice.creditNoteAllocatedAmount || 0,
                          )}
                        </Link>
                      </td>

                      {/* TDS */}
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {tdsVal > 0 ? (
                            <div className="flex flex-col items-end">
                              <span className="font-medium text-zinc-800">
                                {formatCurrency(tdsVal)}
                              </span>
                              <span
                                className={`inline-block rounded px-1.5 py-0.2 text-[9px] font-bold ${
                                  isVerified
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {isVerified ? "Verified" : "Pending"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-zinc-400 text-xs">—</span>
                          )}
                        </Link>
                      </td>

                      {/* Outstanding */}
                      <td
                        className={`whitespace-nowrap px-3 py-3 text-right font-medium ${
                          outstanding > 0
                            ? "text-orange-600"
                            : "text-emerald-600"
                        }`}
                      >
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          {formatCurrency(outstanding)}
                        </Link>
                      </td>

                      {/* Due Date */}
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          <div>{formatDateDisplay(invoice.dueDate)}</div>

                          {invoice.dueDaysText && (
                            <div
                              className={`text-xs ${
                                invoice.isOverdue
                                  ? "text-red-600"
                                  : "text-zinc-500"
                              }`}
                            >
                              {invoice.dueDaysText}
                            </div>
                          )}
                        </Link>
                      </td>

                      {/* Status */}
                      <td className="whitespace-nowrap px-4 py-3 text-center">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="block"
                        >
                          <span
                            className={`inline-block rounded-full px-2 py-1 text-xs font-medium ${
                              invoice.status === "paid"
                                ? "bg-emerald-100 text-emerald-700"
                                : invoice.status === "partial"
                                  ? "bg-orange-100 text-orange-700"
                                  : invoice.status === "overdue"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {invoice.status.charAt(0).toUpperCase() +
                              invoice.status.slice(1)}
                          </span>
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
