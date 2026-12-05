"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Bool, Card, Col, Field, Msg, NumInput, Table, useData } from "@/components/ui";
import { date, num, pct, today } from "@/lib/fmt";

const SETUPS = ["VCP", "Flat base", "3C", "Low cheat", "Double bottom", "Power play", "Pullback MM50", "Outro"];
const VAZIO = { ticker: "", data: today(), semanas: null, prof_base: null, c1: null, c2: null, c3: null, c4: null, vol_ratio: null, pivot: null, min_ult: null, n_base: 1, setup: "VCP", obs: "" };

export default function Vcp() {
  const [f, setF] = useState<any>(VAZIO);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const q = useData(async () => await supa().from("v_vcp").select("*").order("data", { ascending: false }).order("id", { ascending: false }).limit(200));

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("ticker");
    if (t) setF((x: any) => ({ ...x, ticker: t.toUpperCase() }));
  }, []);

  const set = (k: string) => (v: any) => setF((x: any) => ({ ...x, [k]: v }));

  async function salvar() {
    if (!f.ticker) return setMsg({ tone: "bad", text: "Informe o ticker." });
    const row = { ...f, ticker: f.ticker.toUpperCase().trim() };
    const { error } = await supa().from("vcp").insert(row);
    if (error) return setMsg({ tone: "bad", text: error.message });
    setMsg({ tone: "ok", text: `Base de ${row.ticker} registrada.` });
    setF({ ...VAZIO });
    q.reload();
  }
  async function apagar(id: number) {
    if (!confirm("Apagar este registro de base?")) return;
    await supa().from("vcp").delete().eq("id", id);
    q.reload();
  }

  const cols: Col[] = [
    { key: "data", label: "Data", render: (r) => date(r.data) },
    { key: "ticker", label: "Ticker", render: (r) => <b>{r.ticker}</b> },
    { key: "setup", label: "Setup" },
    { key: "pegada", label: "Pegada", render: (r) => <span className="num">{r.pegada}</span> },
    { key: "n_base", label: "Base nº", align: "center", render: (r) => <span className={r.base_ok ? "" : "warn"}>{r.n_base ?? "—"}</span> },
    { key: "proporcao_ok", label: "Proporção", align: "center", render: (r) => <Bool v={r.proporcao_ok} />, title: "Cada contração ≤ VCP_Tol × a anterior" },
    { key: "ult_ok", label: "Últ. ≤ 10%", align: "center", render: (r) => <Bool v={r.ult_ok} /> },
    { key: "vol_ok", label: "Vol. secou", align: "center", render: (r) => <Bool v={r.vol_ok} /> },
    { key: "prof_ok", label: "Profund.", align: "center", render: (r) => <Bool v={r.prof_ok} /> },
    { key: "pivot", label: "Pivot", align: "right", render: (r) => num(r.pivot) },
    { key: "stop_pct", label: "Stop %", align: "right", render: (r) => <span className={r.stop_ok ? "" : "bad"}>{pct(r.stop_pct)}</span> },
    { key: "fech", label: "Fech.", align: "right", render: (r) => num(r.fech) },
    { key: "dist_pivot", label: "vs pivot", align: "right", render: (r) => <span className={r.na_zona ? "ok" : ""}>{pct(r.dist_pivot)}</span> },
    { key: "setup_valido", label: "VÁLIDO", align: "center", render: (r) => <Bool v={r.setup_valido} /> },
    {
      key: "acao", label: "", render: (r) => (
        <span className="row" style={{ gap: 6 }}>
          <Link className="btn sm" href={`/calculadora?ticker=${r.ticker}`}>calcular</Link>
          <button className="danger sm" onClick={() => apagar(r.id)}>apagar</button>
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Bases / VCP</h1>
          <p>Registre a base que você vê no gráfico. As checagens de Minervini são feitas automaticamente.</p>
        </div>
      </div>
      {msg && <div className={`alert ${msg.tone}`}>{msg.text}</div>}
      <Card title="Nova base">
        <div className="grid g6">
          <Field label="Ticker"><input value={f.ticker} onChange={(e) => set("ticker")(e.target.value.toUpperCase())} /></Field>
          <Field label="Setup">
            <select value={f.setup} onChange={(e) => set("setup")(e.target.value)}>{SETUPS.map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <Field label="Semanas da base"><NumInput value={f.semanas} onChange={set("semanas")} step="1" /></Field>
          <Field label="Profundidade da base (%)"><NumInput value={f.prof_base} onChange={set("prof_base")} pctMode /></Field>
          <Field label="Nº da base (1, 2, 3, 4+)"><NumInput value={f.n_base} onChange={set("n_base")} step="1" /></Field>
          <Field label="Data"><input type="date" value={f.data} onChange={(e) => set("data")(e.target.value)} /></Field>
          <Field label="Contração 1 (%)" hint="topo → fundo da 1ª perna"><NumInput value={f.c1} onChange={set("c1")} pctMode /></Field>
          <Field label="Contração 2 (%)"><NumInput value={f.c2} onChange={set("c2")} pctMode /></Field>
          <Field label="Contração 3 (%)"><NumInput value={f.c3} onChange={set("c3")} pctMode /></Field>
          <Field label="Contração 4 (%)"><NumInput value={f.c4} onChange={set("c4")} pctMode /></Field>
          <Field label="Vol. últ. contração ÷ média 50d" hint="< 1,0 = volume secou"><NumInput value={f.vol_ratio} onChange={set("vol_ratio")} /></Field>
          <Field label="Pivot (US$)" hint="topo da contração mais apertada"><NumInput value={f.pivot} onChange={set("pivot")} /></Field>
          <Field label="Mínima da últ. contração (US$)" hint="stop técnico"><NumInput value={f.min_ult} onChange={set("min_ult")} /></Field>
          <div style={{ gridColumn: "span 4" }}><Field label="Observações"><input value={f.obs} onChange={(e) => set("obs")(e.target.value)} /></Field></div>
          <div style={{ alignSelf: "end" }}><button onClick={salvar}>Salvar base</button></div>
        </div>
        <p className="note">
          Minervini (M): 2 a 6 contrações (a maioria 2–4), cada uma ≈ metade da anterior, a última idealmente &lt; 10%, volume secando na última; base de 3 a 60 semanas; profundidade de 10–35% (até 50% em bear market).
          Flat base e power play: só profundidade e stop são checados. Pegada no formato 8S 22/11/4 3T.
        </p>
      </Card>
      <h2>Bases registradas</h2>
      <Msg error={q.error} loading={q.loading} n={(q.data as any[])?.length} empty="Nenhuma base registrada ainda." />
      {(q.data as any[])?.length > 0 && <Table cols={cols} rows={q.data as any[]} rowClass={(r) => (r.setup_valido ? "hl" : "")} />}
    </>
  );
}
