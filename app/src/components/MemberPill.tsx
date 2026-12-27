/**
 * Membership state, as a pill. Colour is never the only cue — the word and a
 * glyph travel with it, same rule as StatusPill. BR-48: a client is a member,
 * has asked to join (first payment not yet in), or is on a free account.
 */
export default function MemberPill({ isMember, requested }: { isMember: number | boolean; requested?: number | null }) {
  if (isMember)
    return (
      <span className="pill pill-confirmed">
        <span aria-hidden="true">✓</span>Solvo Plus
      </span>
    );
  if (requested)
    return (
      <span className="pill pill-requested">
        <span aria-hidden="true">▲</span>Wants to join
      </span>
    );
  return (
    <span className="pill pill-free">
      <span aria-hidden="true">○</span>Solvo Free
    </span>
  );
}
