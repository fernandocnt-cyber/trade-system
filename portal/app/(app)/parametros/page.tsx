"use client";

import { useEffect, useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Card, Msg, NumInput, useData } from "@/components/ui";
import { num, pct } from "@/lib/fmt";

// Seções de telas que saíram do portal (06/12): os valores continuam no banco, só não aparecem aqui.
const OCULTAS = ["VCP", "Sizing", "Limites", "Opções"];
const CHAVES_OCULTAS = ["BR_ExigeOpcoes"]; // opções fora do sistema (06/12)
const ORDEM = ["Universo", "Trend Template", "Fundamentos", "Estocástico", "Mercado", "Rotina"];

export default function Parametros() {
  const q = useData(async () => await supa().from("params").select("*").order("secao").order("ordem"));
  const [edit, setEdit] = useState<Record<string, number | null>>({});
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  useEffect(() => { setEdit({}); }, [q.data]);

  const grupos = useMemo(() => {
    const g: Record<string, any[]> = {};
    ((q.data as any[]) || []).filter((p) => !OCULTAS.includes(p.secao) && !CHAVES_OCULTAS.includes(p.key)).forEach((p) => (g[p.secao] = g[p.secao] || []).push(p));
    return ORDEM.filter((s) => g[s]).map((s) => [s, g[s]] as [string, any[]]).concat(Object.entries(g).filter(([s]) => !ORDEM.includes(s)));
  }, [q.data]);

  const pend = Object.keys(edit).length;
  async function salvar() {
    for (const [key, value] of Object.entries(edit)) {
      if (value === null || Number.isNaN(value)) continue;
      const { error } = await supa().from("params").update({ value, updated_at: new Date().toISOString() }).eq("key", key);
      if (error) return setMsg({ tone: "bad", text: `${key}: ${error.message}` });
    }
    setMsg({ tone: "ok", text: `${pend} parâmetro(s) salvo(s). O funil já reflete os novos valores; os marcados “lido pelo script” valem a partir da próxima triagem.` });
    q.reload();
  }
  async function ligar(key: string, ativo: boolean) {
    const { error } = await supa().from("params").update({ ativo, updated_at: new Date().toISOString() }).eq("key", key);
    setMsg(error ? { tone: "bad", text: `${key}: ${error.message}` }
      : { tone: "ok", text: `${key} ${ativo ? "ligado" : "desligado"}. O funil já reflete; os marcados “lido pelo script” valem a partir da próxima triagem.` });
    q.reload();
  }

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Parâmetros</h1>
          <p>(M) = regra de Minervini · (A) = adaptação. O interruptor liga ou desliga cada parâmetro: desligado, a regra que o usa deixa de valer (o valor fica guardado). Mudanças recalculam triagem, fundamentos e melhores na hora.</p>
        </div>
        <button onClick={salvar} disabled={!pend}>Salvar {pend ? `(${pend})` : ""}</button>
      </div>
      <Msg error={q.error} loading={q.loading} />
      {msg && <div className={`alert ${msg.tone}`}>{msg.text}</div>}
      <div className="grid g2">
        {grupos.map(([secao, ps]) => (
          <Card key={secao} title={secao}>
            <table className="tbl">
              <tbody>
                {ps.map((p) => {
                  const atual = edit[p.key] !== undefined ? edit[p.key] : Number(p.value);
                  return (
                    <tr key={p.key} className={p.ativo === false ? "dim" : ""}>
                      <td style={{ width: 64 }}>
                        <button role="switch" className={`chave ${p.ativo === false ? "" : "on"}`} aria-checked={p.ativo !== false}
                          aria-label={`${p.key}: ${p.ativo === false ? "desligado" : "ligado"}`}
                          title={p.ativo === false ? "Desligado: a regra que usa este parâmetro não se aplica. Toque para ligar." : "Ligado. Toque para desligar."}
                          onClick={() => ligar(p.key, p.ativo === false)}><span /></button>
                      </td>
                      <td style={{ width: 120 }}>
                        <NumInput value={atual} pctMode={p.fmt === "pct"} step={p.fmt === "int" ? "1" : "any"}
                          onChange={(v) => setEdit((e) => ({ ...e, [p.key]: v }))} />
                      </td>
                      <td style={{ width: 50 }} className="muted small">{p.fmt === "pct" ? "%" : ""}</td>
                      <td style={{ whiteSpace: "normal" }}>
                        <b className="small">{p.key}</b>
                        <div className="small muted">{p.descr}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        ))}
      </div>
    </>
  );
}
