"use client";

import { useActionState, useState } from "react";
import { Ban } from "lucide-react";
import { voidCreditNote } from "@/app/actions/creditNote";

const INITIAL_STATE = { success: false, message: null };

export default function CreditNoteActions({ creditNoteId, status }) {
  const [voidState, voidAction, voidPending] = useActionState(
    voidCreditNote,
    INITIAL_STATE,
  );
  const [showVoid, setShowVoid] = useState(false);

  if (status === "void") return null;

  return (
    <div className="space-y-3">
      {voidState.message && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-sm ${voidState.success ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}
        >
          {voidState.message}
        </div>
      )}
      <div className="rounded-xl border border-rose-100 bg-rose-50/70 p-4">
        {!showVoid ? (
          <button
            type="button"
            onClick={() => setShowVoid(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Ban size={15} /> Void Credit Note
          </button>
        ) : (
          <form action={voidAction} className="space-y-3">
            <input type="hidden" name="creditNoteId" value={creditNoteId} />
            <label
              htmlFor="voidReason"
              className="block text-sm font-semibold text-rose-900"
            >
              Reason for voiding <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="voidReason"
              name="voidReason"
              required
              maxLength={1000}
              rows={3}
              placeholder="Explain why this credit note is being voided"
              className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-rose-300"
            />
            <p className="text-xs leading-5 text-rose-800">
              Voiding is recorded with a reason and removes this credit note
              from receivable calculations. It does not delete the historical
              record.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={voidPending}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {voidPending ? "Voiding…" : "Confirm Void"}
              </button>
              <button
                type="button"
                onClick={() => setShowVoid(false)}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-600 hover:bg-zinc-50"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
