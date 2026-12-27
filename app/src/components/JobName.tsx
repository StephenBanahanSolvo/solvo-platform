/**
 * J-03 job names ("TES02-001 Assembly"): the reference in Plex Mono, as
 * DESIGN.md asks for references, and the type in the heading face, so a page
 * title reads as words and not as a code.
 */
export default function JobName({ name }: { name: string }) {
  const space = name.indexOf(" ");
  if (space < 0) return <span className="mono job-ref">{name}</span>;
  return (
    <>
      <span className="mono job-ref">{name.slice(0, space)}</span> {name.slice(space + 1)}
    </>
  );
}
