-- Move a checagem de dono para um schema não exposto pela API (advisor de segurança)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
create or replace function private.is_owner()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_owner where user_id = (select auth.uid())); $$;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;
do $$
declare t text;
begin
  foreach t in array array['app_owner','params','fases','tiers','scan_runs','precos','fundamentos',
                           'opcoes','iv_hist','vcp','radar','livro']
  loop
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using ((select private.is_owner())) with check ((select private.is_owner()))', t);
  end loop;
end $$;
drop function if exists public.is_owner();
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.p(text) from anon;
