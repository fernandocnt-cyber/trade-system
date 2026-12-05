"use client";

import { useState } from "react";
import { supa } from "@/lib/supabase/client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (modo === "entrar") {
      const { error } = await supa().auth.signInWithPassword({ email, password: senha });
      if (error) setMsg({ tone: "bad", text: error.message });
      else window.location.href = "/";
    } else {
      const { error } = await supa().auth.signUp({ email, password: senha, options: { emailRedirectTo: window.location.origin } });
      if (error) setMsg({ tone: "bad", text: error.message });
      else setMsg({ tone: "ok", text: "Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre." });
    }
    setBusy(false);
  }

  return (
    <div className="login">
      <div className="card">
        <h1>Trade System</h1>
        <p className="muted">Acesso restrito.</p>
        {msg && <div className={`alert ${msg.tone}`}>{msg.text}</div>}
        <form onSubmit={go} className="grid" style={{ gap: 10 }}>
          <label className="field">
            <span className="field-l">E-mail</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span className="field-l">Senha</span>
            <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required minLength={8}
              autoComplete={modo === "entrar" ? "current-password" : "new-password"} />
          </label>
          <button disabled={busy}>{modo === "entrar" ? "Entrar" : "Criar conta"}</button>
        </form>
        <p className="note">
          {modo === "entrar" ? (
            <>Primeiro acesso? <a href="#" onClick={(e) => { e.preventDefault(); setModo("criar"); }}>Criar conta</a></>
          ) : (
            <>Já tem conta? <a href="#" onClick={(e) => { e.preventDefault(); setModo("entrar"); }}>Entrar</a></>
          )}
        </p>
      </div>
    </div>
  );
}
