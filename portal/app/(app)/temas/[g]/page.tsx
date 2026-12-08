"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Col, Estoc, Estrela, Grafico, Msg, PeriodoSel, PERIODOS, Rel, Stat, Table, Tk, Trunc, useData, useSelecao } from "@/components/ui";
import { num, pct } from "@/lib/fmt";

// Ações de um tema/indústria (A): retorno, relativo ao mercado e à mediana do grupo, notas e estocástico.
const CRIT: [string, string][] = [
  ["c1", "Preço > MM150 e MM200"], ["c2", "MM150 > MM200"], ["c3", "MM200 subindo ≥ 1 mês"], ["c4", "MM50 > MM150 > MM200"],
  ["c5", "Preço > MM50"], ["c6", "≥ 30% acima da mín. 52s"], ["c7", "≤ 25% da máx. 52s"], ["c8", "RS ≥ mínimo"],
  ["c3_pref", "MM200 subindo ≥ 4 meses"], ["rs_alvo", "RS no alvo"],
];

export default function Tema() {
  const { g: raw } = useParams<{ g: string }>();
  const g = decodeURIComponent(raw);
  const sel = useSelecao();
  const [per, setPer] = useState("3m");
  const [add, setAdd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const temaId = g.startsWith("t") ? Number(g.slice(1)) : null;

  const q = useData(async () => {
    const [a, s, m] = await Promise.all([
      supa().from("v_grupo_acoes").select("*").eq("grupo", g).limit(2000),
      supa().from("v_grupos").select("*").eq("grupo", g).maybeSingle(),
      temaId ? supa().from("tema_membros").select("ticker").eq("tema_id", temaId) : Promise.resolve({ data: [], error: null } as any),
    ]);
    const err = a.error || s.error || m.error;
    if (err) return { data: null, error: err };
    return { data: { acoes: a.data || [], resumo: s.data, membros: ((m.data as any[]) || []).map((x) => x.ticker) }, error: null };
  }, [g]);

  const d: any = q.data || { acoes: [], resumo: null, membros: [] };
  const r0 = d.resumo;
  const nome = r0?.nome || d.acoes[0]?.grupo_nome || (g.startsWith("i:") ? g.split(":").slice(2).join(":") : "Tema");
  const foraUniverso: string[] = useMemo(() => {
    const tem = new Set(d.acoes.map((x: any) => x.ticker));
    return d.membros.filter((t: string) => !tem.has(t));
  }, [d]);

  const rows = useMemo(() => d.acoes.map((r: any) => ({
    ...r,
    tec_txt: CRIT.map(([k, l]) => `${r[k] ? "✓" : "✗"} ${l}`).join("\n"),
    vs_mm50: r.fech && r.mm50 ? r.fech / r.mm50 - 1 : null,
  })), [d]);

  async function incluir() {
    if (!temaId) return;
    const ts = add.toUpperCase().split(/[\s,;]+/).map((t) => t.replace(/\.SA$/, "")).filter(Boolean);
    if (!ts.length) return;
    setMsg(null);
    const { error } = await supa().from("tema_membros").upsert(ts.map((ticker) => ({ tema_id: temaId, ticker })), { onConflict: "tema_id,ticker", ignoreDuplicates: true });
    if (error) return setMsg("Erro: " + error.message);
    setAdd("");
    q.reload();
  }
  async function tirar(t: string) {
    if (!temaId) return;
    const { error } = await supa().from("tema_membros").delete().eq("tema_id", temaId).eq("ticker", t);
    if (error) return setMsg("Erro: " + error.message);
    q.reload();
  }

  const lbl = PERIODOS.find(([k]) => k === per)?.[1] || per;
  const cols: Col[] = [
    { key: "star", label: "★", align: "center", sortValue: (r) => sel.has(r.ticker), render: (r) => <Estrela t={r.ticker} sel={sel} />, title: "Isolar em Candidatas" },
    { key: "ticker", label: "Ticker", render: (r) => <Tk r={r} /> },
    { key: "nome", label: "Empresa", render: (r) => <Trunc v={r.nome} w={170} /> },
    { key: `ret${per}`, label: <>Retorno<br />{per}</>, align: "right", render: (r) => pct(r[`ret${per}`], 1) },
    { key: `rm${per}`, label: <>vs mercado<br />{per}</>, align: "right", title: "(1 + retorno da ação) ÷ (1 + retorno do mercado) − 1. Mercado = SPY nos EUA, BOVA11 na B3",
      render: (r) => <Rel v={r[`rm${per}`]} /> },
    { key: `rg${per}`, label: <>vs tema<br />{per}</>, align: "right", title: "(1 + retorno da ação) ÷ (1 + mediana do grupo) − 1",
      render: (r) => <Rel v={r[`rg${per}`]} /> },
    { key: "rm12m", label: <>vs mercado<br />12m</>, align: "right", title: "Relativo ao mercado em 12 meses", render: (r) => <Rel v={r.rm12m} d={0} /> },
    { key: "rs_pct", label: "RS", align: "right", render: (r) => <span className={r.rs_alvo ? "ok" : ""}>{r.rs_pct ?? "—"}</span> },
    { key: "nota_tec", label: <>Nota<br />técnica</>, align: "center", title: "0–10: os 8 critérios do Trend Template + MM200 subindo há 4 meses + RS no alvo (A)",
      render: (r) => <b className={r.nota_tec >= 9 ? "ok" : ""} title={r.tec_txt}>{r.nota_tec}</b> },
    { key: "nota", label: <>Nota<br />fund.</>, align: "center", title: "Nota SEPA 0–10 (regra S3)",
      render: (r) => r.nota === null || r.nota === undefined ? <span className="muted" title="fundamentos não buscados (só para ações em tendência com RS ≥ RS_MinBusca)">—</span> : <b className={r.nota_ok ? "ok" : "bad"}>{num(r.nota, 0)}</b> },
    { key: "stoch_k", label: "Estoc.", align: "right", render: (r) => <Estoc r={r} />, title: "Estocástico lento de 8. Verde = sobrevendido (recuo); ↑ = virando para cima" },
    { key: "tend_ok", label: "Tend.", align: "center", title: "Passa na tendência do funil (TT 8/8; B3 pelo T-long)", render: (r) => r.tend_ok ? <span className="ok">✓</span> : <span className="muted">✗</span> },
    { key: "vs_mm50", label: "vs MM50", align: "right", render: (r) => <span className={r.vs_mm50 !== null && r.vs_mm50 < 0 ? "warn" : ""}>{pct(r.vs_mm50, 1)}</span> },
    { key: "da_max52", label: <>vs máx<br />52s</>, align: "right", render: (r) => pct(r.da_max52, 0) },
    { key: "acao", label: "", render: (r) => (
      <span style={{ whiteSpace: "nowrap" }}>
        <Grafico t={r.ticker} m={r.mercado} />
        {temaId && <button className="x-btn" title={`Tirar ${r.ticker} do tema`} onClick={() => tirar(r.ticker)}>✕</button>}
      </span>
    ) },
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <p className="small"><Link href="/temas">← Temas</Link></p>
          <h1>{nome}</h1>
          <p>{r0?.mercado === "BR" ? "B3 · comparado ao BOVA11" : "EUA · comparado ao SPY"}{temaId ? " · tema curado" : " · indústria (automática)"}{r0?.etf ? ` · ETF do tema: ${r0.etf}` : ""}</p>
        </div>
        <PeriodoSel v={per} set={setPer} />
      </div>
      {r0 && (
        <div className="grid g4" style={{ marginBottom: 14 }}>
          <Stat label={`Tema vs mercado · ${lbl}`} value={<Rel v={r0[`rm${per}`]} />} sub={`mediana do tema ${pct(r0[`ret${per}`], 1)}`} />
          <Stat label="Tema vs mercado · 12 meses" value={<Rel v={r0.rm12m} />} sub={`3m ${pct(r0.rm3m, 1)} · 6m ${pct(r0.rm6m, 1)}`} />
          <Stat label="Em tendência" value={`${r0.n_tend} de ${r0.n}`} sub={`${r0.n_recuo} em recuo (estocástico sobrevendido)`} tone={r0.n_tend ? "hl" : ""} />
          <Stat label="Notas médias" value={`${num(r0.nota_tec, 1)} téc.`} sub={r0.nota_fund === null ? "sem fundamentos buscados" : `${num(r0.nota_fund, 1)} fund. (${r0.n_fund} ações)`} />
        </div>
      )}
      <Msg error={q.error} loading={q.loading} n={rows.length} empty="Nenhuma ação deste grupo está no universo da triagem." />
      {!q.loading && rows.length > 0 && (
        <Table key={per} cols={cols} rows={rows} initialSort={{ key: `rm${per}`, dir: -1 }}
          rowClass={(r) => (r.tend_ok && r.stoch_sobrevendido && (r.nota_ok || r.tipo === "etf") ? "hl" : "")} />
      )}
      {temaId && (
        <div className="row" style={{ marginTop: 12 }}>
          <input style={{ width: 320 }} placeholder="Incluir tickers (ex.: CRWD, PANW)" value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && incluir()} />
          <button onClick={incluir} disabled={!add.trim()}>Incluir no tema</button>
          {foraUniverso.length > 0 && <span className="muted small" title="Estão no tema, mas não no universo da última triagem (ou são ETFs)">Fora do universo: {foraUniverso.join(", ")}</span>}
        </div>
      )}
      {msg && <div className="alert bad" style={{ marginTop: 8 }}>{msg}</div>}
      <p className="note">
        vs mercado = (1 + retorno da ação) ÷ (1 + retorno do SPY ou BOVA11) − 1; vs tema = o mesmo contra a mediana das ações do grupo (A).
        Nota técnica e nota de fundamentos iguais às da tela Melhores. Linha verde = em tendência + bons fundamentos + em recuo.
      </p>
    </>
  );
}
