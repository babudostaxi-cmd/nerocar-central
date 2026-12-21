begin;
create table public.nerocar_mac_tarifa (
 id integer primary key default 1 check(id=1),
 ativo boolean not null default false,
 bandeirada numeric(10,2) not null default 0 check(bandeirada between 0 and 1000),
 por_km numeric(10,2) not null default 0 check(por_km between 0 and 1000),
 por_min_espera numeric(10,2) not null default 0 check(por_min_espera between 0 and 100),
 minimo numeric(10,2) not null default 0 check(minimo between 0 and 1000),
 check(not ativo or por_km>0)
);
insert into public.nerocar_mac_tarifa(id) values(1);
alter table public.nerocar_mac_tarifa enable row level security;
revoke all on public.nerocar_mac_tarifa from public,anon,authenticated;
grant select on public.nerocar_mac_tarifa to authenticated;
grant update(ativo,bandeirada,por_km,por_min_espera,minimo) on public.nerocar_mac_tarifa to authenticated;
create policy mac_tarifa_leitura on public.nerocar_mac_tarifa for select to authenticated using (true);
create policy mac_tarifa_adm on public.nerocar_mac_tarifa for update to authenticated using ((select public.admin_tem_permissao('tarifas','manage'))) with check ((select public.admin_tem_permissao('tarifas','manage')));
create table public.nerocar_mac_corridas (
 id uuid primary key default gen_random_uuid(),
 motorista_user_id uuid not null default auth.uid(),
 motorista_nome text not null default '',
 destino text not null default '' check(length(destino)<=300),
 origem_solicitacao text not null default 'WhatsApp' check(origem_solicitacao in ('WhatsApp','Telefone','Rua','Particular')),
 iniciado_em timestamptz not null default now(),
 encerrado_em timestamptz,
 status text not null default 'ativa' check(status in ('ativa','finalizada','cancelada')),
 metros integer not null default 0 check(metros between 0 and 2000000),
 segundos integer not null default 0 check(segundos between 0 and 172800),
 espera_segundos integer not null default 0 check(espera_segundos between 0 and segundos),
 bandeirada numeric(10,2) not null default 0,
 por_km numeric(10,2) not null default 0,
 por_min_espera numeric(10,2) not null default 0,
 minimo numeric(10,2) not null default 0,
 valor numeric(12,2) generated always as (case when status='cancelada' then 0 else round(greatest(minimo,bandeirada+metros*por_km/1000+espera_segundos*por_min_espera/60),2) end) stored
);
create unique index mac_corrida_ativa_unica on public.nerocar_mac_corridas(motorista_user_id) where status='ativa';
create index mac_corrida_historico on public.nerocar_mac_corridas(motorista_user_id,iniciado_em desc);
alter table public.nerocar_mac_corridas enable row level security;
revoke all on public.nerocar_mac_corridas from public,anon,authenticated;
grant select on public.nerocar_mac_corridas to authenticated;
grant insert(destino,origem_solicitacao) on public.nerocar_mac_corridas to authenticated;
grant update(metros,segundos,espera_segundos,status) on public.nerocar_mac_corridas to authenticated;
create policy mac_corrida_leitura on public.nerocar_mac_corridas for select to authenticated using (motorista_user_id=(select auth.uid()) or (select public.admin_tem_permissao('historico','read')));
create policy mac_corrida_inicio on public.nerocar_mac_corridas for insert to authenticated with check (motorista_user_id=(select auth.uid()) and status='ativa' and exists(select 1 from public.drivers d where d.user_id=(select auth.uid()) and d.approved=true and d.rejected=false));
create policy mac_corrida_atualizar on public.nerocar_mac_corridas for update to authenticated using (motorista_user_id=(select auth.uid()) and status='ativa') with check (motorista_user_id=(select auth.uid()));
create function public.nerocar_mac_validar() returns trigger language plpgsql set search_path='' as $$
declare t public.nerocar_mac_tarifa%rowtype; nome text; decorrido numeric;
begin
 if tg_op='INSERT' then
  select * into t from public.nerocar_mac_tarifa where id=1;
  if not coalesce(t.ativo,false) then raise exception 'Maçaneta ainda não habilitada pelo ADM'; end if;
  select d.name into nome from public.drivers d where d.user_id=auth.uid() and d.approved=true and d.rejected=false limit 1;
  if nome is null then raise exception 'Motorista não autorizado'; end if;
  new.motorista_user_id:=auth.uid();new.motorista_nome:=nome;
  new.iniciado_em:=clock_timestamp();new.status:='ativa'; new.metros:=0;new.segundos:=0;new.espera_segundos:=0;
  new.bandeirada:=t.bandeirada;new.por_km:=t.por_km;new.por_min_espera:=t.por_min_espera;new.minimo:=t.minimo;
 else
  if old.status<>'ativa' or new.metros<old.metros or new.segundos<old.segundos or new.espera_segundos<old.espera_segundos then raise exception 'Registro encerrado ou medição regressiva'; end if;
  decorrido:=extract(epoch from clock_timestamp()-old.iniciado_em);
  if new.segundos>decorrido+15 or new.metros>new.segundos*55+40 then raise exception 'Medição incompatível com o tempo'; end if;
  if new.status<>'ativa' then new.encerrado_em:=clock_timestamp(); end if;
 end if;
 return new;
end $$;
revoke all on function public.nerocar_mac_validar() from public,anon,authenticated;
create trigger mac_validar before insert or update on public.nerocar_mac_corridas for each row execute function public.nerocar_mac_validar();
commit;