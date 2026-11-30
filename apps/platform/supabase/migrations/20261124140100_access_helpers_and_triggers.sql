-- ========== Access helpers (private schema, not exposed by the API) ==========
create or replace function private.tier_rank(t public.tier_level) returns int
language sql immutable set search_path = '' as $$
  select case t when 'free' then 0 when 'circle' then 1 when 'academy' then 2 when 'private' then 3 end
$$;

create or replace function private.tier_of(p_user uuid) returns public.tier_level
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when m.period_end is null or m.period_end > now() then m.tier else 'free'::public.tier_level end
       from public.memberships m where m.user_id = p_user),
    'free'::public.tier_level)
$$;

create or replace function private.my_rank() returns int
language sql stable security definer set search_path = '' as $$
  select private.tier_rank(private.tier_of(auth.uid()))
$$;

create or replace function private.my_cohort() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.cohort_id from public.memberships m where m.user_id = auth.uid()
$$;

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role in ('mentor','admin'))
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role = 'admin')
$$;

create or replace function private.can_access_lesson(p_lesson uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lessons l
      join public.levels v on v.id = l.level_id
      join public.courses c on c.id = v.course_id
     where l.id = p_lesson
       and (l.is_free_preview or private.my_rank() >= private.tier_rank(c.min_tier) or private.is_staff()))
$$;

create or replace function private.is_agent_eligible_for(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.tier_rank(private.tier_of(p_user)) >= 2
     and exists (
       select 1 from public.quiz_attempts a
         join public.quizzes q on q.id = a.quiz_id
         join public.lessons l on l.id = q.lesson_id
        where a.user_id = p_user and a.passed and l.is_agent_gate)
$$;

create or replace function private.is_agent_eligible() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_agent_eligible_for(auth.uid())
$$;

create or replace function private.can_access_channel(p_channel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff() or exists (
    select 1 from public.channels c
     where c.id = p_channel
       and private.my_rank() >= private.tier_rank(c.min_tier)
       and (not c.requires_agent or private.is_agent_eligible())
       and (c.cohort_id is null or c.cohort_id = private.my_cohort()))
$$;

create or replace function private.agent_limits(p_tier public.tier_level, out max_positions int, out max_capital_usd numeric)
language sql immutable set search_path = '' as $$
  select case p_tier when 'private' then 5 when 'academy' then 1 else 0 end,
         case p_tier when 'private' then 50000 when 'academy' then 5000 else 0 end::numeric
$$;

create or replace function private.current_disclosures_version() returns text
language sql immutable set search_path = '' as $$ select 'v1-2026-11' $$;

-- ========== Triggers ==========
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger user_settings_touch before update on public.user_settings for each row execute function private.touch_updated_at();
create trigger memberships_touch before update on public.memberships for each row execute function private.touch_updated_at();
create trigger submissions_touch before update on public.submissions for each row execute function private.touch_updated_at();

-- new auth user -> profile, settings, free membership
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), 80), ''));
  insert into public.user_settings (user_id) values (new.id);
  insert into public.memberships (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- posts: mark edits
create or replace function private.posts_mark_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end $$;
create trigger posts_edited before update on public.posts for each row execute function private.posts_mark_edited();

-- level badge when every lesson in a level is done
create or replace function private.on_lesson_completed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_level uuid; v_course uuid; v_total int; v_done int;
begin
  select l.level_id, v.course_id into v_level, v_course
    from public.lessons l join public.levels v on v.id = l.level_id where l.id = new.lesson_id;
  select count(*) into v_total from public.lessons where level_id = v_level;
  select count(*) into v_done from public.lesson_progress p join public.lessons l on l.id = p.lesson_id
   where p.user_id = new.user_id and l.level_id = v_level;
  if v_done >= v_total then
    insert into public.certificates (user_id, course_id, level_id, kind)
    values (new.user_id, v_course, v_level, 'level') on conflict do nothing;
  end if;
  return null;
end $$;
create trigger lesson_progress_badge after insert on public.lesson_progress for each row execute function private.on_lesson_completed();

-- notify member when a submission is graded
create or replace function private.on_submission_graded() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  if new.status in ('graded','returned') and old.status is distinct from new.status then
    select title into v_title from public.assignments where id = new.assignment_id;
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.user_id, 'feedback',
            case when new.status = 'graded' then 'Tugas dinilai: ' else 'Tugas perlu revisi: ' end || v_title,
            left(new.feedback, 280), '/tugas');
  end if;
  return null;
end $$;
create trigger submissions_graded after update on public.submissions for each row execute function private.on_submission_graded();

-- agent guard: tier limits and protected fields
create or replace function private.agent_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_tier public.tier_level; v_max_pos int; v_max_cap numeric; v_active int;
begin
  v_tier := private.tier_of(new.user_id);
  select max_positions, max_capital_usd into v_max_pos, v_max_cap from private.agent_limits(v_tier);
  if new.status <> 'stopped' then
    if new.capital_cap_usd is not null and new.capital_cap_usd > v_max_cap then
      raise exception 'Modal melebihi batas tier kamu (maksimal $%)', v_max_cap using errcode = 'check_violation';
    end if;
    select count(*) into v_active from public.agent_configs
     where user_id = new.user_id and status <> 'stopped' and id <> new.id;
    if v_active >= v_max_pos then
      raise exception 'Jumlah Agent aktif sudah mencapai batas tier kamu (%).', v_max_pos using errcode = 'check_violation';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger agent_configs_guard before insert or update on public.agent_configs for each row execute function private.agent_guard();

create or replace function private.on_agent_stopped() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'stopped' and old.status is distinct from 'stopped' then
    insert into public.notifications (user_id, kind, title, body, link)
    values (new.user_id, 'agent_alert', 'Agent dihentikan',
            'Alasan: ' || coalesce(new.stop_reason, 'manual') || '. Likuiditas ditarik ke wallet kamu.', '/agent');
  end if;
  return null;
end $$;
create trigger agent_configs_stopped after update on public.agent_configs for each row execute function private.on_agent_stopped();
