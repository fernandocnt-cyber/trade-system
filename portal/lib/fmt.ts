export const isNum = (x: any) => x !== null && x !== undefined && x !== "" && !Number.isNaN(Number(x));

export function num(x: any, d = 2) {
  if (!isNum(x)) return "—";
  return Number(x).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function int(x: any) {
  if (!isNum(x)) return "—";
  return Math.round(Number(x)).toLocaleString("pt-BR");
}
export function pct(x: any, d = 1) {
  if (!isNum(x)) return "—";
  return (Number(x) * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
}
export function usd(x: any, d = 0) {
  if (!isNum(x)) return "—";
  return "US$ " + Number(x).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function date(x: any) {
  if (!x) return "—";
  const s = String(x).slice(0, 10).split("-");
  return s.length === 3 ? `${s[2]}/${s[1]}/${s[0]}` : String(x);
}
export function dateTime(x: any) {
  if (!x) return "—";
  const d = new Date(x);
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
export function today() {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
