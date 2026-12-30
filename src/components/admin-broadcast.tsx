"use client";

import { useCallback, useRef, useState } from "react";
import { btnDanger, btnNavy, btnPrimary, btnSecondary, cardClass, fieldClass, labelClass } from "@/components/ui";
import { CHRISTMAS_2026_BODY, CHRISTMAS_2026_SUBJECT } from "@/lib/broadcast/template";
import {
  NEW_YEAR_2027_BODY,
  NEW_YEAR_2027_SCHEDULED_FOR,
  NEW_YEAR_2027_SUBJECT,
  TEMPLATE_NEW_YEAR_2027,
  TEMPLATE_PLAIN,
} from "@/lib/broadcast/rich-templates";
import { describeScheduledFor } from "@/lib/broadcast/schedule";

type Summary = {
  id: string;
  subject: string;
  status: string;
  total: number;
  sent: number;
  failed: number;
  skipped?: number;
  pending: number;
  inFlight: number;
  unconfirmed: number;
  createdByEmail: string;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  templateKey: string;
  scheduledFor: string | null;
  canceledAt: string | null;
};

type Detail = Summary & {
  bodyText: string;
  failures: { email: string; name: string; error: string }[];
  unconfirmedRows: { email: string; name: string; claimedAt: string | null }[];
  skippedRows?: { email: string; name: string; error: string }[];
};

export type BroadcastOverview = {
  eligible: number;
  scanned: number;
  excluded: number;
  excludedByReason: Record<string, number>;
  campaigns: Summary[];
  scheduled: Summary[];
};

const REASON_LABELS: Record<string, string> = {
  suspended: "suspended",
  "broadcast opt-out": "unsubscribed from broadcasts",
  "follow digest opt-out": "opted out of the follow digest",
  "visibility email opt-out": "opted out of visibility emails",
  "empty email": "no email",
  "internal/test domain": "internal or test address",
  "bad/typo domain": "bad or mistyped domain",
  "invalid syntax": "invalid email",
  duplicate: "duplicate email",
};

async function readJson<T>(response: Response): Promise<T & { error?: string }> {
  try {
    return (await response.json()) as T & { error?: string };
  } catch {
    return { error: `Request failed (${response.status}).` } as T & { error?: string };
  }
}

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/** "Fri, 1 Jan 2027, 07:00 CET · 09:00 EAT · 06:00 UTC" */
function scheduledWhen(iso: string | null): string {
  if (!iso) return "";
  const parts = describeScheduledFor(new Date(iso));
  return `${parts.cet} · ${parts.eat.replace(/^.*?, (\d{4}), /, "")} · ${parts.utc.replace(/^.*?, (\d{4}), /, "")}`;
}

/** datetime-local value (browser local time) for an instant. */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusLabel(c: Summary): string {
  if (c.status === "SCHEDULED") return "Scheduled";
  if (c.status === "CANCELED") return "Canceled";
  if (c.status === "READY") return "Not started";
  if (c.pending > 0 || c.inFlight > 0) return "Sending";
  if (c.unconfirmed > 0) return "Needs a check";
  if (c.failed > 0) return "Finished with failures";
  return "Finished";
}

export function AdminBroadcast({ adminEmail, initialOverview }: { adminEmail: string; initialOverview: BroadcastOverview }) {
  const [subject, setSubject] = useState(CHRISTMAS_2026_SUBJECT);
  const [bodyText, setBodyText] = useState(CHRISTMAS_2026_BODY);
  const [templateKey, setTemplateKey] = useState<string>(TEMPLATE_PLAIN);
  const [sendMode, setSendMode] = useState<"now" | "later">("now");
  const [scheduleInput, setScheduleInput] = useState("");
  const [cancelingId, setCancelingId] = useState("");
  const rich = templateKey === TEMPLATE_NEW_YEAR_2027;
  const scheduledAt = sendMode === "later" && scheduleInput ? new Date(scheduleInput) : null;
  const scheduledValid = scheduledAt !== null && !Number.isNaN(scheduledAt.getTime());
  const [testTo, setTestTo] = useState(adminEmail);
  const [overview, setOverview] = useState<BroadcastOverview | null>(initialOverview);
  const [countError, setCountError] = useState("");
  const [loadingCount, setLoadingCount] = useState(false);
  const [testState, setTestState] = useState<{ busy: boolean; message: string; ok: boolean }>({ busy: false, message: "", ok: false });
  const [confirming, setConfirming] = useState(false);
  const [active, setActive] = useState<Detail | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  const stopRef = useRef(false);
  const clientKeyRef = useRef<string>("");

  const refreshOverview = useCallback(async () => {
    setLoadingCount(true);
    setCountError("");
    try {
      const response = await fetch("/api/admin/broadcast", { cache: "no-store" });
      const data = await readJson<BroadcastOverview>(response);
      if (!response.ok) throw new Error(data.error || `Could not load recipients (${response.status}).`);
      setOverview(data);
    } catch (error) {
      setCountError(error instanceof Error ? error.message : "Could not load recipients.");
    } finally {
      setLoadingCount(false);
    }
  }, []);

  async function loadCampaign(id: string): Promise<Detail | null> {
    const response = await fetch(`/api/admin/broadcast/${id}`, { cache: "no-store" });
    const data = await readJson<{ campaign: Detail }>(response);
    if (!response.ok) {
      setNotice(data.error || "Could not load the campaign.");
      return null;
    }
    setActive(data.campaign);
    return data.campaign;
  }

  async function sendTest() {
    setTestState({ busy: true, message: "", ok: false });
    try {
      const response = await fetch("/api/admin/broadcast/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, bodyText, to: testTo, templateKey }),
      });
      const data = await readJson<{ result: string; to: string; status: number | null; problems: string[]; body: string }>(response);
      if (!response.ok) throw new Error(data.error || `Test failed (${response.status}).`);
      if (data.result === "sent") {
        setTestState({ busy: false, ok: true, message: `Test sent to ${data.to}. Check that inbox.` });
      } else {
        const why = data.problems?.length ? data.problems.join("; ") : data.body || `HTTP ${data.status ?? "no response"}`;
        setTestState({ busy: false, ok: false, message: `Test not sent (${data.result}): ${why}` });
      }
    } catch (error) {
      setTestState({ busy: false, ok: false, message: error instanceof Error ? error.message : "Test failed." });
    }
  }

  /** Keeps asking for the next batch until nothing is pending, or the admin pauses, or a request fails. */
  const runBatches = useCallback(async (id: string) => {
    stopRef.current = false;
    setRunning(true);
    setNotice("");
    try {
      for (;;) {
        if (stopRef.current) {
          setNotice("Paused. Press Resume to continue with the remaining recipients.");
          break;
        }
        const response = await fetch(`/api/admin/broadcast/${id}/send-batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await readJson<{ campaign: Detail; processed: number; blocked?: string }>(response);
        if (!response.ok) {
          setNotice(`${data.error || `Batch failed (${response.status}).`} Nothing already sent will be sent again. Press Resume to continue.`);
          await loadCampaign(id);
          break;
        }
        setActive(data.campaign);
        if (data.blocked) {
          setNotice(data.blocked);
          break;
        }
        if (data.campaign.pending === 0) {
          if (data.campaign.inFlight > 0) {
            setNotice("Another batch is still finishing. Refresh progress in a moment.");
          }
          break;
        }
        if (data.processed === 0) {
          setNotice("No recipients were picked up in the last batch. Refresh progress, then Resume.");
          break;
        }
      }
    } catch {
      setNotice("The connection dropped. Nothing already sent will be sent again. Press Resume to continue.");
      await loadCampaign(id);
    } finally {
      setRunning(false);
      void refreshOverview();
    }
  }, [refreshOverview]);

  async function startCampaign() {
    if (!overview) return;
    setConfirming(false);
    setNotice("");
    if (!clientKeyRef.current) clientKeyRef.current = crypto.randomUUID();
    try {
      const response = await fetch("/api/admin/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          bodyText,
          expectedCount: overview.eligible,
          clientKey: clientKeyRef.current,
          templateKey,
          scheduledFor: sendMode === "later" && scheduledValid ? scheduledAt.toISOString() : null,
        }),
      });
      const data = await readJson<{ campaign: Summary }>(response);
      if (!response.ok) {
        setNotice(data.error || `Could not start (${response.status}).`);
        void refreshOverview();
        return;
      }
      clientKeyRef.current = "";
      if (data.campaign.status === "SCHEDULED") {
        setNotice(
          `"${data.campaign.subject}" is scheduled for ${scheduledWhen(data.campaign.scheduledFor)} and will be sent automatically. You can cancel it under Scheduled broadcasts until it starts.`,
        );
        void refreshOverview();
        return;
      }
      await loadCampaign(data.campaign.id);
      await runBatches(data.campaign.id);
    } catch {
      setNotice("Could not start the broadcast. Check Recent broadcasts before trying again.");
    }
  }

  async function retryAction(action: "retry-failed" | "unconfirmed-sent" | "unconfirmed-retry") {
    if (!active) return;
    const response = await fetch(`/api/admin/broadcast/${active.id}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await readJson<{ campaign: Detail; changed: number }>(response);
    if (!response.ok) {
      setNotice(data.error || "Could not update the campaign.");
      return;
    }
    setActive(data.campaign);
    setNotice(
      action === "unconfirmed-sent"
        ? `Marked ${data.changed} as sent.`
        : `${data.changed} moved back to waiting. Press Resume to send them.`,
    );
    void refreshOverview();
  }

  async function cancelScheduled(id: string) {
    setCancelingId(id);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/broadcast/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await readJson<{ campaign: Detail }>(response);
      if (!response.ok) setNotice(data.error || `Could not cancel (${response.status}).`);
      else setNotice(`"${data.campaign.subject}" was canceled. It will not be sent.`);
    } catch {
      setNotice("Could not cancel. Refresh the page to see the current status.");
    } finally {
      setCancelingId("");
      void refreshOverview();
    }
  }

  const eligible = overview?.eligible ?? 0;
  const done = active ? active.sent + active.failed + (active.skipped ?? 0) : 0;
  const percent = active && active.total > 0 ? Math.round((done / active.total) * 100) : 0;
  const unfinished = overview?.campaigns.find(
    (c) =>
      c.status !== "SCHEDULED" &&
      c.status !== "CANCELED" &&
      (c.pending > 0 || c.inFlight > 0 || c.unconfirmed > 0 || c.status === "READY"),
  );
  const scheduledList = overview?.scheduled ?? [];

  return (
    <div className="grid gap-8">
      <section className={`${cardClass} grid gap-4 p-4 sm:p-5`} aria-labelledby="broadcast-recipients">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="broadcast-recipients" className="font-serif text-xl">Recipients</h3>
          <button type="button" className={btnSecondary} onClick={() => void refreshOverview()} disabled={loadingCount}>
            {loadingCount ? "Refreshing…" : "Refresh count"}
          </button>
        </div>
        {countError ? <p className="text-sm text-danger" role="alert">{countError}</p> : null}
        {overview ? (
          <>
            <p className="text-3xl font-semibold text-navy" data-broadcast-count>
              {eligible.toLocaleString("en-GB")} <span className="text-base font-normal text-ink/70">eligible recipients</span>
            </p>
            <p className="text-sm text-ink/70">
              Active accounts that have not opted out of emails, without internal addresses, bad or mistyped domains, invalid
              addresses, or duplicates. {overview.excluded.toLocaleString("en-GB")} of {overview.scanned.toLocaleString("en-GB")} accounts
              are left out.
            </p>
            {overview.excluded > 0 ? (
              <ul className="flex flex-wrap gap-2 text-xs text-ink/75">
                {Object.entries(overview.excludedByReason).map(([reason, count]) => (
                  <li key={reason} className="rounded-full border border-line bg-paper px-2.5 py-1">
                    {count} {REASON_LABELS[reason] ?? reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : !countError ? (
          <p className="text-sm text-ink/70">Counting recipients…</p>
        ) : null}
      </section>

      <section className={`${cardClass} grid gap-4 p-4 sm:p-5`} aria-labelledby="broadcast-message">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="broadcast-message" className="font-serif text-xl">Message</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setTemplateKey(TEMPLATE_PLAIN);
                setSubject("");
                setBodyText("");
              }}
            >
              Plain broadcast
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setTemplateKey(TEMPLATE_PLAIN);
                setSubject(CHRISTMAS_2026_SUBJECT);
                setBodyText(CHRISTMAS_2026_BODY);
              }}
            >
              Use Merry Christmas 2026 preset
            </button>
            <button
              type="button"
              className={rich ? btnNavy : btnSecondary}
              aria-pressed={rich}
              onClick={() => {
                setTemplateKey(TEMPLATE_NEW_YEAR_2027);
                setSubject(NEW_YEAR_2027_SUBJECT);
                setBodyText(NEW_YEAR_2027_BODY);
                setSendMode("later");
                setScheduleInput(toLocalInput(new Date(NEW_YEAR_2027_SCHEDULED_FOR)));
                setConfirming(false);
              }}
            >
              New Year 2027
            </button>
          </div>
        </div>
        {rich ? (
          <div className="grid gap-3 rounded-xl border border-gold/50 bg-cream p-3" data-broadcast-rich-preview>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-navy px-2.5 py-1 text-xs font-semibold text-cream">Rich layout: New Year 2027</span>
              <span className="text-sm text-ink/70">Hosted banner, highlight card, and &quot;Visit Your Shop on Rangach&quot; button.</span>
            </div>
            <p className="text-sm">
              <span className="text-ink/60">Preview text: </span>
              Erokamano for a wonderful 2026. Here&apos;s to a bright, prosperous 2027 for you, your shop, and your loved ones.
            </p>
            <iframe
              title="New Year 2027 email preview"
              src="/admin/broadcast/preview/new-year-2027"
              className="h-[720px] w-full rounded-lg border border-sand bg-white"
            />
            <p className="text-xs text-ink/70">
              Preview shown for &quot;Achieng&quot;. Each recipient sees their own name, or &quot;there&quot; when the name is blank.
              The plain-text version below is sent alongside the rich HTML.
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink/70">
            Layout: <strong>Plain</strong>. Choose <strong>New Year 2027</strong> for the rich banner layout.
          </p>
        )}
        <label className={labelClass}>
          Subject
          <input className={fieldClass} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
        </label>
        <label className={labelClass}>
          Body
          <textarea
            className={`${fieldClass} min-h-72 font-sans leading-relaxed`}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            readOnly={rich}
          />
        </label>
        <p className="text-sm text-ink/70">
          <code>{"{Name}"}</code> becomes the recipient&apos;s name, or &quot;there&quot; when the name is blank. Each person gets
          this plain text plus a matching Rangach-branded HTML version.
        </p>

        <div className="grid gap-2 rounded-xl border border-sand bg-paper p-3">
          <label className={labelClass}>
            Send a test to
            <input className={fieldClass} type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          </label>
          <div>
            <button type="button" className={btnNavy} onClick={() => void sendTest()} disabled={testState.busy}>
              {testState.busy ? "Sending test…" : "Send test to admin email"}
            </button>
          </div>
          {testState.message ? (
            <p className={`text-sm ${testState.ok ? "text-lake-dark" : "text-danger"}`} role="status">
              {testState.message}
            </p>
          ) : null}
        </div>
      </section>

      <section className={`${cardClass} grid gap-4 p-4 sm:p-5`} aria-labelledby="broadcast-send">
        <h3 id="broadcast-send" className="font-serif text-xl">Send</h3>
        <fieldset className="grid gap-3 rounded-xl border border-sand bg-paper p-3">
          <legend className="px-1 text-sm font-semibold">When to send</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="broadcast-send-mode"
                checked={sendMode === "now"}
                onChange={() => {
                  setSendMode("now");
                  setConfirming(false);
                }}
              />
              Send now
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="broadcast-send-mode"
                checked={sendMode === "later"}
                onChange={() => {
                  setSendMode("later");
                  setConfirming(false);
                }}
              />
              Schedule for later
            </label>
          </div>
          {sendMode === "later" ? (
            <div className="grid gap-2">
              <label className={labelClass}>
                Scheduled date and time (your device&apos;s time zone)
                <input
                  className={fieldClass}
                  type="datetime-local"
                  value={scheduleInput}
                  onChange={(e) => {
                    setScheduleInput(e.target.value);
                    setConfirming(false);
                  }}
                />
              </label>
              {scheduledValid && scheduledAt ? (
                <dl className="grid gap-1 text-sm sm:grid-cols-3" data-broadcast-schedule-times>
                  {(() => {
                    const parts = describeScheduledFor(scheduledAt);
                    return (
                      <>
                        <div><dt className="text-ink/60">Luxembourg</dt><dd className="font-semibold">{parts.cet}</dd></div>
                        <div><dt className="text-ink/60">Nairobi</dt><dd className="font-semibold">{parts.eat}</dd></div>
                        <div><dt className="text-ink/60">UTC</dt><dd className="font-semibold">{parts.utc}</dd></div>
                      </>
                    );
                  })()}
                </dl>
              ) : (
                <p className="text-sm text-ink/70">Pick a date and time. It will be shown in CET, EAT, and UTC.</p>
              )}
              <p className="text-xs text-ink/70">
                The recipients are fixed when you schedule. The broadcast then sends itself automatically, in small batches,
                within about 10 minutes of the scheduled time. You can cancel it until it starts.
              </p>
            </div>
          ) : null}
        </fieldset>
        {unfinished && !active ? (
          <p className="rounded-xl border border-gold/40 bg-cream px-3 py-2 text-sm">
            &quot;{unfinished.subject}&quot; from {when(unfinished.createdAt)} is not finished ({unfinished.pending} waiting). Open it
            under Recent broadcasts and press Resume.
          </p>
        ) : null}
        {!confirming ? (
          <div>
            <button
              type="button"
              className={btnPrimary}
              disabled={
                !overview ||
                eligible === 0 ||
                running ||
                !subject.trim() ||
                !bodyText.trim() ||
                (sendMode === "later" && !scheduledValid)
              }
              onClick={() => setConfirming(true)}
            >
              {sendMode === "later" ? "Schedule for" : "Send to"} {eligible.toLocaleString("en-GB")} recipients…
            </button>
          </div>
        ) : (
          <div className="grid gap-3 rounded-xl border border-danger/30 bg-red-50 p-3" role="alertdialog" aria-labelledby="broadcast-confirm">
            <p id="broadcast-confirm" className="text-sm">
              {sendMode === "later" && scheduledValid && scheduledAt ? (
                <>
                  Schedule <strong>{subject}</strong>
                  {rich ? " (rich New Year 2027 layout)" : ""} for <strong>{eligible.toLocaleString("en-GB")}</strong> recipients
                  at <strong>{scheduledWhen(scheduledAt.toISOString())}</strong>? It will send automatically then, and you can
                  cancel it until it starts.
                </>
              ) : (
                <>
                  Send <strong>{subject}</strong>
                  {rich ? " (rich New Year 2027 layout)" : ""} to <strong>{eligible.toLocaleString("en-GB")}</strong> recipients
                  now? This cannot be undone.
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnDanger} onClick={() => void startCampaign()}>
                {sendMode === "later" ? "Yes, schedule for" : "Yes, send to"} {eligible.toLocaleString("en-GB")} recipients
              </button>
              <button type="button" className={btnSecondary} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {notice ? <p className="text-sm text-ink/80" role="status">{notice}</p> : null}

        {active ? (
          <div className="grid gap-3 rounded-xl border border-sand bg-white p-3" data-broadcast-progress>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">{active.subject}</p>
              <p className="text-sm text-ink/70">{statusLabel(active)}</p>
            </div>
            <div
              className="h-3 w-full overflow-hidden rounded-full bg-sand"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={active.total}
              aria-valuenow={done}
              aria-label="Broadcast progress"
            >
              <div className="h-full bg-lake transition-[width]" style={{ width: `${percent}%` }} />
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-6">
              <div><dt className="text-ink/60">Total</dt><dd className="font-semibold">{active.total}</dd></div>
              <div><dt className="text-ink/60">Sent</dt><dd className="font-semibold text-lake-dark">{active.sent}</dd></div>
              <div><dt className="text-ink/60">Skipped</dt><dd className="font-semibold">{active.skipped ?? 0}</dd></div>
              <div><dt className="text-ink/60">Failed</dt><dd className="font-semibold text-danger">{active.failed}</dd></div>
              <div><dt className="text-ink/60">Remaining</dt><dd className="font-semibold">{active.pending + active.inFlight}</dd></div>
              <div><dt className="text-ink/60">Unconfirmed</dt><dd className="font-semibold">{active.unconfirmed}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              {running ? (
                <button type="button" className={btnSecondary} onClick={() => { stopRef.current = true; }}>
                  Pause after this batch
                </button>
              ) : active.pending > 0 && active.status !== "SCHEDULED" && active.status !== "CANCELED" ? (
                <button type="button" className={btnPrimary} onClick={() => void runBatches(active.id)}>
                  Resume ({active.pending} waiting)
                </button>
              ) : null}
              {!running ? (
                <button type="button" className={btnSecondary} onClick={() => void loadCampaign(active.id)}>
                  Refresh progress
                </button>
              ) : null}
              {!running && active.failed > 0 ? (
                <button type="button" className={btnSecondary} onClick={() => void retryAction("retry-failed")}>
                  Retry {active.failed} failed
                </button>
              ) : null}
            </div>
            {active.unconfirmed > 0 ? (
              <div className="grid gap-2 rounded-xl border border-gold/40 bg-cream p-3 text-sm">
                <p>
                  {active.unconfirmed} recipient{active.unconfirmed === 1 ? " was" : "s were"} picked up by a request that stopped
                  before recording the result. They are not resent automatically, so nobody gets the email twice. Check, then choose:
                </p>
                <ul className="list-disc pl-5">
                  {active.unconfirmedRows.map((row) => (
                    <li key={row.email}>{row.email}</li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnSecondary} onClick={() => void retryAction("unconfirmed-sent")}>
                    They received it: mark sent
                  </button>
                  <button type="button" className={btnSecondary} onClick={() => void retryAction("unconfirmed-retry")}>
                    They did not: queue again
                  </button>
                </div>
              </div>
            ) : null}
            {(active.skippedRows?.length ?? 0) > 0 ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Skipped recipients ({active.skipped ?? 0})</summary>
                <p className="mt-2">These recipients were not sent this broadcast and will not be retried.</p>
                <ul className="mt-2 grid gap-1">
                  {active.skippedRows!.map((row, index) => (
                    <li key={row.email + index} className="break-all">
                      {row.email.startsWith("deleted:") ? "Deleted account" : row.email} — {row.error}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {active.failures.length > 0 ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Failed recipients ({active.failed})</summary>
                <ul className="mt-2 grid gap-1">
                  {active.failures.map((row) => (
                    <li key={row.email} className="break-all">
                      {row.email} <span className="text-ink/60">— {row.error}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="grid gap-3" aria-labelledby="broadcast-scheduled">
        <h3 id="broadcast-scheduled" className="font-serif text-xl">Scheduled broadcasts</h3>
        {scheduledList.length === 0 ? (
          <p className="text-sm text-ink/70">No scheduled broadcasts.</p>
        ) : (
          <ul className="grid gap-2">
            {scheduledList.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand bg-card p-3 text-sm"
                data-broadcast-scheduled
              >
                <div>
                  <p className="font-semibold">
                    {c.subject}
                    {c.templateKey === TEMPLATE_NEW_YEAR_2027 ? (
                      <span className="ml-2 rounded-full bg-navy px-2 py-0.5 text-xs font-semibold text-cream">Rich: New Year 2027</span>
                    ) : null}
                  </p>
                  <p className="text-ink/70">Scheduled for {scheduledWhen(c.scheduledFor)}</p>
                  <p className="text-ink/70">
                    {statusLabel(c)} · {c.total} recipients · {c.sent} sent, {c.failed} failed, {c.skipped ?? 0} skipped, {c.pending} waiting
                    {c.status === "CANCELED" && c.canceledAt ? ` · canceled ${when(c.canceledAt)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {c.status === "SCHEDULED" ? (
                    <button
                      type="button"
                      className={btnDanger}
                      disabled={cancelingId === c.id}
                      onClick={() => void cancelScheduled(c.id)}
                    >
                      {cancelingId === c.id ? "Canceling…" : "Cancel"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      setNotice("");
                      void loadCampaign(c.id);
                    }}
                  >
                    Open
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="broadcast-recent">
        <h3 id="broadcast-recent" className="font-serif text-xl">Recent broadcasts</h3>
        {!overview || overview.campaigns.length === 0 ? (
          <p className="text-sm text-ink/70">No broadcasts yet.</p>
        ) : (
          <ul className="grid gap-2">
            {overview.campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sand bg-card p-3 text-sm">
                <div>
                  <p className="font-semibold">{c.subject}</p>
                  <p className="text-ink/70">
                    {when(c.createdAt)} · {statusLabel(c)} · {c.sent} sent, {c.failed} failed, {c.skipped ?? 0} skipped, {c.pending} waiting of {c.total}
                  </p>
                </div>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => {
                    setNotice("");
                    void loadCampaign(c.id);
                  }}
                >
                  {c.pending > 0 || c.status === "READY" ? "Open / resume" : "Open"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
