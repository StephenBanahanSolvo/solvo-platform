import type { MetadataRoute } from "next";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** X-20: public pages open to search engines and AI assistants; private areas kept out. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const { env } = await getCloudflareContext({ async: true });
  const base = ((env as { SITE_URL?: string }).SITE_URL || "https://solvohome.com").replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/admin", "/account", "/dashboard", "/jobs", "/house", "/gallery", "/notifications",
          "/book", "/work", "/todo", "/m/", "/verify", "/reset", "/forgot"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
