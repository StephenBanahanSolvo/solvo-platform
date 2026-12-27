import Link from "next/link";
import type { ReactNode } from "react";
import BackLink from "@/components/BackLink";
import { TERMS_DATE, TERMS_TEXT, TERMS_VERSION } from "@/lib/terms";

export const metadata = { title: "Terms and conditions" };

/** **bold** and [text](url) inside one line. */
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[(.+?)\]\((.+?)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1]) out.push(<strong key={m.index}>{m[1]}</strong>);
    else if (m[3].startsWith("/")) out.push(<Link key={m.index} href={m[3]}>{m[2]}</Link>);
    else out.push(<a key={m.index} href={m[3]} target="_blank" rel="noopener noreferrer">{m[2]}</a>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** X-18: the public terms page, linked from the footer and every acceptance point. */
export default function TermsPage() {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) {
      blocks.push(<ul key={`ul${blocks.length}`}>{bullets.map((b, i) => <li key={i}>{inline(b)}</li>)}</ul>);
      bullets = [];
    }
  };
  for (const line of TERMS_TEXT.split("\n")) {
    if (line.startsWith("- ")) { bullets.push(line.slice(2)); continue; }
    flush();
    if (line.startsWith("## ")) blocks.push(<h2 key={blocks.length}>{line.slice(3)}</h2>);
    else if (line.trim()) blocks.push(<p key={blocks.length}>{inline(line)}</p>);
  }
  flush();
  return (
    <div className="narrow stack">
      <BackLink />
      <h1>Terms and conditions</h1>
      <p className="muted">Version {TERMS_VERSION}, {TERMS_DATE}.</p>
      {blocks}
    </div>
  );
}
