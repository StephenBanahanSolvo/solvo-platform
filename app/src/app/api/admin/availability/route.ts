import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { auditStmt } from "@/lib/audit";
import { isOffice } from "@/lib/authz";
import { db, env, now, ulid } from "@/lib/db";
import { syncGoogleBusy } from "@/lib/gcal";
import { redirectTo, str } from "@/lib/http";

export const dynamic = "force-dynamic";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A9-02 working hours, BR-16 / A5-09 blocked times, A5-08 Google Calendar sync. Audited as a setting change. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return redirectTo("/login");
  if (!isOffice(me)) return redirectTo("/dashboard?denied=1");
  const form = await req.formData();
  const action = str(form.get("action"));
  const go = (k: "ok" | "error", m: string) => redirectTo(`/admin/calendar/hours?${k}=${encodeURIComponent(m)}`);
  const d = await db();

  if (action === "week") {
    const stmts: D1PreparedStatement[] = [d.prepare("DELETE FROM availability_rules")];
    const summary: Record<string, string> = {};
    for (let wd = 0; wd < 7; wd++) {
      if (str(form.get(`on_${wd}`)) !== "1") continue;
      const from = str(form.get(`from_${wd}`));
      const to = str(form.get(`to_${wd}`));
      if (!TIME.test(from) || !TIME.test(to) || from >= to) return go("error", "Each working day needs a start before its end.");
      stmts.push(d.prepare("INSERT INTO availability_rules (id, weekday, start_time, end_time, active) VALUES (?, ?, ?, ?, 1)").bind(ulid(), wd, from, to));
      summary[wd] = `${from}-${to}`;
    }
    stmts.push(await auditStmt(me, "setting", "working_hours", "update", { from: "previous", to: summary }));
    await d.batch(stmts);
    return go("ok", "Weekly hours saved.");
  }
  if (action === "block") {
    // A5-09: one day or several; blank times mean whole days.
    const date = str(form.get("date"));
    const endDate = str(form.get("end_date")) || date;
    const from = str(form.get("from"));
    const to = str(form.get("to"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return go("error", "Pick the dates.");
    if (endDate < date) return go("error", "The last day must be on or after the first.");
    if ((from && !TIME.test(from)) || (to && !TIME.test(to))) return go("error", "Check the times.");
    if (endDate === date && from && to && from >= to) return go("error", "On a single day, the start must be before the end.");
    await d.batch([
      d
        .prepare("INSERT INTO availability_blocks (id, date, end_date, start_time, end_time, reason) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(ulid(), date, endDate === date ? null : endDate, from || null, to || null, str(form.get("reason")).slice(0, 200) || null),
      await auditStmt(me, "setting", "days_off", "block", { date, endDate, from, to }),
    ]);
    return go("ok", "Blocked.");
  }
  if (action === "sync") {
    // A5-08: read the Google Calendar now rather than wait for the next 15 minutes.
    const { GOOGLE_CALENDAR_ICS_URL: url } = (await env()) as unknown as { GOOGLE_CALENDAR_ICS_URL?: string };
    if (!url) return go("error", "The Google Calendar address is not set up yet (Cloudflare secret GOOGLE_CALENDAR_ICS_URL).");
    const r = await syncGoogleBusy(d, url, now());
    return r.ok ? go("ok", `Google Calendar read: ${r.count} busy time${r.count === 1 ? "" : "s"} in the next 6 months.`) : go("error", `Could not read the Google Calendar: ${r.error}`);
  }
  if (action === "unblock") {
    await d.batch([
      d.prepare("DELETE FROM availability_blocks WHERE id = ?").bind(str(form.get("id"))),
      await auditStmt(me, "setting", "days_off", "unblock", {}),
    ]);
    return go("ok", "Removed.");
  }
  return go("error", "Unknown action.");
}
