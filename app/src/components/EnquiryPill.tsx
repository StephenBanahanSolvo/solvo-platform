/** New / handled, with the word and a glyph as well as the colour. */
export default function EnquiryPill({ status }: { status: string }) {
  const isNew = status === "new";
  return (
    <span className={`pill ${isNew ? "pill-requested" : "pill-completed"}`}>
      <span aria-hidden="true">{isNew ? "▲" : "✓"}</span>
      {isNew ? "New" : "Handled"}
    </span>
  );
}
