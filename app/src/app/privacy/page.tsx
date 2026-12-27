import Link from "next/link";
import BackLink from "@/components/BackLink";

export const metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <div className="narrow stack">
      <BackLink />
      <h1>Privacy notice</h1>
      <p className="muted">Last updated 4 October 2026.</p>

      <h2>Who we are</h2>
      <p>
        Solvo Home Services, Ericeira, Portugal. If you have a question about
        your information, reply to any email we have sent you, or use the{" "}
        <Link href="/enquire">contact form</Link>.
      </p>

      <h2>What we hold</h2>
      <p>
        Your name, email address and phone number; the address of your home and
        whatever you choose to tell us about it; any photos or videos you
        upload; and the visits you book, including the notes attached to them.
      </p>

      <h2>Why we hold it</h2>
      <p>
        To arrange and carry out the work you ask us to do, and to keep a record
        of what was done at your home so that the next visit starts from what we
        already know.
      </p>

      <h2>Where it is kept</h2>
      <p>
        On Cloudflare&rsquo;s platform. The database is created in Cloudflare&rsquo;s
        Western Europe region and files are stored in Cloudflare&rsquo;s EU
        jurisdiction, so your information is held in the EU. Cloudflare serves
        requests from the location nearest to you, which means a request may be
        processed outside the EU even though the stored data stays inside it.
      </p>

      <h2>Who else sees it</h2>
      <p>
        Nobody outside Solvo, other than Cloudflare as the company that hosts
        the service. We do not sell anything to anyone and there is no
        advertising or analytics on this site.
      </p>

      <h2>How long we keep it</h2>
      <p>
        For as long as you are a client, and then for as long as we may need the
        record of work done. Ask us and we will delete your account and the
        files attached to it.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask for a copy of what we hold, ask us to correct it, or ask us
        to delete it. Reply to any email from us, or use the{" "}
        <Link href="/enquire">contact form</Link>, and we will deal with it.
      </p>
    </div>
  );
}
