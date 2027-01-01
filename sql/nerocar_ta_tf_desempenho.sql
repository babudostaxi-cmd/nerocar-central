-- Migrações aplicadas no Supabase em 01/01/2027. Instalação inicia inativa.
-- Executar por etapas em ambiente novo, validar e só então ativar.
set lock_timeout = '3s';
set statement_timeout = '25s';
create schema if not exists nerocar_desempenho_private;
revoke all on schema nerocar_desempenho_private from public,anon,authenticated;
create table nerocar_desempenho_private.config(
 tipo text primary key check(tipo in ('TA','TF')),
 ativo_desde timestamptz,
 minimo integer not null default 10 check(minimo between 1 and 20)
);
insert into nerocar_desempenho_private.config(tipo) values ('TA'),('TF');
create table nerocar_desempenho_private.estado(
 motorista_id uuid not null references public.drivers(id) on delete cascade,
 tipo text not null references nerocar_desempenho_private.config(tipo),
 ciclo_desde timestamptz not null,
 total integer not null default 0,
 positivas integer not null default 0,
 fase text not null default 'amostra' check(fase in ('amostra','regular','aviso','bloqueio','exclusao')),
 criticas integer not null default 0,
 bloqueado_ate timestamptz,
 excluido boolean not null default false,
 atualizado_em timestamptz not null default now(),
 primary key(motorista_id,tipo)
);
create table nerocar_desempenho_private.eventos(
 id bigint generated always as identity primary key,
 motorista_id uuid not null references public.drivers(id) on delete cascade,
 tipo text not null references nerocar_desempenho_private.config(tipo),
 fase text not null,
 total integer not null,
 positivas integer not null,
 criticas integer not null,
 bloqueado_ate timestamptz,
 ocorrido_em timestamptz not null default clock_timestamp(),
 motivo text
);
create index nr_desempenho_eventos_motorista on nerocar_desempenho_private.eventos(motorista_id,tipo,id desc);
alter table nerocar_desempenho_private.config enable row level security;
alter table nerocar_desempenho_private.estado enable row level security;
alter table nerocar_desempenho_private.eventos enable row level security;
revoke all on all tables in schema nerocar_desempenho_private from public,anon,authenticated;
create function nerocar_desempenho_private.metricas(p_id uuid,p_tipo text,p_desde timestamptz)
returns table(total integer,positivas integer)
language sql stable set search_path='' as $$
 with eventos as (
  select 'a:'||a.id::text as chave, a.assigned_at as ordem,
   a.status in ('Aceita','Concluída','Cancelada pelo motorista') as positiva
  from public.ride_dispatch_attempts a
  where p_tipo='TA' and a.driver_id=p_id and a.assigned_at>=p_desde and
   (a.status in ('Aceita','Concluída','Cancelada pelo motorista','Recusada pelo motorista')
    or (a.status='Prazo de aceite encerrado' and a.finished_at>=a.assigned_at+interval '30 seconds'))
  union all
  select 'r:'||a.id::text,a.atribuido_em,a.status='accepted'
  from public.nerocar_repasse_tentativas a
  where p_tipo='TA' and a.motorista_id=p_id and a.atribuido_em>=p_desde
   and (a.status in ('accepted','refused') or (a.status='expired' and a.respondido_em>=a.prazo_aceite_em))
  union all
  select 'a:'||a.id::text,
   case when a.status='Cancelada pelo motorista' then a.finished_at else coalesce(r.completed_at,a.finished_at) end,
   a.status<>'Cancelada pelo motorista'
  from public.ride_dispatch_attempts a
  left join public.rides r on r.id=a.ride_id
  where p_tipo='TF' and a.driver_id=p_id and a.assigned_at>=p_desde
   and (a.status='Cancelada pelo motorista' or
      (a.status in ('Aceita','Concluída') and r.status='completed' and r.driver_id=p_id))
  union all
  select 'r:'||r.id::text,coalesce(r.finalizado_em,r.cancelado_em),r.status<>'cancelled'
  from public.nerocar_repasses r
  where p_tipo='TF' and r.motorista_id=p_id and r.aceito_em>=p_desde
   and exists(select 1 from public.nerocar_repasse_tentativas a where a.repasse_id=r.id and a.motorista_id=p_id and a.status='accepted')
   and ((r.status in ('completed','awaiting_confirmation','disputed') and r.finalizado_em is not null)
       or (r.status='cancelled' and r.motivo_cancelamento like 'Cancelado pelo executor:%'))
 ), janela as (select positiva from eventos order by ordem desc nulls last,chave desc limit 20)
 select count(*)::integer,count(*) filter(where positiva)::integer from janela;
$$;
create function nerocar_desempenho_private.classificar(p_tipo text,p_total integer,p_positivas integer,p_min integer,p_criticas integer)
returns text language sql immutable set search_path='' as $$
 select case
 when p_total<p_min then 'amostra'
 when p_tipo='TF' and p_positivas*100 < p_total*70 then 'exclusao'
 when p_tipo='TF' and p_positivas*100 < p_total*80 then 'bloqueio'
 when p_tipo='TF' and p_positivas*100 < p_total*90 then 'aviso'
 when p_tipo='TA' and p_positivas*100 < p_total*70 and p_criticas>=2 then 'exclusao'
 when p_tipo='TA' and p_positivas*100 < p_total*70 then 'bloqueio'
 when p_tipo='TA' and p_positivas*100 < p_total*80 then 'aviso'
 else 'regular' end;
$$;
create function nerocar_desempenho_private.liberado(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from nerocar_desempenho_private.estado e join nerocar_desempenho_private.config c using(tipo)
 where e.motorista_id=p_id and c.ativo_desde is not null and (e.excluido or e.bloqueado_ate>now()));
$$;
create function nerocar_desempenho_private.excluido(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from nerocar_desempenho_private.estado e join nerocar_desempenho_private.config c using(tipo)
 where e.motorista_id=p_id and c.ativo_desde is not null and e.excluido);
$$;
create function nerocar_desempenho_private.reconciliar(p_id uuid,p_tipo text)
returns void language plpgsql security definer set search_path='' as $$
declare c nerocar_desempenho_private.config%rowtype;
 e nerocar_desempenho_private.estado%rowtype;
 v_total int; v_positivas int; v_fase text; v_criticas int; v_ate timestamptz; v_excluido bool;
begin
 if p_id is null then return; end if;
 select * into c from nerocar_desempenho_private.config where tipo=p_tipo;
 if c.ativo_desde is null then return; end if;
 if not exists(select 1 from public.drivers where id=p_id) then return; end if;
 insert into nerocar_desempenho_private.estado(motorista_id,tipo,ciclo_desde)
 values(p_id,p_tipo,c.ativo_desde) on conflict do nothing;
 select * into e from nerocar_desempenho_private.estado where motorista_id=p_id and tipo=p_tipo for update;
 if e.excluido or e.bloqueado_ate>now() then return; end if;
 if e.bloqueado_ate is not null then
   update nerocar_desempenho_private.estado set ciclo_desde=e.bloqueado_ate,total=0,positivas=0,
    fase='amostra',bloqueado_ate=null,atualizado_em=now() where motorista_id=p_id and tipo=p_tipo returning * into e;
   insert into nerocar_desempenho_private.eventos(motorista_id,tipo,fase,total,positivas,criticas,motivo)
    values(p_id,p_tipo,'recuperacao',0,0,e.criticas,'Bloqueio temporário encerrado; nova janela de avaliação.');
 end if;
 select m.total,m.positivas into v_total,v_positivas from nerocar_desempenho_private.metricas(p_id,p_tipo,e.ciclo_desde) m;
 v_fase:=nerocar_desempenho_private.classificar(p_tipo,v_total,v_positivas,c.minimo,e.criticas);
 v_criticas:=e.criticas;v_excluido:=false;v_ate:=null;
 if v_fase in ('bloqueio','exclusao') then
  v_criticas:=v_criticas+1;
  if v_fase='exclusao' then v_excluido:=true;
  else v_ate:=clock_timestamp()+case when p_tipo='TA' and v_criticas=2 then interval '48 hours' else interval '24 hours' end; end if;
 end if;
 if (e.total,e.positivas,e.fase) is distinct from (v_total,v_positivas,v_fase) or v_excluido or v_ate is not null then
 update nerocar_desempenho_private.estado set total=v_total,positivas=v_positivas,fase=v_fase,criticas=v_criticas,
  bloqueado_ate=v_ate,excluido=v_excluido,atualizado_em=now() where motorista_id=p_id and tipo=p_tipo;
 end if;
 if e.fase<>v_fase or v_excluido or v_ate is not null then
  if v_fase in ('aviso','bloqueio','exclusao') or e.fase='aviso' then
   insert into nerocar_desempenho_private.eventos(motorista_id,tipo,fase,total,positivas,criticas,bloqueado_ate)
   values(p_id,p_tipo,v_fase,v_total,v_positivas,v_criticas,v_ate);
  end if;
 end if;
 if v_excluido or v_ate is not null then
   delete from public.driver_queue where driver_id=p_id and status='waiting';
 end if;
end;
$$;
create function nerocar_desempenho_private.resumo(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(c.tipo,jsonb_build_object(
  'ativo',c.ativo_desde is not null,
  'total',case when e.bloqueado_ate<=now() and not e.excluido then 0 else coalesce(e.total,0) end,
  'positivas',case when e.bloqueado_ate<=now() and not e.excluido then 0 else coalesce(e.positivas,0) end,
  'taxa',case when e.bloqueado_ate<=now() and not e.excluido then null when e.total>0 then round(e.positivas*100.0/e.total,1) else null end,
  'fase',case when e.bloqueado_ate<=now() and not e.excluido then 'amostra' else coalesce(e.fase,'amostra') end,
  'minimo',c.minimo,'janela',20,'criticas',coalesce(e.criticas,0),
  'excluido',coalesce(e.excluido,false),'bloqueado_ate',case when e.bloqueado_ate>now() then e.bloqueado_ate else null end,
  'evento',(select jsonb_build_object('id',h.id,'fase',h.fase,'ocorrido_em',h.ocorrido_em)
    from nerocar_desempenho_private.eventos h where h.motorista_id=p_id and h.tipo=c.tipo order by h.id desc limit 1)
  )), '{}'::jsonb)
 from nerocar_desempenho_private.config c left join nerocar_desempenho_private.estado e on e.motorista_id=p_id and e.tipo=c.tipo;
$$;
create function public.nerocar_meu_desempenho()
returns jsonb language plpgsql security definer set search_path='' as $$
declare p_id uuid;
begin
 if auth.uid() is null then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 select id into strict p_id from public.drivers where user_id=auth.uid();
 perform nerocar_desempenho_private.reconciliar(p_id,'TA');
 perform nerocar_desempenho_private.reconciliar(p_id,'TF');
 return nerocar_desempenho_private.resumo(p_id);
 exception when no_data_found then return null;
end;
$$;
create function public.nerocar_admin_desempenho_listar()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.admin_tem_permissao('motoristas','read') then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
 return coalesce((select jsonb_object_agg(d.id::text,nerocar_desempenho_private.resumo(d.id)) from public.drivers d),'{}'::jsonb);
end;
$$;
revoke execute on all functions in schema nerocar_desempenho_private from public,anon,authenticated;
revoke execute on function public.nerocar_meu_desempenho(),public.nerocar_admin_desempenho_listar() from public,anon,authenticated;
grant execute on function public.nerocar_meu_desempenho(),public.nerocar_admin_desempenho_listar() to authenticated;


-- Integração
set lock_timeout='3s';
set statement_timeout='25s';
create function nerocar_desempenho_private.evento_app_tentativa()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
 if new.status in ('Aceita','Concluída','Cancelada pelo motorista','Recusada pelo motorista','Prazo de aceite encerrado') then
   perform nerocar_desempenho_private.reconciliar(new.driver_id,'TA');
 end if;
 if new.status in ('Cancelada pelo motorista','Concluída') then
   perform nerocar_desempenho_private.reconciliar(new.driver_id,'TF');
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.evento_app_corrida()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and old.status is distinct from new.status then
  perform nerocar_desempenho_private.reconciliar(new.driver_id,'TF');
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.evento_repasse_tentativa()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
 if new.status in ('accepted','refused','expired') then
  perform nerocar_desempenho_private.reconciliar(new.motorista_id,'TA');
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.evento_repasse()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status is distinct from old.status and new.status in ('completed','cancelled','awaiting_confirmation','disputed') then
  perform nerocar_desempenho_private.reconciliar(new.motorista_id,'TF');
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.guardar_fila()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='waiting' and not nerocar_desempenho_private.liberado(new.driver_id) then
   raise exception 'Seu acesso a novas corridas está bloqueado por desempenho. Consulte TA e TF.' using errcode='42501';
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.guardar_corrida()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.driver_id is not null and new.status in ('pending','accepted') and
  (tg_op='INSERT' or new.driver_id is distinct from old.driver_id)
  and not nerocar_desempenho_private.liberado(new.driver_id) then
  raise exception 'Motorista bloqueado por desempenho.' using errcode='42501';
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.guardar_repasse()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('completed','cancelled') then return new; end if;
 if new.remetente_id is not null and (tg_op='INSERT' or new.remetente_id is distinct from old.remetente_id)
  and not nerocar_desempenho_private.liberado(new.remetente_id) then
  raise exception 'Envio de novos repasses bloqueado por desempenho.' using errcode='42501';
 end if;
 if new.motorista_id is not null and (tg_op='INSERT' or new.motorista_id is distinct from old.motorista_id)
  and not nerocar_desempenho_private.liberado(new.motorista_id) then
  raise exception 'Motorista bloqueado por desempenho.' using errcode='42501';
 end if;
 return new;
end;$$;
create function nerocar_desempenho_private.guardar_compartilha()
returns trigger language plpgsql security definer set search_path='' as $$
declare p_id uuid;
begin
 if new.status='available' and (tg_op='INSERT' or old.status is distinct from 'available' or new.driver_user_id is distinct from old.driver_user_id) then
  select id into p_id from public.drivers where user_id=new.driver_user_id;
  if p_id is not null and not nerocar_desempenho_private.liberado(p_id) then
   raise exception 'Publicação de novas viagens bloqueada por desempenho.' using errcode='42501';
  end if;
 end if;
 return new;
end;$$;
revoke execute on all functions in schema nerocar_desempenho_private from public,anon,authenticated;
create trigger nr_desempenho_guardar_fila before insert or update on public.driver_queue for each row execute function nerocar_desempenho_private.guardar_fila();
create trigger nr_desempenho_guardar_corrida before insert or update on public.rides for each row execute function nerocar_desempenho_private.guardar_corrida();
create trigger nr_desempenho_guardar_repasse before insert or update on public.nerocar_repasses for each row execute function nerocar_desempenho_private.guardar_repasse();
create trigger nr_desempenho_guardar_compartilha before insert or update on public.shared_trips for each row execute function nerocar_desempenho_private.guardar_compartilha();
create trigger zz_nr_desempenho_app_tentativa after insert or update of status on public.ride_dispatch_attempts for each row execute function nerocar_desempenho_private.evento_app_tentativa();
create trigger zz_nr_desempenho_app_corrida after update of status on public.rides for each row execute function nerocar_desempenho_private.evento_app_corrida();
create trigger zz_nr_desempenho_repasse_tentativa after insert or update of status on public.nerocar_repasse_tentativas for each row execute function nerocar_desempenho_private.evento_repasse_tentativa();
create trigger zz_nr_desempenho_repasse after update of status on public.nerocar_repasses for each row execute function nerocar_desempenho_private.evento_repasse();
CREATE OR REPLACE FUNCTION public.meu_status_fila()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

DECLARE

    v_driver_id uuid;
    v_approved boolean;
    v_rejected boolean;
    v_active boolean;

BEGIN

    SELECT
        id,
        approved,
        rejected,
        active
    INTO
        v_driver_id,
        v_approved,
        v_rejected,
        v_active
    FROM public.drivers
    WHERE user_id = (SELECT auth.uid());

    IF v_driver_id IS NULL THEN
        RETURN 'outside';
    END IF;

    IF v_rejected = true THEN
        RETURN 'rejected';
    END IF;

    IF v_approved IS DISTINCT FROM true THEN
        RETURN 'pending';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.nerocar_ocupacao_motoristas
        WHERE motorista_id = v_driver_id
    ) OR EXISTS (
        SELECT 1
        FROM public.rides
        WHERE driver_id = v_driver_id
          AND status IN ('pending', 'accepted')
    ) THEN
        RETURN 'busy';
    END IF;

    IF v_active IS DISTINCT FROM true THEN
        RETURN 'outside';
    END IF;

    IF nerocar_desempenho_private.excluido(v_driver_id) THEN RETURN 'desempenho_excluido'; END IF;
    IF NOT nerocar_desempenho_private.liberado(v_driver_id) THEN RETURN 'desempenho_bloqueado'; END IF;
    IF NOT nerocar_fin_private.liberado(v_driver_id) THEN RETURN 'financeiro_bloqueado'; END IF;
    IF EXISTS (SELECT 1 FROM public.driver_queue
        WHERE driver_id = v_driver_id
          AND status = 'waiting'
    ) THEN
        RETURN 'waiting';
    END IF;

    RETURN 'outside';

END;

$function$


-- TF mensal
set lock_timeout='3s'; set statement_timeout='25s';
create function nerocar_desempenho_private.inicio_mes()
returns timestamptz language sql stable set search_path='' as $$
 select date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$$;
revoke execute on function nerocar_desempenho_private.inicio_mes() from public,anon,authenticated;
create or replace function nerocar_desempenho_private.metricas(p_id uuid,p_tipo text,p_desde timestamptz)
returns table(total integer,positivas integer)
language sql stable set search_path='' as $$
 with eventos as (
  select 'a:'||a.id::text as chave, a.assigned_at as ordem,
   a.status in ('Aceita','Concluída','Cancelada pelo motorista') as positiva
  from public.ride_dispatch_attempts a
  where p_tipo='TA' and a.driver_id=p_id and a.assigned_at>=p_desde and
   (a.status in ('Aceita','Concluída','Cancelada pelo motorista','Recusada pelo motorista')
    or (a.status='Prazo de aceite encerrado' and a.finished_at>=a.assigned_at+interval '30 seconds'))
  union all
  select 'r:'||a.id::text,a.atribuido_em,a.status='accepted'
  from public.nerocar_repasse_tentativas a
  where p_tipo='TA' and a.motorista_id=p_id and a.atribuido_em>=p_desde
   and (a.status in ('accepted','refused') or (a.status='expired' and a.respondido_em>=a.prazo_aceite_em))
  union all
  select 'a:'||a.id::text,
   case when a.status='Cancelada pelo motorista' then a.finished_at else coalesce(r.completed_at,a.finished_at) end,
   a.status<>'Cancelada pelo motorista'
  from public.ride_dispatch_attempts a
  left join public.rides r on r.id=a.ride_id
  where p_tipo='TF' and a.driver_id=p_id and a.assigned_at>=p_desde
   and (a.status='Cancelada pelo motorista' or
      (a.status in ('Aceita','Concluída') and r.status='completed' and r.driver_id=p_id))
  union all
  select 'r:'||r.id::text,coalesce(r.finalizado_em,r.cancelado_em),r.status<>'cancelled'
  from public.nerocar_repasses r
  where p_tipo='TF' and r.motorista_id=p_id and r.aceito_em>=p_desde
   and exists(select 1 from public.nerocar_repasse_tentativas a where a.repasse_id=r.id and a.motorista_id=p_id and a.status='accepted')
   and ((r.status in ('completed','awaiting_confirmation','disputed') and r.finalizado_em is not null)
       or (r.status='cancelled' and r.motivo_cancelamento like 'Cancelado pelo executor:%'))
 ), janela as (select positiva from eventos order by ordem desc nulls last,chave desc limit case when p_tipo='TA' then 20 else null end)
 select count(*)::integer,count(*) filter(where positiva)::integer from janela;
$$;
create or replace function nerocar_desempenho_private.reconciliar(p_id uuid,p_tipo text)
returns void language plpgsql security definer set search_path='' as $$
declare c nerocar_desempenho_private.config%rowtype;
 e nerocar_desempenho_private.estado%rowtype;
 v_total int; v_positivas int; v_fase text; v_criticas int; v_ate timestamptz; v_excluido bool;
begin
 if p_id is null then return; end if;
 select * into c from nerocar_desempenho_private.config where tipo=p_tipo;
 if c.ativo_desde is null then return; end if;
 if not exists(select 1 from public.drivers where id=p_id) then return; end if;
 insert into nerocar_desempenho_private.estado(motorista_id,tipo,ciclo_desde)
 values(p_id,p_tipo,c.ativo_desde) on conflict do nothing;
 select * into e from nerocar_desempenho_private.estado where motorista_id=p_id and tipo=p_tipo for update;
 if e.excluido or e.bloqueado_ate>now() then return; end if;
 if e.bloqueado_ate is not null then
   update nerocar_desempenho_private.estado set ciclo_desde=e.bloqueado_ate,total=0,positivas=0,
    fase='amostra',bloqueado_ate=null,atualizado_em=now() where motorista_id=p_id and tipo=p_tipo returning * into e;
   insert into nerocar_desempenho_private.eventos(motorista_id,tipo,fase,total,positivas,criticas,motivo)
    values(p_id,p_tipo,'recuperacao',0,0,e.criticas,'Bloqueio temporário encerrado; nova janela de avaliação.');
 end if;
 if p_tipo='TF' and e.ciclo_desde<nerocar_desempenho_private.inicio_mes() then
   update nerocar_desempenho_private.estado set ciclo_desde=nerocar_desempenho_private.inicio_mes(), total=0,positivas=0,
     fase='amostra',atualizado_em=now() where motorista_id=p_id and tipo=p_tipo returning * into e;
 end if;
 select m.total,m.positivas into v_total,v_positivas from nerocar_desempenho_private.metricas(p_id,p_tipo,e.ciclo_desde) m;
 v_fase:=nerocar_desempenho_private.classificar(p_tipo,v_total,v_positivas,c.minimo,e.criticas);
 v_criticas:=e.criticas;v_excluido:=false;v_ate:=null;
 if v_fase in ('bloqueio','exclusao') then
  v_criticas:=v_criticas+1;
  if v_fase='exclusao' then v_excluido:=true;
  else v_ate:=clock_timestamp()+case when p_tipo='TA' and v_criticas=2 then interval '48 hours' else interval '24 hours' end; end if;
 end if;
 if (e.total,e.positivas,e.fase) is distinct from (v_total,v_positivas,v_fase) or v_excluido or v_ate is not null then
 update nerocar_desempenho_private.estado set total=v_total,positivas=v_positivas,fase=v_fase,criticas=v_criticas,
  bloqueado_ate=v_ate,excluido=v_excluido,atualizado_em=now() where motorista_id=p_id and tipo=p_tipo;
 end if;
 if e.fase<>v_fase or v_excluido or v_ate is not null then
  if v_fase in ('aviso','bloqueio','exclusao') or e.fase='aviso' then
   insert into nerocar_desempenho_private.eventos(motorista_id,tipo,fase,total,positivas,criticas,bloqueado_ate)
   values(p_id,p_tipo,v_fase,v_total,v_positivas,v_criticas,v_ate);
  end if;
 end if;
 if v_excluido or v_ate is not null then
   delete from public.driver_queue where driver_id=p_id and status='waiting';
 end if;
end;
$$;
create or replace function nerocar_desempenho_private.resumo(p_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(c.tipo,jsonb_build_object(
  'ativo',c.ativo_desde is not null,
  'total',case when not e.excluido and (e.bloqueado_ate<=now() or (e.bloqueado_ate is null and c.tipo='TF' and e.ciclo_desde<nerocar_desempenho_private.inicio_mes())) then 0 else coalesce(e.total,0) end,
  'positivas',case when not e.excluido and (e.bloqueado_ate<=now() or (e.bloqueado_ate is null and c.tipo='TF' and e.ciclo_desde<nerocar_desempenho_private.inicio_mes())) then 0 else coalesce(e.positivas,0) end,
  'taxa',case when not e.excluido and (e.bloqueado_ate<=now() or (e.bloqueado_ate is null and c.tipo='TF' and e.ciclo_desde<nerocar_desempenho_private.inicio_mes())) then null when e.total>0 then round(e.positivas*100.0/e.total,1) else null end,
  'fase',case when not e.excluido and (e.bloqueado_ate<=now() or (e.bloqueado_ate is null and c.tipo='TF' and e.ciclo_desde<nerocar_desempenho_private.inicio_mes())) then 'amostra' else coalesce(e.fase,'amostra') end,
  'minimo',c.minimo,'janela',case when c.tipo='TA' then 20 else null end,'periodo',case when c.tipo='TA' then 'recentes' else 'mensal' end,'criticas',coalesce(e.criticas,0),
  'excluido',coalesce(e.excluido,false),'bloqueado_ate',case when e.bloqueado_ate>now() then e.bloqueado_ate else null end,
  'evento',(select jsonb_build_object('id',h.id,'fase',h.fase,'ocorrido_em',h.ocorrido_em)
    from nerocar_desempenho_private.eventos h where h.motorista_id=p_id and h.tipo=c.tipo order by h.id desc limit 1)
  )), '{}'::jsonb)
 from nerocar_desempenho_private.config c left join nerocar_desempenho_private.estado e on e.motorista_id=p_id and e.tipo=c.tipo;
$$;

-- ATIVAÇÃO (somente após validação):
-- update nerocar_desempenho_private.config set ativo_desde=clock_timestamp() where ativo_desde is null;
