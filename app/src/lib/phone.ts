/** "+351968674043" → "+351 968 674 043"; any other format is shown as stored. */
export function formatPhone(p: string): string {
  const m = p.replace(/\s+/g, "").match(/^\+351(\d{3})(\d{3})(\d{3})$/);
  return m ? `+351 ${m[1]} ${m[2]} ${m[3]}` : p;
}
