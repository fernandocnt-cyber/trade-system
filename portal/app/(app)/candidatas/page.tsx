"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Col, Estoc, Estrela, Grafico, Msg, Table, Tk, useData, useSelecao } from "@/components/ui";
import { date, int, num, pct } from "@/lib/fmt";

// Candidatas = a lista pessoal do Fernando (tabela `selecao`): ações isoladas com ★ em Triagem, Fundamentos ou Melhores.
export default function Candidatas() {
  const sel = useSelecao();
  const [sobrevendido, setSobrevendido] = useState(false);
  const chave = [...sel.tickers].sort().join(",");
  const q = useData(async () => {
    const s = await supa().from("selecao").select("ticker,incluida_em");
    if (s.error) return { data: null, error: s.error };
    const lista = (s.data as any[]) || [];
    const tk = lista.map((r) => r.ticker);
    if (!tk.length) return { data: [], error: null };
    const [t, f, o] = await Promise.all([
      supa().from("v_tt").select("ticker,setor,fech,rs_pct,rs_alvo,da_max52,tt8,n_ok,stoch_k,stoch_d,stoch_k_ant,stoch_sobrevendido,stoch_sobrecomprado,stoch_virando,mercado,tipo,tlong,tend_ok").in("ticker", tk),
      supa().from("v_fund").select("ticker,nota,nota_ok,epsg_q0,recg_q0,codigo33,turnaround_m,prox_balanco,dias_balanco,alerta_balanco").in("ticker", tk),
      supa().from("v_opc").select("ticker,vencimento,itm_strike,itm_delta,itm_mid,itm_spread_pct,itm_oi,iv_hv,iv_alta,opc_ok,veiculo").in("ticker", tk),
    ]);
    const err = t.error || f.error || o.error;
    if (err) return { data: null, error: err };
    const m = (d: any) => new Map(((d as any[]) || []).map((r) => [r.ticker, r]));
    const tm = m(t.data), fm = m(f.data), om = m(o.data);
    const rows = lista.map((r) => {
      const x: any = { ...r, ...(tm.get(r.ticker) || {}), ...(om.get(r.ticker) || {}), ...(fm.get(r.ticker) || {}) };
      // B3/ETF (A): ETF não tem fundamentos; B3 não tem fonte de opções → esses filtros não se aplicam
      x.tudo = !!((x.tend_ok ?? x.tt8) && (x.nota_ok || x.tipo === "etf") && (x.opc_ok || x.mercado === "BR"));
      return x;
    });
    return { data: rows, error: null };
  }, [chave]);
  const rows = useMemo(() => ((q.data as any[]) || []).filter((r) => sel.has(r.ticker) && (!sobrevendido || r.stoch_sobrevendido)), [q.data, sobrevendido, sel]);

  const cols: Col[] = [
    { key: "star", label: "★", align: "center", render: (r) => <Estrela t={r.ticker} sel={sel} />, title: "Tirar da lista" },
    { key: "ticker", label: "Ticker", render: (r) => <span id={r.ticker}><Tk r={r} /></span> },
    { key: "setor", label: "Setor", render: (r) => <span className="muted">{r.setor}</span> },
    { key: "fech", label: "Fech.", align: "right", render: (r) => num(r.fech) },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <b className={r.rs_alvo ? "ok" : ""}>{r.rs_pct ?? "—"}</b> },
    { key: "n_ok", label: "TT", align: "center", render: (r) => r.n_ok === undefined ? "—" : r.mercado === "BR" && !r.tt8 && r.tlong ? <span className="ok" title="T-long da B3 (regra 1b)">T-long</span> : <span className={r.tt8 ? "ok" : ""}>{r.n_ok}/8</span>, title: "Critérios do Trend Template cumpridos hoje (B3: T-long)" },
    { key: "da_max52", label: "vs máx 52s", align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} />, title: "Estocástico lento de 8. Verde = sobrevendido; ↑ = virando para cima (A)" },
    { key: "nota", label: "Nota fund.", align: "right", render: (r) => r.tipo === "etf" ? <span className="muted" title="ETF: sem fundamentos">n/a</span> : r.nota === null || r.nota === undefined ? "—" : <b className={r.nota_ok ? "ok" : "bad"}>{num(r.nota, 0)}</b> },
    { key: "epsg_q0", label: "EPS a/a", align: "right", render: (r) => pct(r.epsg_q0, 0) },
    { key: "recg_q0", label: "Receita a/a", align: "right", render: (r) => pct(r.recg_q0, 0) },
    { key: "codigo33", label: "Cód. 33", align: "center", render: (r) => <Bool v={r.codigo33} /> },
    { key: "turnaround_m", label: "Turn.", align: "center", render: (r) => (r.turnaround_m ? <span className="ok">✓</span> : <span className="muted">·</span>) },
    { key: "dias_balanco", label: "Balanço", align: "right", render: (r) => r.prox_balanco ? <span className={r.alerta_balanco ? "warn" : ""} title={date(r.prox_balanco)}>{r.dias_balanco} d</span> : "—" },
    { key: "vencimento", label: "Venc.", render: (r) => date(r.vencimento) },
    { key: "itm_strike", label: "Strike ITM", align: "right", render: (r) => num(r.itm_strike, 1) },
    { key: "itm_delta", label: "Δ", align: "right", render: (r) => num(r.itm_delta, 2) },
    { key: "itm_mid", label: "Prêmio", align: "right", render: (r) => num(r.itm_mid) },
    { key: "itm_spread_pct", label: "Spread", align: "right", render: (r) => pct(r.itm_spread_pct) },
    { key: "itm_oi", label: "OI", align: "right", render: (r) => int(r.itm_oi) },
    { key: "iv_hv", label: "IV/HV", align: "right", render: (r) => <span className={r.iv_alta ? "warn" : ""}>{num(r.iv_hv, 2)}</span> },
    { key: "opc_ok", label: "Opções", align: "center", render: (r) => r.mercado === "BR" && r.opc_ok === undefined ? <span className="muted" title="B3: sem fonte gratuita de opções — conferir no Profit">n/a</span> : <Bool v={r.opc_ok} /> },
    { key: "veiculo", label: "Veículo sugerido", render: (r) => r.veiculo && r.veiculo !== "—" ? <span className={r.iv_alta ? "warn" : ""}>{r.veiculo}</span> : "—" },
    { key: "tudo", label: "Passa em tudo", align: "center", render: (r) => <Bool v={r.tudo} />, title: "TT 8/8 + nota de fundamentos ≥ mínimo + opções líquidas" },
    { key: "incluida_em", label: "Incluída", render: (r) => <span className="muted small">{date(r.incluida_em)}</span> },
    { key: "acao", label: "", render: (r) => <Grafico t={r.ticker} m={r.mercado} /> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Candidatas</h1>
          <p>Sua lista: as ações que você isolou com ★ em <Link href="/triagem">Triagem</Link>, <Link href="/fundamentos">Fundamentos</Link> ou <Link href="/melhores">Melhores</Link>, com os dados de hoje.</p>
        </div>
        <button className={sobrevendido ? "" : "ghost"} onClick={() => setSobrevendido(!sobrevendido)} title="Mostrar só ações com estocástico lento sobrevendido">
          {sobrevendido ? "✓ " : ""}Sobrevendidas
        </button>
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length}
        empty={sel.n ? "Nenhuma ação da sua lista está sobrevendida hoje." : "Lista vazia. Toque na ☆ ao lado de uma ação em Melhores, Triagem ou Fundamentos para isolá-la aqui."} />
      {!q.loading && rows.length > 0 && <Table cols={cols} rows={rows} initialSort={{ key: "rs_pct", dir: -1 }} rowClass={(r) => (r.tudo ? "hl" : "")} />}
      <p className="note">
        Alerta de balanço (amarelo) = resultado em ≤ N dias (regra B1). IV/HV em amarelo = IV alta: call com Δ ≥ 0,75, trava de débito ou ficar de fora.
        Linha verde = passa em tudo hoje (TT 8/8 + fundamentos + opções). Uma ação fica na lista até você tirar a ★, mesmo que deixe de passar nos filtros.
      </p>
    </>
  );
}
