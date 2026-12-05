-- Marcos de sequência de 5 em 5 dias (decisão do professor, 05/12/2026).
-- Antes: 3, 7 e 14 dias (2, 3 e 5 figurinhas) e depois a cada 30 dias (5). O intervalo longo desanimava a criança.
-- Agora: a cada 5 dias seguidos de estudo, 5 figurinhas; a cada 30 dias (mês completo), 10 figurinhas no lugar das 5.
-- Só mudam as duas funções puras abaixo; student_submit_sheet e student_me já as chamam. Nada a regravar nas tabelas.
-- Para desfazer: recriar as duas funções a partir de 2026-11-13-carimbo-figurinha.sql.

create or replace function public._marco_packs(p_streak int) returns int
 language sql immutable
as $$
  select case
    when p_streak < 5 or p_streak % 5 <> 0 then 0
    when p_streak % 30 = 0 then 10
    else 5 end $$;

create or replace function public._next_marco(p_streak int) returns jsonb
 language sql immutable
as $$
  select jsonb_build_object('at', (p_streak / 5 + 1) * 5,
                            'packs', case when (p_streak / 5 + 1) * 5 % 30 = 0 then 10 else 5 end) $$;
