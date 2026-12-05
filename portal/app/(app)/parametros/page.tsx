"use client";

import { useEffect, useMemo, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Card, Msg, NumInput, useData } from "@/components/ui";
import { num, pct } from "@/lib/fmt";

const ORDEM = ["Universo", "Trend Template", "Fundamentos", "Opções", "Sizing", "Limites", "VCP", "Mercado"];

export default function Parametros() {
  const q = useData(async () => await supa().from("params").select("*").order("secao").order("ordem"));
  const tiers = useData(async () => await supa().from("tiers").select("*").order("tier"));
  const [edit, setEdit] = useState<Record<string, number | null>>({});
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  useEffect(() => { setEdit({}); }, [q.data]);

  const grupos = useMemo(() => {
    const g: Record<string, any[]> = {};
    ((q.data as any[]) || []).forEach((p) => (g[p.secao] = g[p.secao] || []).push(p));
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
  async function salvarTier(tier: string, fator: number | null) {
    if (fator === null) return;
    await supa().from("tiers").update({ fator }).eq("tier", tier);
    tiers.reload();
  }

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Parâmetros</h1>
          <p>(M) = regra de Minervini · (A) = adaptação. Mudanças recalculam triagem, candidatas, VCP e limites na hora.</p>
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
                    <tr key={p.key}>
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
        <Card title="Tiers (qualidade do setup)">
          <table className="tbl">
            <tbody>
              {((tiers.data as any[]) || []).map((t) => (
                <tr key={t.tier}>
                  <td style={{ width: 40 }}><b>{t.tier}</b></td>
                  <td style={{ width: 120 }}><NumInput value={Number(t.fator)} onChange={(v) => salvarTier(t.tier, v)} /></td>
                  <td style={{ whiteSpace: "normal" }} className="small">{t.descr}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">Fator × tamanho da fase. Alterações nos tiers salvam na hora.</p>
        </Card>
      </div>
    </>
  );
}
