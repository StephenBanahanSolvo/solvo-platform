import { dmyHm, ymdToDmy } from "@/lib/dates";
import Link from "next/link";
import { requireOwnerPage } from "@/lib/authz";
import { db } from "@/lib/db";
import { ALL_SETTINGS, GB } from "@/lib/settings-schema";

export const dynamic = "force-dynamic";
export const metadata = { title: "Change log" };

function when(t: number): string {
  return dmyHm(t);
}

function show(v: unknown, key?: string): string {
  if (v === null || v === undefined || v === "") return "blank";
  if (key === "client_quota_bytes" && typeof v === "number") return `${Math.round((v / GB) * 100) / 100} GB`;
  if (key === "job_types" && Array.isArray(v)) return v.map((t: { label?: string }) => t.label).join(", ");
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}

type Row = {
  id: string;
  actor_name: string | null;
  entity: string;
  entity_id: string | null;
  action: string;
  detail: string | null;
  created_at: number;
  job_name: string | null;
  user_name: string | null;
};

/** One sentence a person can read, from an audit row. The raw row stays in the database. */
const money = (v: unknown) => (typeof v === "number" ? `€${Math.round(v * 100) / 100}` : "");
const CHARGE: Record<string, string> = { late_cancel: "late cancellation", no_access: "no access", late_reschedule: "late change of time", emergency_callout: "emergency call-out" };

function describe(r: Row): { what: React.ReactNode; detail: string } {
  let d: Record<string, unknown> = {};
  try {
    d = r.detail ? JSON.parse(r.detail) : {};
  } catch {}
  const job = r.job_name ? <Link href={`/admin/jobs/${r.entity_id}`} className="mono">{r.job_name}</Link> : <span className="muted">a job since deleted</span>;
  const person = r.user_name ? <Link href={`/admin/users/${r.entity_id}`}>{r.user_name}</Link> : <span className="muted">a person since deleted</span>;
  if (r.entity === "setting") {
    if (r.entity_id === "working_hours") return { what: <>Working hours changed</>, detail: "" };
    if (r.entity_id === "days_off")
      return r.action === "unblock"
        ? { what: <>Day off or blocked time removed</>, detail: "" }
        : { what: <>Day off or blocked time added</>, detail: `${typeof d.date === "string" ? ymdToDmy(d.date) : ""} ${d.from ? `${d.from}–${d.to}` : "all day"}` };
    const label = ALL_SETTINGS.find((s) => s.key === r.entity_id)?.label ?? (r.entity_id === "job_types" ? "Job types" : r.entity_id);
    return { what: <>Setting changed: {label}</>, detail: `from ${show(d.from, r.entity_id ?? undefined)} to ${show(d.to, r.entity_id ?? undefined)}` };
  }
  if (r.entity === "user") {
    const words: Record<string, string> = {
      role: `role changed from ${d.from} to ${d.to}`,
      terms: "rates or internal notes updated",
      password: "changed their password",
      "deletion:requested": "asked for their personal data to be deleted",
      anonymised: `personal data deleted (${d.files ?? 0} file(s) removed)`,
      "membership:on": "membership activated",
      "membership:off": `membership deactivated${d.forfeited ? `, ${money(d.forfeited)} credit forfeited` : ""}`,
      "membership:cancelled": `cancelled their membership${d.forfeited ? `, ${money(d.forfeited)} credit forfeited` : ""}`,
      "signup:complete": "finished joining",
    };
    return { what: <>{person}: {words[r.action] ?? r.action}</>, detail: "" };
  }
  if (r.entity === "job") {
    const m = /^status:(.+)->(.+)$/.exec(r.action);
    if (m) return { what: <>{job}: {m[1]} → {m[2]}</>, detail: [d.by === "system" ? "automatically" : "", typeof d.note === "string" ? d.note : ""].filter(Boolean).join(" · ") };
    const words: Record<string, string> = {
      "create:draft": "draft started by the client",
      "create:rebook": "rebooked from an earlier job",
      "create:office": "created by the office",
      "create:todo": "started from the to-do list",
      "create:enquiry": "converted from an enquiry",
      "delete:draft": "draft deleted",
      proposal: "proposal written",
      emergency: "emergency confirmed",
      "material:add": `material added: ${d.qty ?? ""} × ${d.description ?? ""}`,
      "material:remove": "material removed",
      "media:visibility": "a photo shown to or hidden from the client",
    };
    return { what: <>{job}: {words[r.action] ?? r.action}</>, detail: "" };
  }
  if (r.entity === "credit") {
    const words: Record<string, string> = {
      topup: `membership payment recorded, ${money(d.amount)} credit added`,
      adjust: `credit adjusted by ${money(d.amount)}${d.reason ? ` (${d.reason})` : ""}`,
      apply: `${money(d.amount)} of credit applied to a bill`,
    };
    return { what: <>{person}: {words[r.action] ?? r.action}</>, detail: "" };
  }
  if (r.entity === "charge") {
    const kind = CHARGE[String(d.kind)] ?? "charge";
    const words: Record<string, string> = {
      free: `${kind} of ${money(d.amount)} — the free one this year`,
      apply: `${kind} charge of ${money(d.amount)}${d.fromCredit ? `, ${money(d.fromCredit)} from credit` : ""}${d.due ? `, ${money(d.due)} to collect` : ""}`,
      waive: `charge waived${d.reason ? `: ${d.reason}` : ""}`,
      collected: "charge marked as paid",
    };
    return { what: <>{words[r.action] ?? r.action}</>, detail: "" };
  }
  return { what: <>{r.entity} {r.action}</>, detail: "" };
}

/** A9-09, B-19: who changed what, and when. Newest first. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string }> }) {
  await requireOwnerPage();
  const { entity } = await searchParams;
  const d = await db();
  const base = `SELECT a.*, j.name AS job_name, COALESCE(u.name, u.email) AS user_name FROM audit_log a
                LEFT JOIN jobs j ON a.entity = 'job' AND j.id = a.entity_id
                LEFT JOIN users u ON a.entity IN ('user','credit') AND u.id = a.entity_id`;
  const q = entity
    ? d.prepare(`${base} WHERE a.entity = ? ORDER BY a.created_at DESC LIMIT 200`).bind(entity)
    : d.prepare(`${base} ORDER BY a.created_at DESC LIMIT 200`);
  const { results } = await q.all<Row>();

  return (
    <div className="stack">
      <div>
        <h1>Change log</h1>
        <p className="muted">Every change to settings, roles, jobs and money, newest first. The 200 most recent are shown.</p>
        <div className="btn-row">
          {[
            ["", "Everything"],
            ["setting", "Settings"],
            ["user", "Roles"],
            ["job", "Jobs"],
            ["charge", "Charges"],
            ["credit", "Credit"],
          ].map(([e, label]) => (
            <a key={e} className={`btn ${(entity ?? "") === e ? "btn-primary" : "btn-secondary"}`} href={e ? `/admin/audit?entity=${e}` : "/admin/audit"}>
              {label}
            </a>
          ))}
        </div>
      </div>
      {!results?.length ? (
        <div className="card empty"><p>Nothing has been changed yet.</p></div>
      ) : (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => {
                const x = describe(r);
                return (
                  <tr key={r.id}>
                    <td>{when(r.created_at)}</td>
                    <td>{!r.actor_name || r.actor_name === "system" ? "Solvo (automatic)" : r.actor_name}</td>
                    <td>
                      {x.what}
                      {x.detail && <div className="muted">{x.detail}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
