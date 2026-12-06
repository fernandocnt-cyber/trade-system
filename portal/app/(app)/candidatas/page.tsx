"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Badge, Bool, Col, Estoc, Msg, Table, useData } from "@/components/ui";
import { date, int, num, pct } from "@/lib/fmt";

export default function Candidatas() {
  const [so, setSo] = useState(true);
  const [sobrevendido, setSobrevendido] = useState(false);
  const q = useData(async () => await supa().from("v_candidatas").select("*").order("rs_pct", { ascending: false }));
  const rows = useMemo(() => ((q.data as any[]) || []).filter((r) => (so ? r.candidata : true) && (!sobrevendido || r.stoch_sobrevendido)), [q.data, so, sobrevendido]);
  const total = ((q.data as any[]) || []).length;

  const cols: Col[] = [
    { key: "ticker", label: "Ticker", render: (r) => <b id={r.ticker}>{r.ticker}</b> },
    { key: "setor", label: "Setor", render: (r) => <span className="muted">{r.setor}</span> },
    { key: "fech", label: "Fech.", align: "right", render: (r) => num(r.fech) },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <b className={r.rs_alvo ? "ok" : ""}>{r.rs_pct}</b> },
    { key: "da_max52", label: "vs máx 52s", align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} />, title: "Estocástico lento (%K, 8 períodos, suavização 3/3). Verde = sobrevendido; amarelo = sobrecomprado; ↑ = virando para cima. Critério do Fernando (A): não muda quem é candidata." },
    { key: "nota", label: "Nota fund.", align: "right", render: (r) => r.nota === null || r.nota === undefined ? "—" : <b className={r.nota_ok ? "ok" : "bad"}>{num(r.nota, 0)}</b> },
    { key: "epsg_q0", label: "EPS a/a", align: "right", render: (r) => pct(r.epsg_q0, 0), title: "Crescimento do EPS no último trimestre vs mesmo trimestre do ano anterior" },
    { key: "recg_q0", label: "Receita a/a", align: "right", render: (r) => pct(r.recg_q0, 0) },
    { key: "codigo33", label: "Cód. 33", align: "center", render: (r) => <Bool v={r.codigo33} />, title: "Trimestres seguidos de aceleração em lucro, receita e margem (parâmetro Cod33_N; — = dados insuficientes). Detalhe na tela Fundamentos." },
    { key: "turnaround_m", label: "Turn.", align: "center", render: (r) => (r.turnaround_m ? <span className="ok">✓</span> : <span className="muted">·</span>), title: "Turnaround: lucro +100% em um dos 2 últimos trimestres, ou prejuízo virando lucro (M)" },
    { key: "dias_balanco", label: "Balanço", align: "right", render: (r) => r.prox_balanco ? <span className={r.alerta_balanco ? "warn" : ""} title={date(r.prox_balanco)}>{r.dias_balanco} d</span> : "—" },
    { key: "vencimento", label: "Venc.", render: (r) => date(r.vencimento) },
    { key: "itm_strike", label: "Strike ITM", align: "right", render: (r) => num(r.itm_strike, 1) },
    { key: "itm_delta", label: "Δ", align: "right", render: (r) => num(r.itm_delta, 2) },
    { key: "itm_mid", label: "Prêmio", align: "right", render: (r) => num(r.itm_mid) },
    { key: "itm_spread_pct", label: "Spread", align: "right", render: (r) => pct(r.itm_spread_pct) },
    { key: "itm_oi", label: "OI", align: "right", render: (r) => int(r.itm_oi) },
    { key: "iv_hv", label: "IV/HV", align: "right", render: (r) => <span className={r.iv_alta ? "warn" : ""}>{num(r.iv_hv, 2)}</span> },
    { key: "opc_ok", label: "Opções", align: "center", render: (r) => <Bool v={r.opc_ok} /> },
    { key: "veiculo", label: "Veículo sugerido", render: (r) => r.veiculo && r.veiculo !== "—" ? <span className={r.iv_alta ? "warn" : ""}>{r.veiculo}</span> : "—" },
    { key: "status", label: "Status", render: (r) => r.no_radar ? <Badge tone="info">no radar</Badge> : r.setup_vcp ? <Badge tone="neutral">{r.setup_vcp}</Badge> : null },
    {
      key: "acao", label: "", render: (r) => (
        <span className="row" style={{ gap: 6 }}>
          <a className="btn ghost sm" href={`https://www.tradingview.com/chart/?symbol=${r.ticker}`} target="_blank" rel="noreferrer">gráfico</a>
          <Link className="btn ghost sm" href={`/vcp?ticker=${r.ticker}`}>base</Link>
          <Link className="btn sm" href={`/calculadora?ticker=${r.ticker}`}>calcular</Link>
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Candidatas</h1>
          <p>Trend Template 8/8 + nota de fundamentos ≥ mínimo + opções líquidas. Agora é olhar o gráfico: a base existe? O pivot está perto?</p>
        </div>
        <div className="row">
        <button className={sobrevendido ? "" : "ghost"} onClick={() => setSobrevendido(!sobrevendido)} title="Mostrar só ações com estocástico lento sobrevendido">
          {sobrevendido ? "✓ " : ""}Sobrevendidas
        </button>
        <div className="seg">
          <button className={so ? "on" : ""} onClick={() => setSo(true)}>Só candidatas</button>
          <button className={!so ? "on" : ""} onClick={() => setSo(false)}>Todas com TT 8/8 ({total})</button>
        </div>
        </div>
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length}
        empty={so ? "Nenhuma candidata completa hoje. Veja 'Todas com TT 8/8' — o que falta costuma ser fundamentos ou liquidez de opções." : "Nenhuma ação passa no Trend Template hoje."} />
      {!q.loading && rows.length > 0 && <Table cols={cols} rows={rows} initialSort={{ key: "rs_pct", dir: -1 }} rowClass={(r) => (r.candidata ? "" : "dim")} />}
      <p className="note">
        Alerta de balanço (amarelo) = resultado em ≤ N dias (regra B1): não abrir posição sem colchão; com colchão, reduzir à metade antes. IV/HV em amarelo = IV alta: call com Δ ≥ 0,75, trava de débito ou ficar de fora.
        Estoc. = estocástico lento de 8 (verde = sobrevendido, parâmetro Stoch_Sobrevendido; ↑ = virando para cima): bom ativo recuando dentro da tendência.
        Ações sem fundamentos/opções buscados aparecem com “—” (RS abaixo de RS_MinBusca ou acima do limite MaxBusca).
      </p>
    </>
  );
}
