# Trade System

Trade system pessoal baseado no método de Mark Minervini, adaptado a opções (IBKR e B3).

- `scripts/` — triagem pós-mercado (Python): universo, Trend Template, RS, fundamentos, cadeia de opções → banco.
- `db/migrations/` — esquema do Supabase (tabelas, regras em views, RLS, carga inicial).
- `portal/` — portal Next.js (Vercel): funil, candidatas, VCP, radar, calculadora, fases, parâmetros.
- `docs/` — regras aprovadas, referência do método, decisões e roadmap.

Contexto completo para o Claude Code em [`CLAUDE.md`](CLAUDE.md).
