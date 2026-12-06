"use client";

import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Col, Estoc, Estrela, Grafico, Mercado, MercadoSel, Msg, Table, Tk, noMercado, useData, useSelecao } from "@/components/ui";
import { date, num, pct } from "@/lib/fmt";

// Melhores (A: só exibição, ordem e filtros; não muda o funil).
// Base: ações em tendência de alta (Trend Template critérios 1–7). Junta nota técnica, nota de fundamentos e estocástico
// para achar ações em tendência, com bons fundamentos, recuando dentro da tendência.
const SEPA: [string, string][] = [
  ["f_eps0", "EPS ≥ mínimo"], ["f_acel", "EPS acelerando"], ["f_rec", "Receita ≥ mínimo"], ["f_rec_acel", "Receita acelerando"],
  ["f_marg", "Margem subindo"], ["codigo33", "Código 33"], ["f_surp", "Surpresa +"], ["f_est", "Estimativas ↑"],
];
const CRIT: [string, string][] = [
  ["c1", "Preço > MM150 e MM200"], ["c2", "MM150 > MM200"], ["c3", "MM200 subindo ≥ 1 mês"], ["c4", "MM50 > MM150 > MM200"],
  ["c5", "Preço > MM50"], ["c6", "≥ 30% acima da mín. 52s"], ["c7", "≤ 25% da máx. 52s"], ["c8", "RS ≥ mínimo"],
  ["c3_pref", "MM200 subindo ≥ 4 meses"], ["rs_alvo", "RS no alvo"],
];
type Filtro = { key: string; label: string; title: string; test: (r: any) => boolean };
const FILTROS: Filtro[] = [
  { key: "tt8", label: "TT 8/8", title: "Passa nos 8 critérios do Trend Template (M). Na B3, vale o T-long (regra 1b)", test: (r) => !!r.tend_ok },
  { key: "fund", label: "Bons fundamentos", title: "Nota de fundamentos ≥ Fund_NotaMin. ETF não tem fundamentos (n/a) e passa", test: (r) => !!r.nota_ok || r.tipo === "etf" },
  { key: "recuo", label: "Em recuo", title: "Estocástico lento sobrevendido (≤ Stoch_Sobrevendido): recuando dentro da tendência (A)", test: (r) => !!r.stoch_sobrevendido },
  { key: "virando", label: "Virando para cima", title: "%K do estocástico subiu e está acima do %D (A)", test: (r) => !!r.stoch_virando },
  { key: "opc", label: "Opções líquidas", title: "Opção ITM passa nos filtros de spread, OI e vencimento. B3: sem fonte de opções (n/a) — passa e se confere no Profit", test: (r) => !!r.opc_ok || r.mercado === "BR" },
];

export default function Melhores() {
  const sel = useSelecao();
  const [on, setOn] = useState<string[]>(["tt8", "fund"]);
  const [busca, setBusca] = useState("");
  const [mkt, setMkt] = useState<Mercado>("todos");
  const toggle = (k: string) => setOn((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  const q = useData(async () => {
    const [t, f, o] = await Promise.all([
      supa().from("v_tt").select("ticker,nome,setor,fech,mm50,rs_pct,rs_alvo,da_max52,c1,c2,c3,c3_pref,c4,c5,c6,c7,c8,tt7,tt8,stoch_k,stoch_d,stoch_k_ant,stoch_sobrevendido,stoch_sobrecomprado,stoch_virando,mercado,tipo,tlong,tend_ok")
        .or("tt7.eq.true,tend_ok.eq.true").order("rs_pct", { ascending: false, nullsFirst: false }).limit(1000),
      supa().from("v_fund").select("ticker,nota,nota_ok,epsg_q0,recg_q0,prox_balanco,dias_balanco,alerta_balanco,f_eps0,f_acel,f_rec,f_rec_acel,f_marg,codigo33,f_surp,f_est"),
      supa().from("v_opc").select("ticker,opc_ok,veiculo,iv_alta"),
    ]);
    const err = t.error || f.error || o.error;
    if (err) return { data: null, error: err };
    const fm = new Map(((f.data as any[]) || []).map((r) => [r.ticker, r]));
    const om = new Map(((o.data as any[]) || []).map((r) => [r.ticker, r]));
    const rows = ((t.data as any[]) || []).map((r) => {
      const x: any = { ...r, ...(om.get(r.ticker) || {}), ...(fm.get(r.ticker) || {}) };
      x.tec = CRIT.filter(([k]) => r[k] === true).length; // 0–10
      x.tec_txt = CRIT.map(([k, l]) => `${r[k] ? "✓" : "✗"} ${l}`).join("\n");
      const tem = fm.has(r.ticker);
      x.sepa_n = tem ? SEPA.filter(([k]) => x[k] === true).length : null;
      x.sepa_txt = r.tipo === "etf" ? "ETF: sem fundamentos (n/a)" : tem ? SEPA.map(([k, l]) => `${x[k] === true ? "✓" : "✗"} ${l}`).join("\n") : "fundamentos não buscados (RS abaixo de RS_MinBusca ou fora do TT 8/8)";
      x.vs_mm50 = r.fech && r.mm50 ? r.fech / r.mm50 - 1 : null;
      x.soma = x.tec + (x.nota ?? 0);
      return x;
    });
    return { data: rows, error: null };
  });

  const all: any[] = (q.data as any[]) || [];
  const rows = useMemo(() => {
    const ativos = FILTROS.filter((f) => on.includes(f.key));
    const s = busca.trim().toUpperCase();
    return all.filter((r) => noMercado(r, mkt) && ativos.every((f) => f.test(r)))
      .filter((r) => !s || r.ticker.includes(s) || (r.nome || "").toUpperCase().includes(s) || (r.setor || "").toUpperCase().includes(s))
      .sort((a, b) => b.soma - a.soma || (a.stoch_k ?? 999) - (b.stoch_k ?? 999));
  }, [all, on, busca, mkt]);

  const cols: Col[] = [
    { key: "star", label: "★", align: "center", sortValue: (r) => sel.has(r.ticker), render: (r) => <Estrela t={r.ticker} sel={sel} />, title: "Isolar em Candidatas" },
    { key: "ticker", label: "Ticker", render: (r) => <Tk r={r} /> },
    { key: "setor", label: "Setor", render: (r) => <span className="muted">{(r.setor || "").slice(0, 22)}</span> },
    { key: "tec", label: "Nota técnica", align: "center", title: "0–10: os 8 critérios do Trend Template + MM200 subindo há 4 meses + RS no alvo (A)",
      render: (r) => <b className={r.tec >= 9 ? "ok" : ""} title={r.tec_txt}>{r.tec}</b> },
    { key: "nota", label: "Nota fund.", align: "center", title: "Nota SEPA 0–10 (regra S3)",
      render: (r) => r.tipo === "etf" ? <span className="muted" title={r.sepa_txt}>n/a</span> : r.nota === null || r.nota === undefined ? <span className="muted" title={r.sepa_txt}>—</span> : <b className={r.nota_ok ? "ok" : "bad"} title={r.sepa_txt}>{num(r.nota, 0)}</b> },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} />, title: "Estocástico lento de 8. Verde = sobrevendido (recuo); ↑ = virando para cima" },
    { key: "vs_mm50", label: "vs MM50", align: "right", render: (r) => <span className={r.vs_mm50 !== null && r.vs_mm50 < 0 ? "warn" : ""}>{pct(r.vs_mm50, 1)}</span>, title: "Distância do preço à média de 50 dias: perto de 0 = recuo até a média" },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <span className={r.rs_alvo ? "ok" : ""}>{r.rs_pct ?? "—"}</span> },
    { key: "da_max52", label: "vs máx 52s", align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "sepa_n", label: "SEPA", align: "center", title: "Quantas das 8 checagens SEPA a ação cumpre", render: (r) => r.sepa_n === null ? <span className="muted">—</span> : <span title={r.sepa_txt}>{r.sepa_n}/8</span> },
    { key: "epsg_q0", label: "EPS a/a", align: "right", render: (r) => pct(r.epsg_q0, 0) },
    { key: "recg_q0", label: "Receita a/a", align: "right", render: (r) => pct(r.recg_q0, 0) },
    { key: "opc_ok", label: "Opções", align: "center", render: (r) => r.mercado === "BR" && r.opc_ok === undefined ? <span className="muted" title="B3: sem fonte gratuita de opções — conferir no Profit">n/a</span> : <Bool v={r.opc_ok} /> },
    { key: "dias_balanco", label: "Balanço", align: "right", render: (r) => r.prox_balanco ? <span className={r.alerta_balanco ? "warn" : ""} title={date(r.prox_balanco)}>{r.dias_balanco} d</span> : "—" },
    { key: "acao", label: "", render: (r) => <Grafico t={r.ticker} m={r.mercado} /> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Melhores — técnica + fundamentos</h1>
          <p>Ações em tendência de alta com nota técnica, nota de fundamentos e estocástico lado a lado. Marque “Em recuo” para achar as boas que estão recuando dentro da tendência; ★ isola em Candidatas.</p>
        </div>
        <div className="row">
          <MercadoSel v={mkt} set={setMkt} />
          <input style={{ width: 200 }} placeholder="Buscar ticker, nome, setor" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <div className="chips">
        {FILTROS.map((f) => <button key={f.key} className={on.includes(f.key) ? "on" : ""} title={f.title} onClick={() => toggle(f.key)}>{f.label}</button>)}
        {on.length > 0 && <button className="limpar" onClick={() => setOn([])}>limpar</button>}
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length}
        empty={all.length ? "Nenhuma ação passa em todos os filtros marcados. Tire um filtro para ver as mais próximas." : "Sem dados de triagem ainda."} />
      {!q.loading && rows.length > 0 && (
        <>
          <p className="muted small">{rows.length} de {all.length} ações em tendência (critérios 1–7) · ordem: nota técnica + nota de fundamentos, depois o estocástico mais baixo</p>
          <Table cols={cols} rows={rows} rowClass={(r) => (r.stoch_sobrevendido && (r.nota_ok || r.tipo === "etf") && r.tend_ok ? "hl" : "")} />
        </>
      )}
      <p className="note">
        Nota técnica (A) = 1 ponto por critério do Trend Template (C1–C8, M) + MM200 subindo há 4 meses (M, preferência) + RS no alvo (A), de 0 a 10. Nota de fundamentos = regra S3 (A, 0–10).
        Em recuo = estocástico lento de 8 sobrevendido (critério do Fernando, A). Linha verde = TT 8/8 + bons fundamentos + em recuo.
        Fundamentos só existem para as ações buscadas pelo script (TT 8/8 com RS ≥ RS_MinBusca; na B3, T-long); as demais aparecem com “—”.
        B3 (A): tendência pelo T-long (regra 1b), RS calculado só entre ações da B3, fundamentos só pelo Yahoo, opções sem fonte (n/a). ETF: sem fundamentos (n/a).
      </p>
    </>
  );
}
