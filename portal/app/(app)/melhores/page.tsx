"use client";

import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Col, Estoc, Msg, Table, useData } from "@/components/ui";
import { date, num, pct } from "@/lib/fmt";

// Resumo técnica + fundamentos (A: só exibição e ordem; não cria regra nova).
// Base: ações com TT 8/8 (v_candidatas) + checagens SEPA de v_fund.
const SEPA: [string, string][] = [
  ["f_eps0", "EPS ≥ mínimo"],
  ["f_acel", "EPS acelerando"],
  ["f_rec", "Receita ≥ mínimo"],
  ["f_rec_acel", "Receita acelerando"],
  ["f_marg", "Margem subindo"],
  ["codigo33", "Código 33"],
  ["f_surp", "Surpresa +"],
  ["f_est", "Estimativas ↑"],
];

export default function Melhores() {
  const [tudo, setTudo] = useState(true);
  const [sobrevendido, setSobrevendido] = useState(false);
  const q = useData(async () => {
    const [c, f] = await Promise.all([
      supa().from("v_candidatas").select("*"),
      supa().from("v_fund").select("ticker,f_eps0,f_acel,f_rec,f_rec_acel,f_marg,codigo33,f_surp,f_est"),
    ]);
    const err = c.error || f.error;
    if (err) return { data: null, error: err };
    const fm = new Map(((f.data as any[]) || []).map((r) => [r.ticker, r]));
    const rows = ((c.data as any[]) || []).map((r) => {
      const x: any = { ...r, ...(fm.get(r.ticker) || {}) };
      const tem = fm.has(r.ticker);
      const ok = SEPA.filter(([k]) => x[k] === true);
      x.sepa_n = tem ? ok.length : null;
      x.sepa_txt = tem ? SEPA.map(([k, l]) => `${x[k] === true ? "✓" : "✗"} ${l}`).join("\n") : "sem fundamentos buscados";
      x.tec_n = 1 + (r.rs_alvo ? 1 : 0) + (r.c3_pref ? 1 : 0);
      return x;
    });
    return { data: rows, error: null };
  });

  const all: any[] = (q.data as any[]) || [];
  const rows = useMemo(() => {
    const r = all.filter((x) => (!tudo || x.candidata) && (!sobrevendido || x.stoch_sobrevendido));
    // Ordem: passa em tudo primeiro, depois mais checagens SEPA, depois técnica, depois RS.
    return [...r].sort((a, b) =>
      Number(!!b.candidata) - Number(!!a.candidata) ||
      (b.sepa_n ?? -1) - (a.sepa_n ?? -1) ||
      b.tec_n - a.tec_n ||
      (b.rs_pct ?? 0) - (a.rs_pct ?? 0));
  }, [all, tudo, sobrevendido]);
  const nTudo = all.filter((x) => x.candidata).length;

  const cols: Col[] = [
    { key: "ticker", label: "Ticker", render: (r) => <b>{r.ticker}</b> },
    { key: "setor", label: "Setor", render: (r) => <span className="muted">{(r.setor || "").slice(0, 22)}</span> },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <b className={r.rs_alvo ? "ok" : ""}>{r.rs_pct ?? "—"}</b> },
    { key: "da_max52", label: "vs máx 52s", align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} /> },
    { key: "tec_n", label: "Técnica", align: "center", title: "TT 8/8 (sempre) + RS no alvo + MM200 subindo há 4 meses",
      render: (r) => <span className={r.tec_n === 3 ? "ok" : ""} title={`✓ TT 8/8\n${r.rs_alvo ? "✓" : "✗"} RS no alvo\n${r.c3_pref ? "✓" : "✗"} MM200 subindo há 4 meses`}>{r.tec_n}/3</span> },
    { key: "nota", label: "Nota", align: "right", render: (r) => r.nota === null || r.nota === undefined ? "—" : <b className={r.nota_ok ? "ok" : "bad"}>{num(r.nota, 0)}</b> },
    { key: "sepa_n", label: "SEPA", align: "center", title: "Quantas das 8 checagens SEPA a ação cumpre (toque/passe o mouse para ver quais)",
      render: (r) => r.sepa_n === null ? <span className="muted">—</span> : <span className={r.sepa_n >= 6 ? "ok" : r.sepa_n <= 2 ? "bad" : ""} title={r.sepa_txt}>{r.sepa_n}/8</span> },
    { key: "epsg_q0", label: "EPS a/a", align: "right", render: (r) => pct(r.epsg_q0, 0) },
    { key: "recg_q0", label: "Receita a/a", align: "right", render: (r) => pct(r.recg_q0, 0) },
    { key: "opc_ok", label: "Opções", align: "center", render: (r) => <Bool v={r.opc_ok} /> },
    { key: "veiculo", label: "Veículo", render: (r) => r.veiculo && r.veiculo !== "—" ? <span className={r.iv_alta ? "warn" : ""}>{r.veiculo}</span> : "—" },
    { key: "dias_balanco", label: "Balanço", align: "right", render: (r) => r.prox_balanco ? <span className={r.alerta_balanco ? "warn" : ""} title={date(r.prox_balanco)}>{r.dias_balanco} d</span> : "—" },
    { key: "acao", label: "", render: (r) => <a className="btn ghost sm" href={`https://www.tradingview.com/chart/?symbol=${r.ticker}`} target="_blank" rel="noreferrer">gráfico</a> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Melhores — técnica + fundamentos</h1>
          <p>Um resumo para chegar nas que passam em tudo: Trend Template, fundamentos e opções numa linha só, das mais completas para as menos.</p>
        </div>
        <div className="row">
          <button className={sobrevendido ? "" : "ghost"} onClick={() => setSobrevendido(!sobrevendido)} title="Mostrar só ações com estocástico lento sobrevendido">
            {sobrevendido ? "✓ " : ""}Sobrevendidas
          </button>
          <div className="seg">
            <button className={tudo ? "on" : ""} onClick={() => setTudo(true)}>Passam em tudo ({nTudo})</button>
            <button className={!tudo ? "on" : ""} onClick={() => setTudo(false)}>Todas com TT 8/8 ({all.length})</button>
          </div>
        </div>
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length}
        empty={tudo ? "Nenhuma ação passa em tudo hoje. Veja 'Todas com TT 8/8', ordenadas pelas mais completas." : "Nenhuma ação passa no Trend Template hoje."} />
      {!q.loading && rows.length > 0 && <Table cols={cols} rows={rows} rowClass={(r) => (r.candidata ? (r.sepa_n >= 6 ? "hl" : "") : "dim")} />}
      <p className="note">
        Passa em tudo = TT 8/8 + nota de fundamentos ≥ mínimo + opções líquidas (o mesmo critério de Candidatas). Ordem: passa em tudo → mais checagens SEPA → técnica → RS.
        Técnica: TT 8/8, RS no alvo e MM200 subindo há 4 meses (M). SEPA: EPS ≥ mínimo, EPS acelerando, receita ≥ mínimo, receita acelerando, margem subindo, Código 33, surpresa e estimativas (M).
        Linha verde = passa em tudo com 6 ou mais checagens SEPA. O resumo e a ordem são adaptação nossa (A): não mudam quem é candidata.
      </p>
    </>
  );
}
