"use client";

import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Col, Estoc, Estrela, Grafico, Msg, Table, useData, useSelecao } from "@/components/ui";
import { int, num, pct } from "@/lib/fmt";

export default function Triagem() {
  const [busca, setBusca] = useState("");
  const [sobrevendido, setSobrevendido] = useState(false);
  const sel = useSelecao();
  const q = useData(async () => {
    let qy = supa().from("v_tt").select("ticker,nome,setor,mcap_m,fech,rs_pct,acima_min52,da_max52,adv_m,hv20,c1,c2,c3,c3_pref,c4,c5,c6,c7,c8,tt7,tt8,n_ok,rs_alvo,buscado,stoch_k,stoch_d,stoch_k_ant,stoch_sobrevendido,stoch_sobrecomprado,stoch_virando")
      .eq("tt8", true).order("rs_pct", { ascending: false, nullsFirst: false }).limit(1000);
    return await qy;
  }, []);

  const rows = useMemo(() => {
    const s = busca.trim().toUpperCase();
    const all = ((q.data as any[]) || []).filter((r) => !sobrevendido || r.stoch_sobrevendido);
    return s ? all.filter((r) => r.ticker.includes(s) || (r.nome || "").toUpperCase().includes(s) || (r.setor || "").toUpperCase().includes(s)) : all;
  }, [q.data, busca, sobrevendido]);

  const crit = (k: string, label: string, title: string): Col => ({ key: k, label, title, align: "center", render: (r) => <Bool v={r[k]} /> });
  const cols: Col[] = [
    { key: "star", label: "★", align: "center", sortValue: (r) => sel.has(r.ticker), render: (r) => <Estrela t={r.ticker} sel={sel} />, title: "Isolar em Candidatas" },
    { key: "ticker", label: "Ticker", render: (r) => <b>{r.ticker}</b> },
    { key: "nome", label: "Nome", render: (r) => <span className="muted">{(r.nome || "").slice(0, 28)}</span> },
    { key: "setor", label: "Setor" },
    { key: "fech", label: "Fech.", align: "right", render: (r) => num(r.fech) },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <b className={r.rs_alvo ? "ok" : ""}>{r.rs_pct ?? "—"}</b> },
    { key: "acima_min52", label: "vs mín 52s", align: "right", render: (r) => pct(r.acima_min52, 0) },
    { key: "da_max52", label: "vs máx 52s", align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} />, title: "Estocástico lento (%K, 8 períodos, suavização 3/3). Verde = sobrevendido (≤ Stoch_Sobrevendido); amarelo = sobrecomprado; ↑ = virando para cima (%K subiu e está acima do %D). Critério do Fernando (A), não entra no Trend Template." },
    { key: "adv_m", label: "ADV US$M", align: "right", render: (r) => int(r.adv_m) },
    crit("c1", "C1", "Preço > MM150 e MM200"),
    crit("c2", "C2", "MM150 > MM200"),
    crit("c3", "C3", "MM200 subindo ≥ 1 mês"),
    crit("c3_pref", "C3+", "MM200 subindo ≥ 4 meses (preferência)"),
    crit("c4", "C4", "MM50 > MM150 > MM200"),
    crit("c5", "C5", "Preço > MM50"),
    crit("c6", "C6", "≥ 30% acima da mínima de 52 semanas"),
    crit("c7", "C7", "≤ 25% da máxima de 52 semanas"),
    crit("c8", "C8", "RS ≥ mínimo"),
    { key: "n_ok", label: "OK", align: "center", render: (r) => <b className={r.n_ok === 8 ? "ok" : ""}>{r.n_ok}/8</b> },
    { key: "acao", label: "", render: (r) => <Grafico t={r.ticker} /> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Triagem — Trend Template</h1>
          <p>Ações que passam nos 8 critérios de Minervini (TT 8/8). Passe o mouse sobre C1…C8 para ver cada critério. Estoc. = estocástico lento de 8 (verde = sobrevendido).</p>
        </div>
        <div className="row">
          <button className={sobrevendido ? "" : "ghost"} onClick={() => setSobrevendido(!sobrevendido)} title="Mostrar só ações com estocástico lento sobrevendido">
            {sobrevendido ? "✓ " : ""}Sobrevendidas
          </button>
          <input style={{ width: 200 }} placeholder="Buscar ticker, nome, setor" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length} empty="Nenhuma ação neste filtro." />
      {!q.loading && rows.length > 0 && (
        <>
          <p className="muted small">{rows.length} ações</p>
          <Table cols={cols} rows={rows} initialSort={{ key: "rs_pct", dir: -1 }} rowClass={(r) => (r.tt8 && r.rs_alvo ? "hl" : "")} />
        </>
      )}
    </>
  );
}
