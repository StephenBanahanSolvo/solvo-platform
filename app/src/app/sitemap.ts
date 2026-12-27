import type { MetadataRoute } from "next";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { listServices } from "@/lib/services";

export const dynamic = "force-dynamic";

/** X-20: the public pages, plus each active service's details page. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { env } = await getCloudflareContext({ async: true });
  const base = ((env as { SITE_URL?: string }).SITE_URL || "https://solvohome.com").replace(/\/$/, "");
  const pages = ["", "/about", "/services", "/resources", "/enquire", "/join", "/signup", "/terms", "/privacy"];
  const services = await listServices({ activeOnly: true }).catch(() => []);
  return [
    ...pages.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 })),
    ...services.filter((s) => s.details).map((s) => ({ url: `${base}/services/${s.id}`, changeFrequency: "monthly" as const, priority: 0.6 })),
  ];
}
