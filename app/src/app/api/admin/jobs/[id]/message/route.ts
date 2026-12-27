import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { isOffice } from "@/lib/authz";
import { db, ulid } from "@/lib/db";
import { redirectTo, str } from "@/lib/http";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** A2-05 / A3-05 "Ask for more info" (client sees it), and A2-10 internal notes (never shown to the client). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return redirectTo("/login");
  if (!isOffice(user)) return redirectTo("/dashboard?denied=1");
  const { id } = await params;
  const form = await req.formData();
  const body = str(form.get("body")).slice(0, 5000);
  const internal = str(form.get("kind")) === "internal";
  const back = (q: string) => redirectTo(`/admin/jobs/${id}?${q}&open=messages#messages`);
  if (!body) return back("error=" + encodeURIComponent("Write the message first."));

  const d = await db();
  const job = await d.prepare("SELECT id, name, user_id FROM jobs WHERE id = ?").bind(id).first<{ id: string; name: string; user_id: string }>();
  if (!job) return redirectTo("/admin/jobs");

  await d
    .prepare(
      "INSERT INTO job_messages (id, job_id, author_id, author_name, kind, visibility, body) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(ulid(), id, user.id, user.name ?? "Solvo", internal ? "note" : "info_request", internal ? "internal" : "client", body)
    .run();

  if (!internal) {
    await notify(
      { kind: "client", userId: job.user_id },
      {
        kind: "info_request",
        title: `A question about ${job.name}`,
        body: `Solvo asks:\n\n${body}\n\nReply on the job page.`,
        link: `/jobs/${id}?open=messages#messages`,
        jobId: id,
      },
    );
  }
  return back("ok=" + encodeURIComponent(internal ? "Internal note saved." : "Sent to the client."));
}
