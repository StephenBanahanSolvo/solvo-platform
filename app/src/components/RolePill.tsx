/** Client, or which kind of staff. Word and glyph, never colour alone. */
const WORDS: Record<string, string> = {
  owner: "Owner",
  office: "Office",
  technician: "Technician",
};

export default function RolePill({
  role,
  staffRole,
}: {
  role: string;
  staffRole?: string | null;
}) {
  const isStaff = role === "admin";
  const word = isStaff ? (WORDS[staffRole ?? "owner"] ?? "Staff") : "Client";
  return (
    <span className={`pill ${isStaff ? "pill-progress" : "pill-completed"}`}>
      <span aria-hidden="true">{isStaff ? "●" : "✓"}</span>
      {word}
    </span>
  );
}
