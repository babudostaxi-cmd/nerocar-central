-- Catálogo de cidades atendidas. Apenas Nerópolis é ativada inicialmente.
-- Os valores existentes, as regiões e os cadastros permanecem intactos.
begin;
set local lock_timeout = '5s';

create table public.nerocar_cidades (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nome text not null check (length(btrim(nome)) between 1 and 150),
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  ativa boolean not null default false,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  unique (nome,uf)
);
alter table public.nerocar_cidades enable row level security;
revoke all on public.nerocar_cidades from public, anon, authenticated;
grant select on public.nerocar_cidades to anon, authenticated, service_role;
create policy cidades_ativas_publicas on public.nerocar_cidades for select to anon, authenticated using (ativa);
create policy cidades_admin_leitura on public.nerocar_cidades for select to authenticated using ((select public.admin_tem_permissao('tarifas','read')));
insert into public.nerocar_cidades(id,nome,uf,ativa,latitude,longitude)
values ('neropolis-go','Nerópolis','GO',true,-16.406,-49.222);

alter table public.passengers add column cidade_id text not null default 'neropolis-go' references public.nerocar_cidades(id);
alter table public.nerocar_tarifas add column cidade_id text not null default 'neropolis-go' references public.nerocar_cidades(id);
-- A chave passa a representar a cidade e a modalidade, sem apagar nenhuma tarifa.
alter table public.nerocar_tarifas drop constraint nerocar_tarifas_pkey, add primary key (cidade_id,vehicle_type);
alter table public.nerocar_regioes_especiais add column cidade_id text not null default 'neropolis-go' references public.nerocar_cidades(id);
alter table public.nerocar_cotacoes add column cidade_id text not null default 'neropolis-go' references public.nerocar_cidades(id);
create index nerocar_passengers_cidade_idx on public.passengers(cidade_id);
create index nerocar_regioes_cidade_idx on public.nerocar_regioes_especiais(cidade_id);
create index nerocar_cotacoes_cidade_idx on public.nerocar_cotacoes(cidade_id);

-- Somente cidades ativas são elegíveis para um novo cadastro.
-- Não permitir a troca direta da cidade do cadastro por um cliente.
create function public.nerocar_validar_cidade_passageiro() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.cidade_id is not distinct from old.cidade_id then return new; end if;
    if current_user in ('authenticated','anon') and not coalesce(public.admin_tem_permissao('clientes','manage'),false) then
      raise exception 'A cidade do cadastro só pode ser alterada pela Nerocar.';
    end if;
  end if;
  if not exists (select 1 from public.nerocar_cidades c where c.id=new.cidade_id and c.ativa) then
    raise exception 'Selecione uma cidade atendida pela Nerocar.';
  end if;
  return new;
end;
$$;
revoke all on function public.nerocar_validar_cidade_passageiro() from public, anon, authenticated;
create trigger nerocar_cidade_passageiro before insert or update of cidade_id on public.passengers
for each row execute function public.nerocar_validar_cidade_passageiro();
commit;
