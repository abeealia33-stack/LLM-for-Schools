-- stage_changed_at was being written from the app's clock while created_at and the
-- column default come from the database's. Any drift between the two — 6 seconds on
-- the machine this was found on — stamps a move as having happened before the lead
-- existed, and SA-10's "days in this stage" reads wrong for as long as the skew lasts.
-- Moving the whole write into the database gives it one clock, and makes the row
-- update and its timeline event one transaction, which the pipeline always assumed.
--
-- Returns a status string rather than raising: the two failures here are things a
-- super admin can do by clicking twice, and the caller turns them into form state.
create function public.move_lead_stage(
  p_lead uuid,
  p_actor uuid,
  p_to public.lead_stage,
  p_demo_at timestamptz,
  p_lost_reason public.lead_lost_reason,
  p_lost_note text
) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_from public.lead_stage;
  v_losing boolean := p_to = 'lost';
begin
  select stage into v_from from public.leads where id = p_lead for update;
  if not found then return 'not_found'; end if;
  if v_from = p_to then return 'same_stage'; end if;

  update public.leads
     set stage = p_to,
         stage_changed_at = now(),
         -- Scheduling keeps the new date; every other move leaves the old one alone.
         demo_at = case when p_to = 'demo_scheduled' then p_demo_at else demo_at end,
         -- Reopening a lost lead must not leave its old reason behind (SA-13).
         lost_reason = case when v_losing then p_lost_reason else null end,
         lost_note = case when v_losing then p_lost_note else null end
   where id = p_lead;

  insert into public.lead_events (lead_id, actor_id, kind, from_stage, to_stage, body)
  values (
    p_lead, p_actor, 'stage', v_from, p_to,
    case when v_losing
      then 'Lost: ' || p_lost_reason::text || coalesce(' — ' || p_lost_note, '')
      else null
    end
  );
  return 'ok';
end;
$$;

revoke execute on function public.move_lead_stage(
  uuid, uuid, public.lead_stage, timestamptz, public.lead_lost_reason, text
) from public, anon, authenticated;

grant execute on function public.move_lead_stage(
  uuid, uuid, public.lead_stage, timestamptz, public.lead_lost_reason, text
) to service_role;
