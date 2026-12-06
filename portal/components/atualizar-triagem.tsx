"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supa } from "@/lib/supabase/client";
import { Badge, Card } from "@/components/ui";
import { dateTime } from "@/lib/fmt";

// Botão "Atualizar triagem" (A): grava um pedido em triagem_pedidos; o vigia no PC (scripts/vigia.py)
// pega o pedido em até 2 min, roda triagem_us.py e devolve progresso e resultado.

// "rapida" (--max 100) existe no vigia, mas não é oferecida aqui: a gravação troca o universo inteiro
// do banco pelas 100 maiores, e o funil ficaria só com elas até a próxima triagem completa.
const MODOS: Record<string, string> = {
  completa: "Completa (~20 min)",
  sem_opcoes: "Sem opções (mais rápida)",
};
const ROTULO: Record<string, { tone: "ok" | "bad" | "warn" | "neutral" | "info"; text: string }> = {
  pendente: { tone: "info", text: "na fila" },
  rodando: { tone: "warn", text: "rodando" },
  cancelar: { tone: "warn", text: "cancelando" },
  ok: { tone: "ok", text: "concluída" },
  erro: { tone: "bad", text: "erro" },
  cancelado: { tone: "neutral", text: "cancelada" },
};
const PC_ONLINE_MIN = 5; // o vigia dá sinal a cada 2 min (e a cada 30 s durante a triagem)

function minutos(a?: string | null, b?: string | null) {
  if (!a) return null;
  const fim = b ? new Date(b).getTime() : Date.now();
  return Math.max(0, Math.round((fim - new Date(a).getTime()) / 60000));
}

export default function AtualizarTriagem({ onConcluida }: { onConcluida?: () => void }) {
  const [ped, setPed] = useState<any>(null);
  const [vigia, setVigia] = useState<any>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [semTabela, setSemTabela] = useState(false);
  const [modo, setModo] = useState("completa");
  const [enviando, setEnviando] = useState(false);
  const statusAnt = useRef<string | null>(null);

  const carrega = useCallback(async () => {
    const [p, v] = await Promise.all([
      supa().from("triagem_pedidos").select("*").order("pedido_em", { ascending: false }).limit(1).maybeSingle(),
      supa().from("triagem_vigia").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (p.error) {
      const faltando = /triagem_pedidos|does not exist|schema cache/i.test(p.error.message);
      setSemTabela(faltando);
      setErro(faltando ? null : p.error.message);
      return;
    }
    setSemTabela(false);
    setErro(null);
    setPed(p.data);
    setVigia(v.data);
    const st = p.data?.status ?? null;
    if (statusAnt.current && ["pendente", "rodando", "cancelar"].includes(statusAnt.current) && st === "ok") onConcluida?.();
    statusAnt.current = st;
  }, [onConcluida]);

  const aberto = ped && ["pendente", "rodando", "cancelar"].includes(ped.status);
  useEffect(() => {
    carrega();
    const t = setInterval(carrega, aberto ? 10000 : 60000);
    return () => clearInterval(t);
  }, [carrega, aberto]);

  async function pedir() {
    setEnviando(true);
    const { error } = await supa().from("triagem_pedidos").insert({ origem: "portal", modo });
    setEnviando(false);
    if (error) setErro(/um_aberto|duplicate/i.test(error.message) ? "Já existe uma triagem na fila ou rodando." : error.message);
    await carrega();
  }
  async function cancelar() {
    if (!ped) return;
    const novo = ped.status === "pendente" ? { status: "cancelado", terminado_em: new Date().toISOString() } : { status: "cancelar" };
    const { error } = await supa().from("triagem_pedidos").update(novo).eq("id", ped.id).in("status", ["pendente", "rodando"]);
    if (error) setErro(error.message);
    await carrega();
  }

  const visto = minutos(vigia?.visto_em);
  const pcOnline = visto !== null && visto <= PC_ONLINE_MIN;
  const r = ped ? ROTULO[ped.status] || { tone: "neutral", text: ped.status } : null;

  if (semTabela) {
    return (
      <Card title="Atualizar triagem">
        <p className="small muted">Falta aplicar a migração 008 no banco para o botão funcionar.</p>
      </Card>
    );
  }

  return (
    <Card
      title="Atualizar triagem"
      right={
        aberto ? (
          <button className="ghost sm" onClick={cancelar} disabled={ped.status === "cancelar"}>Cancelar</button>
        ) : (
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select value={modo} onChange={(e) => setModo(e.target.value)} style={{ width: "auto" }}>
              {Object.entries(MODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button onClick={pedir} disabled={enviando}>{enviando ? "Enviando…" : "Atualizar triagem"}</button>
          </span>
        )
      }
    >
      {erro && <div className="alert bad">Erro: {erro}</div>}
      <p className="small">
        PC:{" "}
        {pcOnline ? (
          <Badge tone="ok">ligado</Badge>
        ) : (
          <Badge tone="warn">sem sinal</Badge>
        )}{" "}
        <span className="muted">
          {vigia?.visto_em
            ? `último sinal ${dateTime(vigia.visto_em)}${vigia.maquina ? ` (${vigia.maquina})` : ""}`
            : "o vigia ainda não foi instalado no PC"}
        </span>
        {!pcOnline && <span className="muted"> — o pedido fica na fila e roda quando o PC ligar.</span>}
      </p>
      {ped ? (
        <>
          <p className="small">
            Último pedido: <Badge tone={r!.tone}>{r!.text}</Badge>{" "}
            <span className="muted">
              {MODOS[ped.modo]?.split(" (")[0] || (ped.modo === "rapida" ? "Teste rápido" : ped.modo)} · {ped.origem === "agenda" ? "automático (agenda)" : "pelo portal"} · pedido {dateTime(ped.pedido_em)}
              {ped.iniciado_em && ` · ${ped.status === "rodando" || ped.status === "cancelar" ? "rodando há" : "levou"} ${minutos(ped.iniciado_em, ped.terminado_em)} min`}
              {ped.terminado_em && ` · fim ${dateTime(ped.terminado_em)}`}
            </span>
          </p>
          {ped.progresso && aberto && <p className="small muted" style={{ fontFamily: "monospace" }}>{ped.progresso}</p>}
          {ped.log_final && !aberto && (
            <details open={ped.status === "erro"}>
              <summary className="small muted">Final do log</summary>
              <pre className="small" style={{ whiteSpace: "pre-wrap", maxHeight: 260, overflow: "auto" }}>{ped.log_final}</pre>
            </details>
          )}
        </>
      ) : (
        <p className="small muted">Nenhum pedido ainda.</p>
      )}
    </Card>
  );
}
