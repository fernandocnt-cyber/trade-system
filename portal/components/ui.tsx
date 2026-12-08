"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

// ---------------------------------------------------------------- data hook
export function useData<T = any>(fn: () => Promise<{ data: T | null; error: any }>, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await fn();
    setError(error ? error.message || String(error) : null);
    setData(data);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load };
}

// ---------------------------------------------------------------- small pieces
export function Bool({ v, label }: { v: any; label?: string }) {
  if (v === null || v === undefined || v === "") return <span className="muted">—</span>;
  return <span className={v ? "ok" : "bad"}>{v ? "✓" : "✗"}{label ? " " + label : ""}</span>;
}

export function Badge({ tone = "neutral", children }: { tone?: "ok" | "bad" | "warn" | "neutral" | "info"; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Card({ title, children, right }: { title?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      {(title || right) && (
        <div className="card-h">
          <h3>{title}</h3>
          <div>{right}</div>
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className={`stat ${tone || ""}`}>
      <div className="stat-l">{label}</div>
      <div className="stat-v">{value}</div>
      {sub && <div className="stat-s">{sub}</div>}
    </div>
  );
}

export function Msg({ error, loading, empty, n }: { error?: string | null; loading?: boolean; empty?: string; n?: number }) {
  if (error) return <div className="alert bad">Erro: {error}</div>;
  if (loading) return <div className="muted pad">Carregando…</div>;
  if (n === 0 && empty) return <div className="muted pad">{empty}</div>;
  return null;
}

// ---------------------------------------------------------------- table
export type Col = {
  key: string;
  label: ReactNode;
  render?: (row: any) => ReactNode;
  sortValue?: (row: any) => any;
  align?: "left" | "right" | "center";
  title?: string;
  w?: number;
};

export function Table({ cols, rows, initialSort, rowClass, max = 2000 }: {
  cols: Col[];
  rows: any[];
  initialSort?: { key: string; dir: 1 | -1 };
  rowClass?: (r: any) => string;
  max?: number;
}) {
  const [sort, setSort] = useState(initialSort || null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = cols.find((c) => c.key === sort.key);
    const get = col?.sortValue || ((r: any) => r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x > y ? 1 : -1) * sort.dir;
    });
  }, [rows, sort, cols]);
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            {cols.map((c) => (
              <th
                key={c.key}
                title={c.title}
                style={{ textAlign: c.align || "left", minWidth: c.w }}
                onClick={() => setSort((s) => (s && s.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: -1 }))}
              >
                {c.label}
                {sort?.key === c.key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, max).map((r, i) => (
            <tr key={r.id ?? r.ticker ?? i} className={rowClass ? rowClass(r) : ""}>
              {cols.map((c) => (
                <td key={c.key} style={{ textAlign: c.align || "left" }}>
                  {c.render ? c.render(r) : r[c.key] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length > max && <div className="muted pad">Mostrando {max} de {sorted.length}.</div>}
    </div>
  );
}

// ---------------------------------------------------------------- form fields
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-l">{label}</span>
      {children}
      {hint && <span className="field-h">{hint}</span>}
    </label>
  );
}

export function NumInput({ value, onChange, step = "any", pctMode = false, placeholder }: {
  value: any;
  onChange: (v: number | null) => void;
  step?: string;
  pctMode?: boolean;
  placeholder?: string;
}) {
  const shown = value === null || value === undefined || value === "" ? "" : pctMode ? +(Number(value) * 100).toFixed(4) : value;
  return (
    <input
      type="number"
      step={step}
      value={shown}
      placeholder={placeholder}
      onChange={(e) => {
        const s = e.target.value;
        if (s === "") return onChange(null);
        const n = Number(s);
        onChange(pctMode ? n / 100 : n);
      }}
    />
  );
}

// ---------------------------------------------------------------- estocástico lento (A)
// Mostra o %K lento; verde = sobrevendido, amarelo = sobrecomprado, ↑ = virando para cima (%K subiu e está acima do %D).
export function Estoc({ r }: { r: any }) {
  const k = r.stoch_k;
  if (k === null || k === undefined) return <span className="muted">—</span>;
  const f = (x: any) => (x === null || x === undefined ? "—" : Number(x).toFixed(0));
  const title = `%K lento ${f(k)} · %D ${f(r.stoch_d)} · %K ontem ${f(r.stoch_k_ant)}`
    + (r.stoch_sobrevendido ? " · sobrevendido" : r.stoch_sobrecomprado ? " · sobrecomprado" : "")
    + (r.stoch_virando ? " · virando para cima" : "");
  const v = <>{f(k)}{r.stoch_virando ? " ↑" : ""}</>;
  if (r.stoch_sobrevendido) return <span title={title}><Badge tone="ok">{v}</Badge></span>;
  return <span title={title} className={r.stoch_sobrecomprado ? "warn" : ""}>{v}</span>;
}

// ---------------------------------------------------------------- gráfico e seleção pessoal
export function Grafico({ t, m }: { t: string; m?: string }) {
  const sym = m === "BR" ? `BMFBOVESPA:${t}` : t;
  return (
    <a className="graf" href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(sym)}`} target="_blank" rel="noreferrer" title={`Abrir o gráfico de ${t} no TradingView`} aria-label={`gráfico de ${t}`}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1.5 14.5h13" /><path d="M2.5 11l3.5-4 3 2.5 4.5-6" /><path d="M10.5 3.5h3v3" />
      </svg>
    </a>
  );
}

// Texto longo cortado com reticências; o texto inteiro aparece ao passar o mouse
export function Trunc({ v, w = 140, muted = true }: { v: any; w?: number; muted?: boolean }) {
  if (v === null || v === undefined || v === "") return <span className="muted">—</span>;
  return <span className={`trunc ${muted ? "muted" : ""}`} style={{ maxWidth: w }} title={String(v)}>{v}</span>;
}

// Ticker com etiqueta de mercado/tipo (B3, ETF)
export function Tk({ r }: { r: any }) {
  return (
    <>
      <b>{r.ticker}</b>
      {r.mercado === "BR" && <span className="badge info" style={{ marginLeft: 4, fontSize: 10, padding: "0 5px" }} title="Ação/ETF da B3 (preços em R$)">B3</span>}
      {r.tipo === "etf" && <span className="badge neutral" style={{ marginLeft: 4, fontSize: 10, padding: "0 5px" }} title="ETF: sem fundamentos (n/a)">ETF</span>}
    </>
  );
}

// Filtro de mercado: todos, ações EUA, B3 ou ETFs
export type Mercado = "todos" | "US" | "BR" | "etf";
export const MERCADOS: [Mercado, string][] = [["todos", "Todos"], ["US", "EUA"], ["BR", "B3"], ["etf", "ETFs"]];
export function noMercado(r: any, m: Mercado) {
  if (m === "todos") return true;
  if (m === "etf") return r.tipo === "etf";
  return (r.mercado || "US") === m;
}
export function MercadoSel({ v, set }: { v: Mercado; set: (m: Mercado) => void }) {
  return (
    <div className="chips" style={{ margin: 0 }}>
      {MERCADOS.map(([k, l]) => <button key={k} className={v === k ? "on" : ""} onClick={() => set(k)}>{l}</button>)}
    </div>
  );
}

// Lista pessoal (tabela `selecao`, tela Candidatas): ★ em qualquer tela inclui ou tira a ação.
export function useSelecao() {
  const [set, setSet] = useState<Set<string>>(new Set());
  const load = useCallback(async () => {
    const { supa } = await import("@/lib/supabase/client");
    const { data } = await supa().from("selecao").select("ticker");
    setSet(new Set(((data as any[]) || []).map((r) => r.ticker)));
  }, []);
  useEffect(() => { load(); }, [load]);
  const toggle = useCallback(async (t: string) => {
    const { supa } = await import("@/lib/supabase/client");
    const tem = set.has(t);
    setSet((s) => { const n = new Set(s); tem ? n.delete(t) : n.add(t); return n; });
    const { error } = tem ? await supa().from("selecao").delete().eq("ticker", t) : await supa().from("selecao").insert({ ticker: t });
    if (error) load();
  }, [set, load]);
  return { has: (t: string) => set.has(t), toggle, n: set.size, tickers: set, reload: load };
}

export function Estrela({ t, sel }: { t: string; sel: ReturnType<typeof useSelecao> }) {
  const on = sel.has(t);
  return (
    <button className={`star ${on ? "on" : ""}`} title={on ? "Tirar de Candidatas" : "Isolar em Candidatas"} aria-pressed={on} onClick={() => sel.toggle(t)}>
      {on ? "★" : "☆"}
    </button>
  );
}

// ---------------------------------------------------------------- temas: performance relativa (A)
// Retorno relativo (ex.: ação ÷ mercado − 1). Verde acima, vermelho abaixo; fundo mais forte quanto maior a diferença.
export function Rel({ v, d = 1 }: { v: any; d?: number }) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return <span className="muted">—</span>;
  const x = Number(v);
  const a = Math.min(Math.abs(x) / 0.3, 1) * 0.35 + 0.05;
  const bg = x >= 0 ? `rgba(63, 185, 80, ${a})` : `rgba(240, 93, 93, ${a})`;
  const s = (x > 0 ? "+" : "") + (x * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%";
  return <span className="rel" style={{ background: bg }}>{s}</span>;
}

export const PERIODOS: [string, string][] = [["1s", "1 sem"], ["1m", "1 mês"], ["3m", "3 meses"], ["6m", "6 meses"], ["12m", "12 meses"]];
export function PeriodoSel({ v, set }: { v: string; set: (p: string) => void }) {
  return (
    <div className="chips" style={{ margin: 0 }}>
      {PERIODOS.map(([k, l]) => <button key={k} className={v === k ? "on" : ""} onClick={() => set(k)}>{l}</button>)}
    </div>
  );
}
