"use client";

import Link from "next/link";
import { useCallback } from "react";
import AtualizarTriagem from "@/components/atualizar-triagem";
import { supa } from "@/lib/supabase/client";
import { Badge, Card, Msg, Stat, useData } from "@/components/ui";
import { dateTime, int, num, pct, usd } from "@/lib/fmt";

export default function Mercado() {
  const funil = useData(async () => await supa().from("v_funil").select("*").maybeSingle());
  const livro = useData(async () => await supa().from("v_livro").select("*").eq("id", "EUA").maybeSingle());
  const params = useData(async () => await supa().from("v_params").select("key,value").in("key", ["Mkt_PctTT_Bom", "Mkt_PctTT_Ruim"]));

  const recarrega = useCallback(() => { funil.reload(); livro.reload(); }, [funil.reload, livro.reload]);

  const f: any = funil.data || {};
  const l: any = livro.data || {};
  const p: Record<string, number> = Object.fromEntries((params.data || []).map((r: any) => [r.key, Number(r.value)]));
  const m = f.mercado || {};
  // termômetro: % das ações dos EUA no TT 1–7 (o script grava pct_tt7 só com ações dos EUA; B3 e ETFs ficam fora)
  const pctTT = typeof m.pct_tt7 === "number" ? m.pct_tt7 : f.n_universo ? f.n_tt7 / f.n_universo : null;
  const spy = m.SPY || {};
  const spyAcima50 = spy.fech && spy.mm50 ? spy.fech > spy.mm50 : null;
  const spyAcima200 = spy.fech && spy.mm200 ? spy.fech > spy.mm200 : null;

  let amb: { tone: any; text: string } = { tone: "neutral", text: "sem dados" };
  if (f.n_universo) {
    if (spyAcima50 && spyAcima200 && pctTT >= (p.Mkt_PctTT_Bom ?? 0.15))
      amb = { tone: "ok", text: "CONSTRUTIVO — fases 2–4 liberadas pelo feedback da carteira" };
    else if (spyAcima50 === false && pctTT < (p.Mkt_PctTT_Ruim ?? 0.08))
      amb = { tone: "bad", text: "DEFENSIVO — fase 0/1, só pilotos" };
    else amb = { tone: "warn", text: "NEUTRO — deixe os líderes e a carteira decidirem a fase" };
  }
  const horas = f.executado_em ? (Date.now() - new Date(f.executado_em).getTime()) / 36e5 : null;

  const etapas = [
    { l: "Universo (preço, market cap, liquidez)", v: f.n_universo },
    ...(f.n_br_acoes || f.n_etfs ? [
      { l: "  …ações EUA", v: f.n_us_acoes },
      { l: "  …ações B3", v: f.n_br_acoes },
      { l: "  …ETFs (EUA + B3)", v: f.n_etfs },
    ] : []),
    { l: "Trend Template — critérios 1 a 7", v: f.n_tt7 },
    { l: "Trend Template 8/8 (com RS mínimo)", v: f.n_tt8 },
    { l: "  …com RS no alvo", v: f.n_rs_alvo },
    ...(f.n_tt8_sobrevendido !== undefined ? [{ l: "  …com estocástico sobrevendido", v: f.n_tt8_sobrevendido }] : []),
    ...(f.n_br_acoes ? [{ l: "B3 no T-long (regra 1b)", v: f.n_br_tlong }] : []),
    { l: "Fundamentos com nota ≥ mínimo", v: f.n_fund_ok },
    { l: "Opções líquidas (spread, OI, vencimento)", v: f.n_opc_ok },
    { l: "PASSAM EM TUDO", v: f.n_candidatas, final: true },
  ];
  const maxV = Math.max(1, f.n_universo || 1);

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Mercado e funil</h1>
          <p>Última triagem: {dateTime(f.executado_em)}{horas !== null && horas > 30 ? " — desatualizada" : ""}</p>
        </div>
        <Link className="btn" href="/melhores">Ver melhores →</Link>
      </div>
      <Msg error={funil.error || livro.error} loading={funil.loading} />
      {horas !== null && horas > 30 && (
        <div className="alert warn">A triagem tem mais de 30 horas. Use <b>Atualizar triagem</b> abaixo (ou rode <b>atualizar.bat</b> no PC) depois do fechamento.</div>
      )}
      {!f.executado_em && !funil.loading && (
        <div className="alert info">Nenhuma triagem ainda. Use <b>Atualizar triagem</b> abaixo para carregar os dados.</div>
      )}
      <div style={{ marginBottom: 14 }}>
        <AtualizarTriagem onConcluida={recarrega} />
      </div>
      {l.parar_dia && <div className="alert bad">Limite de perda do DIA atingido — encerre o dia.</div>}
      {l.parar_semana && <div className="alert bad">Limite SEMANAL atingido — semana seguinte só na fase 1.</div>}
      {l.parar_mes && <div className="alert bad">Limite MENSAL atingido — sem novas entradas até o fim do mês.</div>}
      {l.alerta_dd && <div className="alert bad">Drawdown: {l.alerta_dd}</div>}
      {l.sweep && <div className="alert ok">O livro dobrou: mova 1/3 do total para a carteira Segura (regra C3).</div>}

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat label="Ambiente (leitura)" value={<Badge tone={amb.tone}>{amb.text.split(" — ")[0]}</Badge>} sub={amb.text.split(" — ")[1]} />
        <Stat label="% do universo no Trend Template" value={pct(pctTT)} sub={`${int(f.n_tt7)} de ${int(f.n_universo)}`} />
        <Stat label="Fase do livro EUA" value={`${l.fase ?? "—"} · ${l.fase_nome ?? ""}`} sub={l.sugestao_fase} tone="hl" />
        <Stat label="Tamanho do trade (tier A)" value={usd(l.tamanho_tier_a)} sub={`R = ${usd(l.r_valor)} · fator ${num(l.fase_fator, 2)}`} />
      </div>

      <div className="grid g2">
        <Card title="Funil de seleção">
          <div className="funnel">
            {etapas.map((e) => (
              <div key={e.l} className={`funnel-row ${e.final ? "final" : ""}`}>
                <div style={{ whiteSpace: "pre" }}>{e.l}</div>
                <div className="funnel-bar"><div style={{ width: `${Math.max(0.5, ((e.v || 0) / maxV) * 100)}%` }} /></div>
                <div className="num">{int(e.v)}</div>
              </div>
            ))}
          </div>
          <p className="note">
            Fundamentos e opções são buscados para as ações com TT 8/8 e RS ≥ RS_MinBusca ({int(f.n_buscados)} nesta triagem). Mudar um parâmetro recalcula o funil na hora.
          </p>
        </Card>
        <Card title="Índices">
          <table className="tbl">
            <thead><tr><th>Índice</th><th style={{ textAlign: "right" }}>Fech.</th><th style={{ textAlign: "right" }}>MM50</th><th style={{ textAlign: "right" }}>MM200</th><th>&gt; MM50</th><th>&gt; MM200</th><th style={{ textAlign: "right" }}>3m</th><th style={{ textAlign: "right" }}>12m</th></tr></thead>
            <tbody>
              {["SPY", "QQQ", "IWM", "IBOV", "SMAL11"].filter((t) => ["SPY", "QQQ", "IWM"].includes(t) || m[t]).map((t) => {
                const x = m[t] || {};
                return (
                  <tr key={t}>
                    <td><b>{t}</b></td>
                    <td style={{ textAlign: "right" }}>{num(x.fech)}</td>
                    <td style={{ textAlign: "right" }}>{num(x.mm50)}</td>
                    <td style={{ textAlign: "right" }}>{num(x.mm200)}</td>
                    <td>{x.fech ? <span className={x.fech > x.mm50 ? "ok" : "bad"}>{x.fech > x.mm50 ? "acima" : "abaixo"}</span> : "—"}</td>
                    <td>{x.fech ? <span className={x.fech > x.mm200 ? "ok" : "bad"}>{x.fech > x.mm200 ? "acima" : "abaixo"}</span> : "—"}</td>
                    <td style={{ textAlign: "right" }}>{pct(x.ret3m)}</td>
                    <td style={{ textAlign: "right" }}>{pct(x.ret12m)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="note">
            Minervini (M): “leaders lead” — se há ações no funil rompendo com volume, compre na ordem dos rompimentos; se os rompimentos falham, é risk-off mesmo com o índice subindo. A leitura acima é uma adaptação (A): ele não usa números fixos.
          </p>
        </Card>
      </div>

      <h2>Rotina</h2>
      <div className="grid g3">
        <Card title="1 · Pós-mercado">
          <p className="small">A triagem roda sozinha no PC (seg–sex, a partir de <b>Triagem_HoraAuto</b>) ou pelo botão <b>Atualizar triagem</b>. Confira o funil e o ambiente aqui.</p>
        </Card>
        <Card title="2 · Análise">
          <p className="small">Em <Link href="/melhores">Melhores</Link>, procure as ações em tendência com bons fundamentos e em recuo (estocástico). Toque na ☆ das mais interessantes para isolá-las em <Link href="/candidatas">Candidatas</Link>.</p>
        </Card>
        <Card title="3 · Gráfico">
          <p className="small">Em Candidatas, abra o gráfico de cada uma (botão <b>gráfico</b>): a base existe? O pivot está perto? A decisão de entrada é sua, fora do portal.</p>
        </Card>
      </div>
    </>
  );
}
