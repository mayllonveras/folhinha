-- *** APLICADA EM PRODUÇÃO em 05/12/2026 (projeto folhinha-calculo), com autorização do professor. Só cria a função is_partner(); reaplicar é inofensivo. ***
-- is_partner(): a conta logada é de parceiro de venda? Só leitura, para a área dos pais mostrar o atalho para /parceiro.
-- Diferente de _partner_me(), NÃO liga a conta ao parceiro nem concede o privilégio (isso continua acontecendo só ao abrir /parceiro).
-- Vale tanto para conta já ligada quanto para conta cujo e-mail CONFIRMADO foi cadastrado no /adm e ainda não entrou em /parceiro.
-- Reverter: drop function public.is_partner();
begin;

create or replace function public.is_partner() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and (
    exists(select 1 from partners where user_id = auth.uid())
    or exists(select 1 from partners p join auth.users u on u.id = auth.uid()
               where p.user_id is null and u.email_confirmed_at is not null and p.email = lower(trim(u.email))))
$$;

revoke all on function public.is_partner() from public, anon;
grant execute on function public.is_partner() to authenticated;

commit;
