"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Col, Msg, PeriodoSel, Rel, Table, Trunc, useData } from "@/components/ui";
import { num, pct } from "@/lib/fmt";

// Temas (subsetores) — A: só exibição, não muda o funil.
// Tema curado (tabela temas/tema_membros, editável) ou indústria automática (Nasdaq nos EUA, setor na B3).
// Performance do grupo = mediana dos retornos das ações; relativo = (1 + grupo) ÷ (1 + mercado) − 1. Mercado = SPY (EUA) ou BOVA11 (B3).
type Fonte = "tema" | "industria";
type Mkt = "todos" | "US" | "BR";

export default function Temas() {
  const [fonte, setFonte] = useState<Fonte>("tema");
  const [mkt, setMkt] = useState<Mkt>("todos");
  const [per, setPer] = useState("3m");
  const [busca, setBusca] = useState("");
  const [minN, setMinN] = useState(3);
  const [novo, setNovo] = useState({ nome: "", mercado: "US", tickers: "" });
  const [msg, setMsg] = useState<string | null>(null);

  const q = useData(async () => supa().from("v_grupos").select("*").limit(2000));
  const all: any[] = (q.data as any[]) || [];

  const rows = useMemo(() => {
    const s = busca.trim().toUpperCase();
    return all
      .filter((r) => r.fonte === fonte && (mkt === "todos" || r.mercado === mkt))
      .filter((r) => fonte === "tema" || r.n >= minN)
      .filter((r) => !s || (r.nome || "").toUpperCase().includes(s))
      .map((r) => ({ ...r, pct_tend: r.n ? r.n_tend / r.n : null }));
  }, [all, fonte, mkt, busca, minN]);

  async function criar() {
    const nome = novo.nome.trim();
    if (!nome) return;
    setMsg(null);
    const { data, error } = await supa().from("temas").insert({ nome, mercado: novo.mercado }).select("id").single();
    if (error) return setMsg("Erro: " + error.message);
    const ts = novo.tickers.toUpperCase().split(/[\s,;]+/).map((t) => t.replace(/\.SA$/, "")).filter(Boolean);
    if (ts.length) {
      const r = await supa().from("tema_membros").insert(ts.map((ticker) => ({ tema_id: (data as any).id, ticker })));
      if (r.error) setMsg("Tema criado, mas erro ao incluir ações: " + r.error.message);
    }
    setNovo({ nome: "", mercado: novo.mercado, tickers: "" });
    q.reload();
  }

  const rk = `rm${per}`;
  const cols: Col[] = [
    { key: "nome", label: fonte === "tema" ? "Tema" : "Indústria", sortValue: (r) => r.nome,
      render: (r) => (
        <Link href={`/temas/${encodeURIComponent(r.grupo)}`} title="Ver as ações do grupo">
          {r.mercado === "BR" && <span className="badge info" style={{ marginRight: 4, fontSize: 10, padding: "0 5px" }}>B3</span>}
          <Trunc v={r.nome} w={fonte === "tema" ? 220 : 260} muted={false} />
        </Link>
      ) },
    { key: "n", label: "Ações", align: "right" },
    { key: "pct_tend", label: <>Em<br />tendência</>, align: "right", title: "Ações do grupo que passam na tendência do funil (TT 8/8; B3 pelo T-long)",
      render: (r) => <span className={r.n_tend > 0 ? "ok" : "muted"} title={`${r.n_tend} de ${r.n}`}>{r.n_tend} · {pct(r.pct_tend, 0)}</span> },
    { key: "n_recuo", label: <>Em<br />recuo</>, align: "right", title: "Ações em tendência com estocástico sobrevendido",
      render: (r) => r.n_recuo ? <span className="ok">{r.n_recuo}</span> : <span className="muted">0</span> },
    { key: `ret${per}`, label: <>Retorno<br />{per}</>, align: "right", title: "Mediana dos retornos das ações do grupo no período", render: (r) => pct(r[`ret${per}`], 1) },
    ...["1s", "1m", "3m", "6m", "12m"].map((p): Col => ({
      key: `rm${p}`, label: <>vs mercado<br />{p}</>, align: "right",
      title: `Mediana do grupo relativa ao mercado (SPY nos EUA, BOVA11 na B3) em ${p}`,
      render: (r) => <span style={p === per ? { fontWeight: 700 } : undefined}><Rel v={r[`rm${p}`]} /></span>,
    })),
    { key: "rs_med", label: <>RS<br />mediano</>, align: "right", render: (r) => num(r.rs_med, 0) },
    { key: "nota_tec", label: <>Nota<br />técnica</>, align: "center", title: "Média da nota técnica (0–10) das ações do grupo",
      render: (r) => <b className={r.nota_tec >= 8 ? "ok" : ""}>{num(r.nota_tec, 1)}</b> },
    { key: "nota_fund", label: <>Nota<br />fund.</>, align: "center", title: "Média da nota de fundamentos (S3) das ações que têm fundamentos buscados",
      render: (r) => r.nota_fund === null ? <span className="muted">—</span> : <span title={`média de ${r.n_fund} ações com fundamentos`}>{num(r.nota_fund, 1)} <span className="muted small">({r.n_fund})</span></span> },
    ...(fonte === "tema" ? [{ key: "etf_rm3m", label: <>ETF<br />vs merc. 3m</>, align: "right" as const, title: "ETF do tema (referência) relativo ao mercado em 3 meses",
      render: (r: any) => r.etf ? <span title={r.etf}><span className="muted small">{r.etf} </span><Rel v={r.etf_rm3m} /></span> : <span className="muted">—</span> }] : []),
  ];

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Temas — performance relativa</h1>
          <p>Temas e indústrias contra o mercado (SPY nos EUA, BOVA11 na B3). Clique num tema para ver as ações e quem lidera dentro dele.</p>
        </div>
        <div className="row">
          <div className="chips" style={{ margin: 0 }}>
            <button className={fonte === "tema" ? "on" : ""} onClick={() => setFonte("tema")}>Temas</button>
            <button className={fonte === "industria" ? "on" : ""} onClick={() => setFonte("industria")}>Indústrias</button>
          </div>
          <div className="chips" style={{ margin: 0 }}>
            {([["todos", "Todos"], ["US", "EUA"], ["BR", "B3"]] as [Mkt, string][]).map(([k, l]) =>
              <button key={k} className={mkt === k ? "on" : ""} onClick={() => setMkt(k)}>{l}</button>)}
          </div>
          <input style={{ width: 170 }} placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted small">Ordenar pelo período:</span>
        <PeriodoSel v={per} set={setPer} />
        {fonte === "industria" && (
          <label className="muted small">mín. de ações <input type="number" min={1} style={{ width: 56 }} value={minN} onChange={(e) => setMinN(Number(e.target.value) || 1)} /></label>
        )}
      </div>
      <Msg error={q.error} loading={q.loading} n={rows.length} empty="Nenhum grupo com dados de triagem." />
      {!q.loading && rows.length > 0 && (
        <Table key={`${fonte}-${per}`} cols={cols} rows={rows} initialSort={{ key: rk, dir: -1 }} />
      )}

      {fonte === "tema" && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-h"><h3>Novo tema</h3></div>
          <div className="row">
            <input style={{ width: 200 }} placeholder="Nome (ex.: Robótica)" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
            <select style={{ width: 160 }} value={novo.mercado} onChange={(e) => setNovo({ ...novo, mercado: e.target.value })}>
              <option value="US">EUA (vs SPY)</option>
              <option value="BR">B3 (vs BOVA11)</option>
            </select>
            <input style={{ width: 360 }} placeholder="Tickers separados por vírgula (ex.: ISRG, ROK, TER)" value={novo.tickers} onChange={(e) => setNovo({ ...novo, tickers: e.target.value })} />
            <button onClick={criar} disabled={!novo.nome.trim()}>Criar</button>
          </div>
          {msg && <div className="alert bad" style={{ marginTop: 8 }}>{msg}</div>}
        </div>
      )}

      <p className="note">
        Tudo aqui é adaptação nossa (A), só para leitura: não muda o funil. Temas = lista curada (montada por nós a partir das empresas líderes de cada tema e editável aqui);
        Indústrias = classificação da Nasdaq (EUA) e setor da B3, automáticas. Performance do grupo = mediana dos retornos das ações (peso igual), sem ETFs.
        Relativo = (1 + retorno do grupo) ÷ (1 + retorno do mercado) − 1. Só entram ações que estão no universo da triagem; tickers fora do universo ficam de fora.
        1 sem e 1 mês aparecem depois da próxima triagem com o script atualizado.
      </p>
    </>
  );
}
