import { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, ulid } from "@/lib/db";
import { notify } from "@/lib/notify";
import { canUseEmergency, rates } from "@/lib/rates";

export const dynamic = "force-dynamic";

/** C20-04: log an emergency Call/Message tap and alert the office distinctly (A1-04). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 204 });
  // BR-50: the screen is members only, so a tap from anyone else is not logged.
  if (!canUseEmergency(await rates(), user)) return new Response(null, { status: 204 });
  let channel = "call";
  try {
    const j = (await req.json()) as { channel?: string };
    if (j.channel === "whatsapp") channel = "whatsapp";
  } catch {}
  const d = await db();
  await d.prepare("INSERT INTO emergency_contacts (id, user_id, channel) VALUES (?, ?, ?)").bind(ulid(), user.id, channel).run();
  await notify({ kind: "office" }, {
    kind: "emergency",
    title: `Emergency: ${user.name ?? user.email} tapped ${channel === "call" ? "Call" : "WhatsApp"}`,
    body: `${user.name ?? user.email}${user.client_code ? ` (${user.client_code})` : ""}${user.phone ? `, ${user.phone}` : ""} used the emergency screen. Turn it into a job from their record.`,
    link: `/admin/users/${user.id}`,
    urgent: true,
    aboutUserId: user.id,
  });
  return new Response(null, { status: 204 });
}
