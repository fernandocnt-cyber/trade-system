"use client";

import { useEffect, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Badge, Card, Field, Msg, NumInput, Stat, useData } from "@/components/ui";
import { num, pct, usd } from "@/lib/fmt";

const CAMPOS: [string, string, string?][] = [
  ["capital", "Capital atual do livro (US$)", "Caixa + posições a mercado, no fechamento."],
  ["capital_inicial", "Capital inicial / base do sweep (US$)", "Após um sweep, vira o valor pós-sweep (regra C3)."],
  ["pico", "Pico do livro (US$)", "Maior fechamento desde o início ou o último sweep."],
  ["vitorias_seg", "Vitórias seguidas"],
  ["perdas_seg", "Perdas seguidas"],
  ["res_dia", "Resultado do dia (US$)"],
  ["res_semana", "Resultado da semana (US$)"],
  ["res_mes", "Resultado do mês (US$)"],
  ["lucro_trim_r", "Lucro do trimestre (em R)"],
  ["acerto20", "Acerto nos últimos 20 trades (%)"],
];

export default function Fases() {
  const v = useData(async () => await supa().from("v_livro").select("*").eq("id", "EUA").maybeSingle());
  const fases = useData(async () => await supa().from("fases").select("*").order("fase"));
  const [f, setF] = useState<any>(null);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  useEffect(() => { if (v.data) setF(v.data); }, [v.data]);
  const L: any = v.data || {};

  async function salvar() {
    const patch: any = { fase: Number(f.fase), updated_at: new Date().toISOString() };
    CAMPOS.forEach(([k]) => (patch[k] = f[k] ?? 0));
    if (patch.capital > (f.pico ?? 0)) patch.pico = patch.capital;
    const { error } = await supa().from("livro").update(patch).eq("id", "EUA");
    setMsg(error ? { tone: "bad", text: error.message } : { tone: "ok", text: "Livro atualizado." });
    v.reload();
  }

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Fases e limites — Livro EUA</h1>
          <p>Exposição progressiva (M): começar pequeno, aumentar só com trades vencedores, reduzir após perdas.</p>
        </div>
      </div>
      <Msg error={v.error} loading={v.loading} />
      {msg && <div className={`alert ${msg.tone}`}>{msg.text}</div>}
      {L.parar_dia && <div className="alert bad">Limite do DIA atingido ({usd(L.lim_dia)}): encerre o dia.</div>}
      {L.parar_semana && <div className="alert bad">Limite SEMANAL atingido ({usd(L.lim_semana)}): semana seguinte só fase 1.</div>}
      {L.parar_mes && <div className="alert bad">Limite MENSAL atingido ({usd(L.lim_mes)}): sem novas entradas até o fim do mês; revisar 20 trades.</div>}
      {L.alerta_dd && <div className="alert bad">{L.alerta_dd}</div>}
      {L.sweep && <div className="alert ok">O livro dobrou: mover 1/3 do total para a carteira Segura (líquido de IR); a nova base passa a ser o valor pós-sweep.</div>}

      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat label="Fase atual" value={`${L.fase ?? "—"} · ${L.fase_nome ?? ""}`} sub={`Sugestão: ${L.sugestao_fase ?? "—"}`} tone="hl" />
        <Stat label="Drawdown desde o pico" value={pct(L.drawdown)} tone={L.alerta_dd ? "badb" : ""} />
        <Stat label="R / tamanho tier A" value={usd(L.tamanho_tier_a)} sub={`R = ${usd(L.r_valor)} × fator ${num(L.fase_fator, 2)}`} />
        <Stat label="Limites da fase" value={`${L.pos_max ?? "—"} posições`} sub={`Exposição ${usd(L.expo_max_valor)} · prêmio ${usd(L.prem_max_valor)}`} />
      </div>

      <div className="grid g2">
        <Card title="Estado do livro (atualize no fim do dia)">
          {f && (
            <div className="grid g2">
              <Field label="Fase atual (0–4)">
                <select value={f.fase} onChange={(e) => setF({ ...f, fase: Number(e.target.value) })}>
                  {((fases.data as any[]) || []).map((x) => <option key={x.fase} value={x.fase}>{x.fase} — {x.nome}</option>)}
                </select>
              </Field>
              {CAMPOS.map(([k, label, hint]) => (
                <Field key={k} label={label} hint={hint}>
                  <NumInput value={f[k]} onChange={(val) => setF({ ...f, [k]: val })} pctMode={k === "acerto20"} />
                </Field>
              ))}
              <div style={{ alignSelf: "end" }}><button onClick={salvar}>Salvar</button></div>
            </div>
          )}
        </Card>
        <Card title="Tabela de fases">
          <table className="tbl">
            <thead><tr><th>Fase</th><th>Fator</th><th>Pos.</th><th>Expo.</th><th>Prêmio</th><th>Gatilho</th></tr></thead>
            <tbody>
              {((fases.data as any[]) || []).map((x) => (
                <tr key={x.fase} className={x.fase === L.fase ? "hl" : ""}>
                  <td><b>{x.fase}</b> {x.nome}</td>
                  <td>×{num(x.fator, 2)}</td>
                  <td>{x.pos_max}</td>
                  <td>{pct(x.expo_max, 0)}</td>
                  <td>{pct(x.prem_max, 1)}</td>
                  <td style={{ whiteSpace: "normal" }} className="small">{x.gatilho}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            Descida: 1 perda cheia → próximo trade um degrau menor; 2 seguidas → desce uma fase; 3 seguidas → fase 0. Limites: dia {usd(L.lim_dia)}, semana {usd(L.lim_semana)}, mês {usd(L.lim_mes)}.
            Disjuntores de drawdown: −10% / −20% / −30% / −50%.
          </p>
          <p className="note"><Badge tone="neutral">Etapa 3</Badge> O diário de trades vai preencher vitórias/perdas seguidas, resultados e acerto automaticamente.</p>
        </Card>
      </div>
    </>
  );
}
