export const usd = (n: number | null | undefined) => (n == null ? "—" : "$" + Math.round(n).toLocaleString("en-US"));
export const miles = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString("en-US") + " mi");
export const human = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/_fl$/, " (front-left)").replace(/_fr$/, " (front-right)").replace(/_rl$/, " (rear-left)").replace(/_rr$/, " (rear-right)")
    .replace(/_l$/, " (left)").replace(/_r$/, " (right)").replace(/_/g, " ");
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const carName = (c: { year?: number | null; make?: string | null; model?: string | null }) => [c.year, c.make, c.model].filter(Boolean).join(" ");
