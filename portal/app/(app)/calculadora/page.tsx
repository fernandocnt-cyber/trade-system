"use client";

import { useEffect, useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Badge, Card, Field, NumInput, useData } from "@/components/ui";
import { date, num, pct, today, usd } from "@/lib/fmt";

const INI = {
  ticker: "", tier: "A", veiculo: "Call ITM", S: null as number | null, stop: null as number | null,
  delta: 0.7, gamma: 0, theta: 0, dias: 5, premio: null as number | null, mult: 100,
  vencimento: "", strike: null as number | null, setup: "VCP", gatilho: "", catalisador: "", fonte: "",
};

export default function Calculadora() {
  const [f, setF] = useState<any>(INI);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [info, setInfo] = useState<any>(null);
  const params = useData(async () => await supa().from("params").select("key,value"));
  const tiers = useData(async () => await supa().from("tiers").select("*").order("tier"));
  const livro = useData(async () => await supa().from("v_livro").select("*").eq("id", "EUA").maybeSingle());
  const P: Record<string, number> = useMemo(() => Object.fromEntries(((params.data as any[]) || []).map((r) => [r.key, Number(r.value)])), [params.data]);
  const L: any = livro.data || {};
  const set = (k: string) => (v: any) => setF((x: any) => ({ ...x, [k]: v }));

  async function carregar(t: string) {
    t = t.toUpperCase().trim();
    if (!t) return;
    const [{ data: c }, { data: v }] = await Promise.all([
      supa().from("v_candidatas").select("*").eq("ticker", t).maybeSingle(),
      supa().from("v_vcp").select("*").eq("ticker", t).order("data", { ascending: false }).order("id", { ascending: false }).limit(1),
    ]);
    const base = v && v.length ? v[0] : null;
    setInfo({ c, base });
    setF((x: any) => ({
      ...x,
      ticker: t,
      S: base?.pivot ?? c?.fech ?? x.S,
      stop: base?.min_ult ?? x.stop,
      setup: base?.setup ?? x.setup,
      delta: c?.itm_delta ? Number(Number(c.itm_delta).toFixed(2)) : x.delta,
      gamma: c?.itm_gamma ? Number(Number(c.itm_gamma).toFixed(4)) : x.gamma,
      theta: c?.itm_theta_dia ? Number(Number(c.itm_theta_dia).toFixed(3)) : x.theta,
      premio: c?.itm_mid ? Number(Number(c.itm_mid).toFixed(2)) : x.premio,
      strike: c?.itm_strike ?? x.strike,
      vencimento: c?.vencimento ?? x.vencimento,
      veiculo: c?.iv_alta ? "Trava de débito" : x.veiculo,
      tier: c?.candidata ? "A" : x.tier,
    }));
  }

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("ticker");
    if (t) carregar(t);
  }, []);

  const tierFator = Number(((tiers.data as any[]) || []).find((t) => t.tier === f.tier)?.fator ?? 0);
  const r = useMemo(() => {
    const cap = Number(L.capital || 0);
    const S = Number(f.S || 0), stop = Number(f.stop || 0), prem = Number(f.premio || 0), mult = Number(f.mult || 100);
    const dS = S - stop;
    const stopPct = S > 0 ? dS / S : 0;
    const R = cap * (P.R_pct ?? 0.0125);
    const tam = R * Number(L.fase_fator ?? 0) * tierFator;
    const gamma = f.veiculo === "Trava de débito" ? 0 : Number(f.gamma || 0);
    const perdaAcao = Math.min(prem, Math.max(0, Number(f.delta || 0) * dS - 0.5 * gamma * dS * dS + Number(f.theta || 0) * Number(f.dias || 0)));
    const perdaContr = perdaAcao * mult;
    const nRisco = perdaContr > 0 ? Math.floor(tam / perdaContr) : 0;
    const tetoPrem = cap * (f.tier === "D" ? (P.Prem_PosMax_D ?? 0.025) : (P.Prem_PosMax ?? 0.05));
    const nPrem = prem * mult > 0 ? Math.floor(tetoPrem / (prem * mult)) : 0;
    const tetoExpo = cap * (P.Pos_Unica_Max ?? 0.25);
    const nExpo = S * Number(f.delta || 0) * mult > 0 ? Math.floor(tetoExpo / (S * Number(f.delta) * mult)) : 0;
    const n = Math.max(0, Math.min(nRisco, nPrem, nExpo));
    const limitante = n === nRisco ? "risco" : n === nPrem ? "teto de prêmio" : "teto de exposição";
    return {
      cap, dS, stopPct, stopOk: stopPct > 0 && stopPct <= (P.Stop_Max ?? 0.07), R, tam, perdaAcao, perdaContr, nRisco, tetoPrem, nPrem, tetoExpo, nExpo, n, limitante,
      risco: n * perdaContr, premTot: n * prem * mult, expo: n * mult * S * Number(f.delta || 0),
      zona: S * (1 + (P.Pivot_Max ?? 0.03)), premNoStop: Math.max(0, prem - perdaAcao),
      umContrPct: tam > 0 ? perdaContr / tam : null,
    };
  }, [f, P, L, tierFator]);

  async function salvarRadar() {
    if (!f.ticker || !r.n) return setMsg({ tone: "bad", text: "Defina o ticker e um tamanho que caiba no risco antes de salvar." });
    const row = {
      data: today(), ticker: f.ticker, setup: f.setup, tier: f.tier, pivot: f.S, stop: f.stop, veiculo: f.veiculo,
      vencimento: f.vencimento || null, strike: f.strike, contratos: r.n, premio: f.premio,
      gatilho: f.gatilho, catalisador: f.catalisador, fonte: f.fonte, status: "Aguardando",
    };
    const { error } = await supa().from("radar").insert(row);
    setMsg(error ? { tone: "bad", text: error.message } : { tone: "ok", text: `${f.ticker} salvo no Radar com ${r.n} contrato(s).` });
  }

  const cabe = r.n >= 1;
  return (
    <>
      <div className="page-h">
        <div>
          <h1>Calculadora de posição</h1>
          <p>O stop é definido na AÇÃO e convertido em perda por contrato (Δ·ΔS − ½Γ·ΔS² + θ·dias). O tamanho sai do stop, não o contrário.</p>
        </div>
      </div>
      {msg && <div className={`alert ${msg.tone}`}>{msg.text}</div>}
      <div className="grid g2">
        <Card title="Entradas">
          <div className="grid g3">
            <Field label="Ticker">
              <div className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
                <input value={f.ticker} onChange={(e) => set("ticker")(e.target.value.toUpperCase())} onBlur={(e) => carregar(e.target.value)} />
              </div>
            </Field>
            <Field label="Tier">
              <select value={f.tier} onChange={(e) => set("tier")(e.target.value)}>
                {((tiers.data as any[]) || []).map((t) => <option key={t.tier} value={t.tier}>{t.tier} — ×{num(t.fator, 2)}</option>)}
              </select>
            </Field>
            <Field label="Veículo">
              <select value={f.veiculo} onChange={(e) => set("veiculo")(e.target.value)}>
                <option>Call ITM</option><option>Trava de débito</option>
              </select>
            </Field>
            <Field label="Preço de entrada / pivot (S)"><NumInput value={f.S} onChange={set("S")} /></Field>
            <Field label="Stop na ação"><NumInput value={f.stop} onChange={set("stop")} /></Field>
            <Field label="Setup"><input value={f.setup} onChange={(e) => set("setup")(e.target.value)} /></Field>
            <Field label={f.veiculo === "Trava de débito" ? "Delta líquido" : "Delta"}><NumInput value={f.delta} onChange={set("delta")} /></Field>
            <Field label="Gama"><NumInput value={f.gamma} onChange={set("gamma")} /></Field>
            <Field label="Theta/dia por ação (+)"><NumInput value={f.theta} onChange={set("theta")} /></Field>
            <Field label={f.veiculo === "Trava de débito" ? "Débito líquido por ação" : "Prêmio por ação (mid)"}><NumInput value={f.premio} onChange={set("premio")} /></Field>
            <Field label="Dias até o stop (estim.)"><NumInput value={f.dias} onChange={set("dias")} step="1" /></Field>
            <Field label="Multiplicador"><NumInput value={f.mult} onChange={set("mult")} step="1" /></Field>
            <Field label="Strike"><NumInput value={f.strike} onChange={set("strike")} /></Field>
            <Field label="Vencimento"><input type="date" value={f.vencimento || ""} onChange={(e) => set("vencimento")(e.target.value)} /></Field>
            <Field label="Fonte"><input value={f.fonte} onChange={(e) => set("fonte")(e.target.value)} placeholder="SEPA, próprio…" /></Field>
            <div style={{ gridColumn: "span 3" }}><Field label="Gatilho / tipo de movimento"><input value={f.gatilho} onChange={(e) => set("gatilho")(e.target.value)} placeholder="Rompimento do pivot com volume ≥ 1,4× a média" /></Field></div>
            <div style={{ gridColumn: "span 3" }}><Field label="Catalisador"><input value={f.catalisador} onChange={(e) => set("catalisador")(e.target.value)} /></Field></div>
          </div>
          {info && (
            <p className="note">
              Carregado: {info.c ? `candidata (RS ${info.c.rs_pct}, nota ${num(info.c.nota, 0)}, ${info.c.veiculo})` : "ticker fora das candidatas"}
              {info.base ? ` · base ${info.base.pegada} de ${date(info.base.data)}` : " · sem base registrada"}
              {info.c?.alerta_balanco ? ` · ⚠ balanço em ${info.c.dias_balanco} dias` : ""}
            </p>
          )}
        </Card>
        <Card title="Resultado" right={<Badge tone={cabe ? "ok" : "bad"}>{cabe ? "CABE" : "NÃO CABE"}</Badge>}>
          <div className="row" style={{ alignItems: "baseline", gap: 12, marginBottom: 10 }}>
            <span className="big">{r.n}</span><span className="muted">contrato(s) · limitado por {r.limitante}</span>
          </div>
          {!cabe && r.perdaContr > 0 && (
            <div className="alert bad">
              1 contrato perde {usd(r.perdaContr)} no stop, {num(r.umContrPct, 1)}× o tamanho do trade ({usd(r.tam)}). Use trava de débito, uma ação mais barata, ou pule.
            </div>
          )}
          {!r.stopOk && r.stopPct > 0 && <div className="alert warn">Stop de {pct(r.stopPct)} acima do máximo ({pct(P.Stop_Max)}). Reveja a base.</div>}
          {info?.c?.alerta_balanco && <div className="alert warn">Balanço em {info.c.dias_balanco} dias (regra B1): sem colchão, não abrir.</div>}
          <div className="kv">
            <div>Livro EUA · fase {L.fase} ({L.fase_nome})</div><div>{usd(L.capital)}</div>
            <div>R ({pct(P.R_pct, 2)})</div><div>{usd(r.R)}</div>
            <div>Tamanho do trade = R × fase {num(L.fase_fator, 2)} × tier {num(tierFator, 2)}</div><div><b>{usd(r.tam)}</b></div>
            <div>ΔS / stop %</div><div>{num(r.dS)} · <span className={r.stopOk ? "" : "bad"}>{pct(r.stopPct)}</span></div>
            <div>Perda por ação no stop</div><div>{num(r.perdaAcao)}</div>
            <div>Perda por contrato no stop</div><div>{usd(r.perdaContr)}</div>
            <div>Contratos pelo risco</div><div>{r.nRisco}</div>
            <div>Contratos pelo teto de prêmio ({usd(r.tetoPrem)})</div><div>{r.nPrem}</div>
            <div>Contratos pelo teto de exposição ({usd(r.tetoExpo)})</div><div>{r.nExpo}</div>
            <div>Risco efetivo</div><div>{usd(r.risco)} · {pct(r.cap ? r.risco / r.cap : null, 2)}</div>
            <div>Prêmio total (pior caso: gap)</div><div>{usd(r.premTot)} · {pct(r.cap ? r.premTot / r.cap : null, 2)}</div>
            <div>Notional × delta</div><div>{usd(r.expo)} · {pct(r.cap ? r.expo / r.cap : null, 1)}</div>
            <div>Zona de compra até</div><div>{num(r.zona)}</div>
            <div>Prêmio estimado no stop</div><div>{num(r.premNoStop)}</div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button onClick={salvarRadar} disabled={!cabe}>Salvar no Radar</button>
          </div>
          <p className="note">Some o notional × delta com as posições abertas e compare com a exposição máxima da fase ({usd(L.expo_max_valor)}).</p>
        </Card>
      </div>
    </>
  );
}
