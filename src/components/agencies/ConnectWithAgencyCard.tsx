import type { JoinCodeState } from "@/hooks/useJoinCodePreview";

const PRIVACY = "Your personal jobs, expenses, CEUs and glossary stay private and are never shared with the agency.";
const SAYS = {
  revoked: "You were removed from this agency earlier. Sending a request asks them again.",
  pending: "You already have a request waiting for approval.",
  approved: "You are already connected to this agency.",
  rejected: "This agency declined your earlier request. Contact the agency if this is a mistake.",
} as const;
const BUTTON = "h-[52px] whitespace-nowrap rounded-full bg-[var(--forest)] px-8 text-[15px] font-medium text-white transition-colors hover:bg-[#0a2e27] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500";

interface Props {
  state: JoinCodeState;
  setCode: (code: string) => void;
  check: () => Promise<void>;
  sendRequest: () => Promise<void>;
}

/** Type an agency's join code, check which agency it is, then send the request. Sending is only offered once a check has named the agency. */
export function ConnectWithAgencyCard({ state, setCode, check, sendRequest }: Props) {
  const { code, checking, preview, error, sent } = state;
  const canSend = preview !== null && (preview.status === "new" || preview.status === "revoked");
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 md:p-8">
      <h2 className="mb-6 text-[19px] font-semibold text-[var(--ink)]">Connect with an agency</h2>
      <form onSubmit={(e) => { e.preventDefault(); if (!preview) void check(); }} className="mb-6 space-y-2">
        <label htmlFor="agency-join-code" className="text-[13px] font-medium text-[var(--sage)]">Agency join code</label>
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <input
            id="agency-join-code"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter your join code"
            autoComplete="off"
            className="w-full rounded-full border border-neutral-200/50 bg-[#F3F2EE] px-6 py-3.5 text-[15px] text-slate-700 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.3)] sm:w-[320px]"
          />
          {!preview && <button type="submit" disabled={!code.trim() || checking} className={BUTTON}>{checking ? "Checking..." : "Check code"}</button>}
          {canSend && <button type="button" onClick={() => void sendRequest()} disabled={checking} className={BUTTON}>{checking ? "Sending..." : "Send request"}</button>}
        </div>
        {preview && (
          <div data-agency-preview="" className="mt-3 space-y-1 rounded-xl border border-gray-200 bg-[#F3F2EE] px-4 py-3">
            <p className="text-[15px] font-semibold text-[var(--ink)]">{preview.agencyName}</p>
            {preview.status === "new" || preview.status === "revoked" ? (
              <>
                {preview.status === "revoked" && <p className="text-[13px] text-[var(--sage)]">{SAYS.revoked}</p>}
                <p className="text-[13px] text-[var(--sage)]">{PRIVACY}</p>
              </>
            ) : (
              <p className="text-[13px] text-[var(--sage)]">{SAYS[preview.status]}</p>
            )}
          </div>
        )}
        {error && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] font-medium text-[#C23B22]">{error}</p>}
        {sent && <p role="status" className="mt-2 text-sm text-emerald-600">Request sent. The agency will review it.</p>}
      </form>
      <p className="max-w-3xl text-[13px] text-[var(--sage)]">
        Ask the agency for their code. Joining one is optional. Sending a request does not give you access: the agency decides. Until they approve, you cannot see their appointments, clients or roster.
      </p>
    </div>
  );
}
