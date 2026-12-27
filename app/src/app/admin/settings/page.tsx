import Link from "next/link";
import Fold from "@/components/Fold";
import { requireOwnerPage } from "@/lib/authz";
import { settings } from "@/lib/db";
import { jobTypes } from "@/lib/jobtypes";
import { GB, SETTING_GROUPS, type SettingDef } from "@/lib/settings-schema";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

function display(def: SettingDef, v: unknown): string {
  if (v === undefined || v === null) return "";
  if (def.kind === "gb") return String(Math.round((Number(v) / GB) * 100) / 100);
  return String(v);
}

function inputType(def: SettingDef): string {
  switch (def.kind) {
    case "email":
      return "email";
    case "phone":
      return "tel";
    case "number":
    case "money":
    case "percent":
    case "gb":
    case "coord":
      return "number";
    default:
      return "text";
  }
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; open?: string }>;
}) {
  await requireOwnerPage();
  const { ok, error, open } = await searchParams;
  const s = await settings();
  const types = await jobTypes();

  return (
    <div className="stack">
      <div>
        <h1>Settings</h1>
        <p className="muted">
          Every value here is read live by the site and by proposals: change it
          and save, and the next page anyone opens uses it. Every change is
          logged with who made it.
        </p>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/admin/staff">
            Staff and roles
          </Link>
          <Link className="btn btn-secondary" href="/admin/audit">
            Change log
          </Link>
          <Link className="btn btn-secondary" href="/admin/calendar/hours">
            Working hours and days off
          </Link>
          <Link className="btn btn-secondary" href="/admin/product">
            Product development
          </Link>
        </div>
      </div>

      {ok && (
        <div className="msg msg-ok" role="status">
          {ok}
        </div>
      )}
      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      {SETTING_GROUPS.map((g) => (
        <Fold key={g.id} id={g.id} title={g.title} open={open === g.id}>
        <form method="post" action="/api/admin/settings" className="stack">
          <input type="hidden" name="group" value={g.id} />
          {g.intro && <p className="muted">{g.intro}</p>}
          {g.items.map((def) =>
            def.kind === "bool" ? (
              <div className="checkbox" key={def.key}>
                <input type="hidden" name={def.key} value="0" />
                <input
                  id={def.key}
                  name={def.key}
                  type="checkbox"
                  value="1"
                  defaultChecked={s[def.key] !== false}
                />
                <label htmlFor={def.key}>
                  {def.label}
                </label>
              </div>
            ) : (
              <div className="field" key={def.key}>
                <label htmlFor={def.key}>
                  {def.label}
                </label>
                {def.hint && <p className="hint">{def.hint}</p>}
                <input
                  id={def.key}
                  name={def.key}
                  type={inputType(def)}
                  step={def.kind === "money" || def.kind === "gb" ? "0.01" : def.kind === "coord" ? "any" : def.kind === "number" ? "1" : undefined}
                  min={def.min}
                  max={def.max}
                  defaultValue={display(def, s[def.key])}
                />
              </div>
            ),
          )}
          <button className="btn btn-primary" type="submit">
            Save {g.title.toLowerCase()}
          </button>
        </form>
        </Fold>
      ))}

      <Fold id="job-types" title="Job types" count={types.length} open={open === "job-types"}>
      <form method="post" action="/api/admin/settings/job-types">
        <p className="muted">
          What clients choose from when they ask for work (BR-41), and how each
          is priced (BR-42): at the handyman rate, at the plumbing and
          electrical rate, or always as a quote. Removing a type does not change
          jobs that already use it.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Priced as</th>
                <th scope="col">Remove</th>
              </tr>
            </thead>
            <tbody>
              {types.map((t, i) => (
                <tr key={t.key}>
                  <td>
                    <input type="hidden" name={`key_${i}`} value={t.key} />
                    <label className="sr-only" htmlFor={`label_${i}`}>
                      Name of type {i + 1}
                    </label>
                    <input id={`label_${i}`} name={`label_${i}`} type="text" defaultValue={t.label} required />
                  </td>
                  <td>
                    <label className="sr-only" htmlFor={`pricing_${i}`}>
                      How {t.label} is priced
                    </label>
                    <select id={`pricing_${i}`} name={`pricing_${i}`} defaultValue={t.pricing}>
                      <option value="handyman">Handyman rate</option>
                      <option value="trade">Plumbing and electrical rate</option>
                      <option value="quote">Always a quote</option>
                    </select>
                  </td>
                  <td>
                    <label className="checkbox" style={{ marginBottom: 0 }}>
                      <input type="checkbox" name={`remove_${i}`} value="1" />
                      <span className="sr-only">Remove {t.label}</span>
                    </label>
                  </td>
                </tr>
              ))}
              <tr>
                <td>
                  <label className="sr-only" htmlFor="label_new">
                    New type name
                  </label>
                  <input id="label_new" name="label_new" type="text" placeholder="Add a type…" />
                </td>
                <td>
                  <label className="sr-only" htmlFor="pricing_new">
                    How the new type is priced
                  </label>
                  <select id="pricing_new" name="pricing_new" defaultValue="handyman">
                    <option value="handyman">Handyman rate</option>
                    <option value="trade">Plumbing and electrical rate</option>
                    <option value="quote">Always a quote</option>
                  </select>
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <input type="hidden" name="count" value={types.length} />
        <button className="btn btn-primary" type="submit" style={{ marginTop: "1rem" }}>
          Save job types
        </button>
      </form>
      </Fold>

      <Fold id="retention" title="Unused accounts" open={open === "retention"}>
        <p className="muted">
          Free accounts not used for 2 years are deleted, with emails 30 and 7 days before; signing in keeps them, and an
          open job or unpaid charge holds the deletion (BR-52). This runs every morning by itself; the button runs it now.
        </p>
        <form method="post" action="/api/admin/retention">
          <button className="btn btn-secondary" type="submit">Run the check now</button>
        </form>
      </Fold>
    </div>
  );
}
