"use client";

import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Col, Estrela, Grafico, Mercado, MercadoSel, Msg, Table, Tk, noMercado, useData, useSelecao } from "@/components/ui";
import { date, num, pct } from "@/lib/fmt";

// Filtros SEPA (M = Minervini · A = adaptação nossa). Todos os marcados precisam passar.
type Filtro = { key: string; label: string; title: string; test: (r: any) => boolean };

export default function Fundamentos() {
  const sel = useSelecao();
  const q = useData(async () => {
    const [f, p, pr] = await Promise.all([
      supa().from("v_fund").select("*"),
      supa().from("precos").select("ticker,nome,setor,fech,rs_pct,mercado,tipo"),
      supa().from("v_params").select("key,value").in("key", ["EPS_CrescMin", "Rec_CrescMin", "Turn_Min", "Cod33_N", "Fund_NotaMin"]),
    ]);
    const err = f.error || p.error || pr.error;
    if (err) return { data: null, error: err };
    const px = new Map(((p.data as any[]) || []).map((r) => [r.ticker, r]));
    const par = Object.fromEntries(((pr.data as any[]) || []).map((r) => [r.key, Number(r.value)]));
    const rows = ((f.data as any[]) || []).map((r) => ({ ...(px.get(r.ticker) || {}), ...r }));
    return { data: { rows, par }, error: null };
  });

  const par: Record<string, number> = (q.data as any)?.par || {};
  const n33 = par.Cod33_N ?? 3;
  const filtros: Filtro[] = [
    { key: "nota_ok", label: `Nota ≥ ${par.Fund_NotaMin ?? 6}`, title: "Nota SEPA 0–10 (regra S3, A)", test: (r) => !!r.nota_ok },
    { key: "f_eps0", label: `EPS ≥ ${pct(par.EPS_CrescMin ?? 0.25, 0)}`, title: "Lucro por ação do último trimestre vs mesmo trimestre do ano anterior (M: superperformers 30–40%+). Turnaround também conta.", test: (r) => !!r.f_eps0 },
    { key: "f_acel", label: "EPS acelerando", title: "Crescimento do EPS no último trimestre maior que no anterior (M: aceleração em > 90% dos grandes vencedores)", test: (r) => !!r.f_acel },
    { key: "f_rec", label: `Receita ≥ ${pct(par.Rec_CrescMin ?? 0.2, 0)}`, title: "Receita a/a do último trimestre (M: a receita precisa acompanhar o lucro)", test: (r) => !!r.f_rec },
    { key: "f_rec_acel", label: "Receita acelerando", title: "Crescimento da receita no último trimestre maior que no anterior", test: (r) => !!r.f_rec_acel },
    { key: "f_marg", label: "Margem subindo", title: "Margem líquida do último trimestre acima da do mesmo trimestre do ano anterior", test: (r) => !!r.f_marg },
    { key: "codigo33", label: `Código 33 (${n33}T)`, title: `M: ${n33} trimestres seguidos de aceleração em lucro, receita e margem`, test: (r) => r.codigo33 === true },
    { key: "turnaround_m", label: "Turnaround", title: `M: lucro +${pct(par.Turn_Min ?? 1, 0)} em um dos 2 últimos trimestres, ou prejuízo virando lucro`, test: (r) => !!r.turnaround_m },
    { key: "f_surp", label: "Surpresa +", title: "Lucro acima da estimativa no último balanço (M)", test: (r) => !!r.f_surp },
    { key: "f_surp2", label: "2 surpresas +", title: "Lucro acima da estimativa nos 2 últimos balanços", test: (r) => !!r.f_surp2 },
    { key: "f_est", label: "Estimativas ↑", title: "Estimativa do ano revisada para cima em 30 dias (M). Dado do Yahoo, às vezes ausente.", test: (r) => !!r.f_est },
  ];

  const [on, setOn] = useState<string[]>(["f_eps0", "f_acel"]);
  const [busca, setBusca] = useState("");
  const [mkt, setMkt] = useState<Mercado>("todos");
  const toggle = (k: string) => setOn((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  const all: any[] = (q.data as any)?.rows || [];
  const rows = useMemo(() => {
    const ativos = filtros.filter((f) => on.includes(f.key));
    const s = busca.trim().toUpperCase();
    return all.filter((r) => noMercado(r, mkt) && ativos.every((f) => f.test(r)))
      .filter((r) => !s || r.ticker.includes(s) || (r.nome || "").toUpperCase().includes(s) || (r.setor || "").toUpperCase().includes(s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, on, busca, par, mkt]);

  const seq = (n: any, max: any) => (n === null || n === undefined ? "—" : <span className={n >= n33 ? "ok" : n === 0 && max > 0 ? "bad" : ""} title={`${n} de ${max ?? 0} trimestres avaliáveis`}>{n}/{n33}</span>);
  const g = (v: any) => <span className={v === null || v === undefined ? "" : v >= (par.EPS_CrescMin ?? 0.25) ? "ok" : v < 0 ? "bad" : ""}>{pct(v, 0)}</span>;
  const cols: Col[] = [
    { key: "star", label: "★", align: "center", sortValue: (r) => sel.has(r.ticker), render: (r) => <Estrela t={r.ticker} sel={sel} />, title: "Isolar em Candidatas" },
    { key: "ticker", label: "Ticker", render: (r) => <Tk r={r} /> },
    { key: "setor", label: "Setor", render: (r) => <span className="muted">{(r.setor || "").slice(0, 22)}</span> },
    { key: "rs_pct", label: "RS", align: "right" },
    { key: "nota", label: "Nota", align: "right", render: (r) => <b className={r.nota_ok ? "ok" : "bad"}>{num(r.nota, 0)}</b> },
    { key: "epsg_q0", label: "EPS Q0", align: "right", render: (r) => g(r.epsg_q0), title: "EPS a/a do último trimestre" },
    { key: "epsg_q1", label: "Q-1", align: "right", render: (r) => g(r.epsg_q1) },
    { key: "epsg_q2", label: "Q-2", align: "right", render: (r) => g(r.epsg_q2) },
    { key: "eps_acel_n", label: "Acel. EPS", align: "center", render: (r) => seq(r.eps_acel_n, r.eps_acel_n_max), title: "Trimestres seguidos com o crescimento do EPS acelerando" },
    { key: "recg_q0", label: "Rec. Q0", align: "right", render: (r) => pct(r.recg_q0, 0), title: "Receita a/a do último trimestre" },
    { key: "recg_q1", label: "Q-1", align: "right", render: (r) => pct(r.recg_q1, 0) },
    { key: "rec_acel_n", label: "Acel. rec.", align: "center", render: (r) => seq(r.rec_acel_n, r.rec_acel_n_max), title: "Trimestres seguidos com a receita acelerando" },
    { key: "margliq_q0", label: "Marg. líq.", align: "right", render: (r) => <span title={`mesmo trimestre do ano anterior: ${pct(r.margliq_q4, 1)}`}>{pct(r.margliq_q0, 1)}</span> },
    { key: "marg_n", label: "Marg. ↑", align: "center", render: (r) => seq(r.marg_n, r.marg_n_max), title: "Trimestres seguidos com margem líquida acima do mesmo trimestre do ano anterior" },
    { key: "codigo33", label: "Cód. 33", align: "center", render: (r) => <Bool v={r.codigo33} />, title: `${n33} trimestres de aceleração em lucro, receita e margem (— = dados insuficientes)` },
    { key: "turnaround_m", label: "Turn.", align: "center", render: (r) => (r.turnaround_m ? <span className="ok">✓</span> : <span className="muted">·</span>) },
    { key: "surpresa_q0", label: "Surpresa", align: "right", render: (r) => <span title={`anterior: ${pct(r.surpresa_q1, 0)}`} className={r.surpresa_q0 > 0 ? "ok" : r.surpresa_q0 < 0 ? "bad" : ""}>{pct(r.surpresa_q0, 0)}</span> },
    { key: "f_est", label: "Estim. ↑", align: "center", render: (r) => <Bool v={r.estrev_0y_30d === null && r.estrev_up30 === null ? null : r.f_est} />, title: "Estimativa do ano revisada para cima em 30 dias" },
    { key: "dias_balanco", label: "Balanço", align: "right", render: (r) => (r.prox_balanco ? <span className={r.alerta_balanco ? "warn" : ""} title={date(r.prox_balanco)}>{r.dias_balanco} d</span> : "—") },
    { key: "fonte_dre", label: "Fonte", render: (r) => <span className="muted small" title={`${r.trim_dre ?? "?"} trimestres de DRE`}>{r.fonte_dre || "—"}</span> },
    { key: "acao", label: "", render: (r) => <Grafico t={r.ticker} m={r.mercado} /> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Fundamentos (SEPA)</h1>
          <p>Critérios de lucro e receita de Minervini nas ações que passaram no Trend Template. Marque os filtros: a lista mostra quem passa em todos.</p>
        </div>
        <div className="row">
          <MercadoSel v={mkt} set={setMkt} />
          <input style={{ width: 200 }} placeholder="Buscar ticker, nome, setor" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <div className="chips">
        {filtros.map((f) => (
          <button key={f.key} className={on.includes(f.key) ? "on" : ""} title={f.title} onClick={() => toggle(f.key)}>{f.label}</button>
        ))}
        {on.length > 0 && <button className="limpar" onClick={() => setOn([])}>limpar</button>}
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length} empty={all.length ? "Nenhuma ação passa em todos os filtros marcados." : "Sem fundamentos no banco ainda (rode a triagem)."} />
      {!q.loading && rows.length > 0 && (
        <>
          <p className="muted small">{rows.length} de {all.length} ações com fundamentos</p>
          <Table cols={cols} rows={rows} initialSort={{ key: "nota", dir: -1 }} rowClass={(r) => (r.codigo33 ? "hl" : "")} />
        </>
      )}
      <p className="note">
        Nota (0–10) = regra S3: EPS ≥ mínimo (2), trimestre anterior (1), aceleração (2), receita (2), margem (1), surpresa (1), estimativas (1). Os demais filtros não mudam a nota.
        Código 33 e “acel.” contam trimestres seguidos a partir do mais recente; “—” = dados insuficientes. Linha verde = Código 33.
        Receita e margem: SEC (10-Q/10-K) + Yahoo no trimestre mais recente; EPS e surpresas: Yahoo. P/L não é filtro (M).
        B3: só Yahoo (sem SEC; poucos trimestres e EPS às vezes ausente → muitos “—”). ETFs não têm fundamentos.
      </p>
    </>
  );
}
