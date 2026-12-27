import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, env } from "@/lib/db";
import { buildICS } from "@/lib/ics";

export const dynamic = "force-dynamic";

/** C14-03, X-14: a one-off "Add to calendar" file for a booked job. Same UID as the emailed invitation. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Not signed in.", { status: 401 });
  const { id } = await params;
  const d = await db();
  const job = await d
    .prepare(
      `SELECT j.id, j.name, j.confirmed_start, j.duration_min, p.address_text
         FROM jobs j LEFT JOIN properties p ON p.id = j.property_id
        WHERE j.id = ? AND j.user_id = ? AND j.status IN ('Confirmed','In progress')`,
    )
    .bind(id, user.id)
    .first<{ id: string; name: string; confirmed_start: number | null; duration_min: number | null; address_text: string | null }>();
  if (!job?.confirmed_start) return new Response("Not found.", { status: 404 });
  const e = await env();
  const ics = buildICS({
    method: "PUBLISH",
    uid: `job-${id}@solvohome.com`,
    sequence: 0,
    summary: `Solvo — ${job.name}`,
    description: `Reference: ${job.name}\n${e.SITE_URL}/jobs/${id}`,
    location: job.address_text ?? undefined,
    dtstart: new Date(job.confirmed_start * 1000),
    dtend: new Date((job.confirmed_start + (job.duration_min ?? 60) * 60) * 1000),
    organizer: { name: e.MAIL_FROM_NAME, email: e.MAIL_FROM },
    attendees: [],
  });
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="${job.name.split(" ")[0]}.ics"`,
      "cache-control": "private, no-store",
    },
  });
}
