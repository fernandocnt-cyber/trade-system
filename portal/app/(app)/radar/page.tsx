"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Badge, Bool, Col, Msg, Table, useData } from "@/components/ui";
import { date, int, num, pct, usd } from "@/lib/fmt";

const STATUS = ["Aguardando", "Executado", "Parcial", "Stopado", "Encerrado", "Cancelado"];
const ATIVOS = ["Aguardando", "Executado", "Parcial"];

export default function Radar() {
  const [verTodos, setVerTodos] = useState(false);
  const q = useData(async () => await supa().from("radar").select("*").order("data", { ascending: false }).order("id", { ascending: false }).limit(500));
  const params = useData(async () => await supa().from("params").select("key,value").in("key", ["Pivot_Max", "Stop_Max", "Prem_PosMax", "Prem_PosMax_D", "Fund_DiasBalancoAlerta"]));
  const livro = useData(async () => await supa().from("v_livro").select("capital,fase,fase_nome,pos_max,expo_max_valor,prem_max_valor").eq("id", "EUA").maybeSingle());
  const bal = useData(async () => await supa().from("fundamentos").select("ticker,prox_balanco"));
  const P: Record<string, number> = Object.fromEntries(((params.data as any[]) || []).map((r) => [r.key, Number(r.value)]));
  const L: any = livro.data || {};
  const balMap: Record<string, string> = Object.fromEntries(((bal.data as any[]) || []).map((r) => [r.ticker, r.prox_balanco]));

  const rows = useMemo(() => {
    const cap = Number(L.capital || 0);
    return ((q.data as any[]) || [])
      .filter((r) => verTodos || ATIVOS.includes(r.status))
      .map((r) => {
        const stopPct = r.pivot && r.stop ? 1 - r.stop / r.pivot : null;
        const premTot = r.contratos && r.premio ? r.contratos * r.premio * 100 : null;
        const premPct = premTot && cap ? premTot / cap : null;
        const pb = balMap[r.ticker];
        const dias = pb ? Math.round((new Date(pb).getTime() - Date.now()) / 864e5) : null;
        return {
          ...r, stopPct, stopOk: stopPct !== null ? stopPct <= (P.Stop_Max ?? 0.07) : null,
          zona: r.pivot ? r.pivot * (1 + (P.Pivot_Max ?? 0.03)) : null,
          premTot, premPct, premOk: premPct !== null ? premPct <= (r.tier === "D" ? P.Prem_PosMax_D ?? 0.025 : P.Prem_PosMax ?? 0.05) : null,
          prox_balanco: pb, dias,
          completo: !!(r.pivot && r.stop && r.veiculo && r.contratos && r.gatilho),
        };
      });
  }, [q.data, verTodos, P, L, balMap]);

  const ativos = rows.filter((r) => ["Executado", "Parcial"].includes(r.status));
  const premAberto = ativos.reduce((s, r) => s + (r.premTot || 0), 0);

  async function upd(id: number, patch: any) {
    await supa().from("radar").update(patch).eq("id", id);
    q.reload();
  }
  async function apagar(id: number) {
    if (!confirm("Apagar esta linha do radar?")) return;
    await supa().from("radar").delete().eq("id", id);
    q.reload();
  }

  const cols: Col[] = [
    { key: "data", label: "Data", render: (r) => date(r.data) },
    { key: "ticker", label: "Ticker", render: (r) => <b>{r.ticker}</b> },
    { key: "setup", label: "Setup" },
    { key: "tier", label: "Tier", align: "center" },
    { key: "pivot", label: "Pivot", align: "right", render: (r) => num(r.pivot) },
    { key: "zona", label: "Compra até", align: "right", render: (r) => num(r.zona) },
    { key: "stop", label: "Stop", align: "right", render: (r) => num(r.stop) },
    { key: "stopPct", label: "Stop %", align: "right", render: (r) => <span className={r.stopOk === false ? "bad" : ""}>{pct(r.stopPct)}</span> },
    { key: "veiculo", label: "Veículo" },
    { key: "strike", label: "Strike", align: "right", render: (r) => num(r.strike, 1) },
    { key: "vencimento", label: "Venc.", render: (r) => date(r.vencimento) },
    { key: "contratos", label: "Contr.", align: "right", render: (r) => int(r.contratos) },
    { key: "premTot", label: "Prêmio total", align: "right", render: (r) => usd(r.premTot) },
    { key: "premPct", label: "% livro", align: "right", render: (r) => <span className={r.premOk === false ? "bad" : ""}>{pct(r.premPct)}</span> },
    { key: "dias", label: "Balanço", align: "right", render: (r) => r.dias === null ? "—" : <span className={r.dias <= (P.Fund_DiasBalancoAlerta ?? 10) ? "warn" : ""}>{r.dias} d</span> },
    { key: "gatilho", label: "Gatilho", render: (r) => <span title={r.gatilho} className="small">{(r.gatilho || "—").slice(0, 40)}</span> },
    { key: "completo", label: "Plano completo", align: "center", render: (r) => <Bool v={r.completo} />, title: "Regra D1: pivot, stop, veículo, contratos e gatilho definidos" },
    {
      key: "status", label: "Status", render: (r) => (
        <select value={r.status} onChange={(e) => upd(r.id, { status: e.target.value })} style={{ width: 120, padding: "3px 6px" }}>
          {STATUS.map((s) => <option key={s}>{s}</option>)}
        </select>
      ),
    },
    { key: "acao", label: "", render: (r) => <button className="danger sm" onClick={() => apagar(r.id)}>apagar</button> },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Radar da véspera</h1>
          <p>Regra D1: no dia só se executa o que está aqui, com pivot, zona de compra, stop na ação, veículo, contratos e gatilho definidos.</p>
        </div>
        <div className="row">
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={verTodos} onChange={(e) => setVerTodos(e.target.checked)} /> mostrar encerrados</label>
          <Link className="btn" href="/calculadora">+ Novo (pela calculadora)</Link>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <Badge tone="info">Fase {L.fase} · {L.fase_nome}</Badge>
        <Badge tone={ativos.length > (L.pos_max ?? 99) ? "bad" : "neutral"}>Posições abertas: {ativos.length} / {L.pos_max ?? "—"}</Badge>
        <Badge tone={premAberto > (L.prem_max_valor ?? Infinity) ? "bad" : "neutral"}>Prêmio aberto: {usd(premAberto)} / {usd(L.prem_max_valor)}</Badge>
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length} empty="Radar vazio. Use a Calculadora para dimensionar e salvar um setup." />
      {rows.length > 0 && <Table cols={cols} rows={rows} rowClass={(r) => (r.status === "Aguardando" ? "" : ["Executado", "Parcial"].includes(r.status) ? "hl" : "dim")} />}
    </>
  );
}
