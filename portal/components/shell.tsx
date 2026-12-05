"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supa } from "@/lib/supabase/client";

const NAV = [
  { sep: "Visão" },
  { href: "/", label: "Mercado e funil" },
  { sep: "Seleção" },
  { href: "/triagem", label: "Triagem (Trend Template)" },
  { href: "/fundamentos", label: "Fundamentos (SEPA)" },
  { href: "/candidatas", label: "Candidatas" },
  { href: "/vcp", label: "Bases / VCP" },
  { sep: "Execução" },
  { href: "/radar", label: "Radar da véspera" },
  { href: "/calculadora", label: "Calculadora" },
  { href: "/fases", label: "Fases e limites" },
  { sep: "Sistema" },
  { href: "/parametros", label: "Parâmetros" },
] as const;

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const [owner, setOwner] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supa().auth.getUser();
      setEmail(data.user?.email ?? null);
      const { data: o } = await supa().from("app_owner").select("user_id").limit(1);
      setOwner(!!(o && o.length));
    })();
  }, []);

  async function sair() {
    await supa().auth.signOut();
    window.location.href = "/login";
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Trade System<span>Livro EUA · método Minervini</span></div>
        <nav className="nav">
          {NAV.map((n, i) =>
            "sep" in n ? (
              <div key={i} className="sep">{n.sep}</div>
            ) : (
              <Link key={n.href} href={n.href} className={path === n.href ? "on" : ""}>{n.label}</Link>
            )
          )}
        </nav>
        <div className="side-foot">
          {email}
          <br />
          <button className="ghost sm" onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="main">
        {owner === false && (
          <div className="alert warn">
            Usuário sem acesso aos dados. Se esta é a sua conta, falta registrá-la como dona do portal (passo feito uma única vez no banco).
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
