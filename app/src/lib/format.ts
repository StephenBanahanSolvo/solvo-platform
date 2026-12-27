/** Human file sizes. "0.00 GB" for a real upload is worse than no number. */
export function fileSize(bytes: number): string {
  if (!bytes || bytes < 0) return "0 KB";
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** "3 photos and 1 video", "1 photo", "nothing yet" — never "1 photo and video". */
export function mediaSummary(photos: number, videos: number): string {
  const parts: string[] = [];
  if (photos) parts.push(`${photos} photo${photos === 1 ? "" : "s"}`);
  if (videos) parts.push(`${videos} video${videos === 1 ? "" : "s"}`);
  if (!parts.length) return "No photos or videos yet";
  return parts.join(" and ");
}

/** "about 90 minutes" reads as "about 1 hour 30 minutes": lengths a client can picture. */
export function lengthText(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes ?? 0));
  if (m < 60) return `${m} minutes`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const hours = `${h} hour${h === 1 ? "" : "s"}`;
  return rest ? `${hours} ${rest} minutes` : hours;
}
