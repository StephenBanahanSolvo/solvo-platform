import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import HouseProfile from "@/components/HouseProfile";
import { loadHouse } from "@/lib/house";

export const dynamic = "force-dynamic";
export const metadata = { title: "My house" };

export default async function HousePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; note?: string; open?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const { saved, error, note, open } = await searchParams;

  const data = await loadHouse(user.id);
  if (!data) redirect("/dashboard");

  return (
    <div className="stack">
      <div>
        <h1>My house</h1>
        <p>
          Tell us what you know. A few sentences is enough — everything here is
          optional and you can come back to it any time.
        </p>
      </div>

      {saved && (
        <div className="msg msg-ok" role="status">
          {note || "Saved."}
        </div>
      )}
      {error && (
        <div className="msg msg-error" role="alert">
          {error}
        </div>
      )}

      <HouseProfile data={data} openId={open} />
    </div>
  );
}
