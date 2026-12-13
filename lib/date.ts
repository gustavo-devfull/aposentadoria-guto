/** O app é brasileiro: "hoje" é a data em São Paulo, no servidor (UTC) e no navegador. */
const TZ = "America/Sao_Paulo";
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** Ano, mês (1–12) e dia de `d` no fuso de São Paulo. */
export function brDate(d: Date = new Date()): { y: number; m: number; d: number } {
  const [y, m, day] = ymd.format(d).split("-").map(Number) as [number, number, number];
  return { y, m, d: day };
}
