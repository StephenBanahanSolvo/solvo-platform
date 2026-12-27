import Link from "next/link";
import { requireOfficePage } from "@/lib/authz";
import { eurExact, rates, servicePrice } from "@/lib/rates";
import { UPLOAD_TYPES, typeLabel } from "@/lib/doc-types";
import { listServices, type Service } from "@/lib/services";

export const dynamic = "force-dynamic";
export const metadata = { title: "Services" };

/**
 * A13: the services catalogue at /services. New services start hidden. The
 * member discount is the BR-51 setting, so it is not typed per service.
 */
export default async function AdminServicesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireOfficePage();
  const { ok, error } = await searchParams;
  const [list, r] = await Promise.all([listServices({ activeOnly: false }), rates()]);
  return (
    <div className="stack">
      <h1>Services</h1>
      <p className="muted">
        Shown to everyone at <Link href="/services">/services</Link>. Members pay {r.serviceMemberDiscountPct}% less (a setting). A request arrives as a normal job,
        and its proposal starts with one fixed-price line at the client&apos;s price.
      </p>
      {ok && <div className="msg msg-ok" role="status">{ok}</div>}
      {error && <div className="msg msg-error" role="alert">{error}</div>}
      {list.map((s) => (
        <section key={s.id} className="card stack">
          <div className="doc-head">
            {s.active ? <span className="pill pill-completed">Shown</span> : <span className="pill pill-cancelled">Hidden</span>}
            <h2 style={{ margin: 0 }}>{s.title}</h2>
          </div>
          <p className="muted">
            {s.price_eur === null ? "Price on request" : `${s.price_from ? "From " : ""}${eurExact(s.price_eur)}, members ${eurExact(servicePrice(r, s.price_eur, true))}`}
            {s.needs_visit ? " · site visit first" : ""}
            {s.details ? <> · <Link href={`/services/${s.id}`}>details page</Link></> : null}
            {s.upload_prompt ? ` · asks for files${s.upload_required ? " (required)" : ""}, filed as ${typeLabel(s.upload_type)}` : ""}
          </p>
          <form method="post" action="/api/admin/services">
            <input type="hidden" name="id" value={s.id} />
            <input type="hidden" name="action" value={s.active ? "hide" : "show"} />
            <button className="btn btn-secondary" type="submit">{s.active ? "Hide" : "Show on the site"}</button>
          </form>
          <details className="doc-actions">
            <summary>Edit</summary>
            <ServiceForm s={s} />
            <form method="post" action="/api/admin/services" style={{ paddingTop: "0.75rem" }}>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="action" value="delete" />
              <button className="btn btn-danger" type="submit">Delete</button>
            </form>
          </details>
        </section>
      ))}
      <section className="card stack">
        <h2>Add a service</h2>
        <ServiceForm />
      </section>
    </div>
  );
}

function ServiceForm({ s }: { s?: Service }) {
  const k = s?.id ?? "new";
  return (
    <form method="post" action="/api/admin/services" className="stack" style={{ gap: "0.5rem", paddingTop: "0.5rem" }}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <input type="hidden" name="action" value={s ? "edit" : "create"} />
      <div className="field">
        <label htmlFor={`st-${k}`}>Title</label>
        <input id={`st-${k}`} name="title" type="text" maxLength={120} defaultValue={s?.title ?? ""} required />
      </div>
      <div className="field">
        <label htmlFor={`sd-${k}`}>Description</label>
        <textarea id={`sd-${k}`} name="description" rows={3} maxLength={2000} defaultValue={s?.description ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={`si-${k}`}>What is included (one item per line)</label>
        <textarea id={`si-${k}`} name="included" rows={4} maxLength={2000} defaultValue={s?.included ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={`sx-${k}`}>Full details (optional)</label>
        <p className="hint">
          Fills a &ldquo;More details&rdquo; page for this service. Use # for headings, - for lists, and | for tables
          (for example | Floor area | Price |, then | --- | --- |, then one row per line). Leave empty for no extra page.
        </p>
        <textarea id={`sx-${k}`} name="details" rows={8} maxLength={20000} defaultValue={s?.details ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={`su-${k}`}>Ask the client for files (optional)</label>
        <p className="hint">
          Shown on step 2 of the request, with an upload for PDFs and photos. For example: Upload your original plans: a
          PDF, a scan or clear photos of every sheet. Leave empty to ask for nothing.
        </p>
        <textarea id={`su-${k}`} name="upload_prompt" rows={2} maxLength={500} defaultValue={s?.upload_prompt ?? ""} />
      </div>
      <div className="inline-fields">
        <label className="checkbox" style={{ marginBottom: 0 }}>
          <input type="checkbox" name="upload_required" value="1" defaultChecked={!!s?.upload_required} />
          <span>At least one file required</span>
        </label>
        <div className="field">
          <label htmlFor={`sut-${k}`}>File them as</label>
          <select id={`sut-${k}`} name="upload_type" defaultValue={s?.upload_type ?? "other"}>
            {UPLOAD_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </div>
      </div>
      <div className="inline-fields">
        <div className="field">
          <label htmlFor={`sp-${k}`}>Price (€, empty for price on request)</label>
          <input id={`sp-${k}`} name="price_eur" type="number" min={0} step="0.01" defaultValue={s?.price_eur ?? ""} style={{ width: "9rem" }} />
        </div>
        <label className="checkbox" style={{ marginBottom: 0 }}>
          <input type="checkbox" name="price_from" value="1" defaultChecked={!!s?.price_from} />
          <span>&ldquo;From&rdquo; price</span>
        </label>
        <label className="checkbox" style={{ marginBottom: 0 }}>
          <input type="checkbox" name="needs_visit" value="1" defaultChecked={!!s?.needs_visit} />
          <span>Site visit first</span>
        </label>
        <div className="field">
          <label htmlFor={`so-${k}`}>Order</label>
          <input id={`so-${k}`} name="sort_order" type="number" defaultValue={s?.sort_order ?? 0} style={{ width: "6rem" }} />
        </div>
      </div>
      <div><button className="btn btn-primary" type="submit">{s ? "Save" : "Add (hidden until shown)"}</button></div>
    </form>
  );
}
