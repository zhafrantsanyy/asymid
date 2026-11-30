-- ========== Member RPCs (public schema, callable by signed-in users) ==========

create or replace function public.get_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_course uuid; v_total int; v_done int; v_next jsonb; v_cohort jsonb; v_m record;
  v_agent jsonb; v_open int; v_avg numeric; v_event jsonb; v_streak int; v_today date;
begin
  if v_uid is null then raise exception 'Belum masuk' using errcode = '28000'; end if;
  v_today := (now() at time zone 'Asia/Jakarta')::date;
  select m.*, p.full_name into v_m from public.memberships m join public.profiles p on p.id = m.user_id where m.user_id = v_uid;
  select id into v_course from public.courses order by created_at limit 1;

  select count(*) into v_total from public.lessons l join public.levels v on v.id = l.level_id where v.course_id = v_course;
  select count(*) into v_done from public.lesson_progress p join public.lessons l on l.id = p.lesson_id
    join public.levels v on v.id = l.level_id where p.user_id = v_uid and v.course_id = v_course;

  select jsonb_build_object('id', l.id, 'title', l.title, 'kind', l.kind, 'duration_min', l.duration_min,
                            'level_code', v.code, 'level_title', v.title)
    into v_next
    from public.lessons l join public.levels v on v.id = l.level_id
   where v.course_id = v_course
     and not exists (select 1 from public.lesson_progress p where p.user_id = v_uid and p.lesson_id = l.id)
   order by v.position, l.position limit 1;

  select jsonb_build_object('name', c.name, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
           'week', least(greatest(((v_today - c.starts_on) / 7) + 1, 1), ((c.ends_on - c.starts_on) / 7) + 1),
           'weeks_total', ((c.ends_on - c.starts_on) / 7) + 1)
    into v_cohort from public.cohorts c where c.id = v_m.cohort_id;

  select jsonb_build_object('eligible', private.is_agent_eligible_for(v_uid),
           'status', (select a.status from public.agent_configs a where a.user_id = v_uid
                       order by (a.status = 'stopped'), a.updated_at desc limit 1),
           'gate_progress', jsonb_build_object(
              'done', (select count(*) from public.lesson_progress p join public.lessons l on l.id = p.lesson_id
                        join public.levels v on v.id = l.level_id where p.user_id = v_uid and v.course_id = v_course and v.position <= 4),
              'total', (select count(*) from public.lessons l join public.levels v on v.id = l.level_id
                        where v.course_id = v_course and v.position <= 4)))
    into v_agent;

  select count(*) into v_open from public.assignments a
   where private.tier_rank(private.tier_of(v_uid)) >= 2
     and (a.cohort_id is null or a.cohort_id = v_m.cohort_id)
     and not exists (select 1 from public.submissions s where s.assignment_id = a.id and s.user_id = v_uid and s.status <> 'returned');

  select round(avg(best)) into v_avg from (
    select max(score) as best from public.quiz_attempts where user_id = v_uid group by quiz_id) t;

  select jsonb_build_object('title', e.title, 'starts_at', e.starts_at, 'kind', e.kind) into v_event
    from public.events e
   where e.starts_at > now() and e.kind <> 'deadline'
     and private.tier_rank(private.tier_of(v_uid)) >= private.tier_rank(e.min_tier)
     and (e.cohort_id is null or e.cohort_id = v_m.cohort_id)
   order by e.starts_at limit 1;

  with d as (
    select distinct (completed_at at time zone 'Asia/Jakarta')::date as day from public.lesson_progress where user_id = v_uid
    union
    select distinct (created_at at time zone 'Asia/Jakarta')::date from public.quiz_attempts where user_id = v_uid
  ), g as (select day, day + (row_number() over (order by day desc))::int as grp from d)
  select case when max(day) >= v_today - 1 then
           (select count(*) from g where grp = (select g2.grp from g g2 order by g2.day desc limit 1)) else 0 end
    into v_streak from g;

  return jsonb_build_object(
    'full_name', v_m.full_name,
    'tier', private.tier_of(v_uid),
    'role', v_m.role,
    'period_end', v_m.period_end,
    'cohort', v_cohort,
    'progress', jsonb_build_object('done', v_done, 'total', v_total),
    'next_lesson', v_next,
    'agent', v_agent,
    'open_assignments', v_open,
    'avg_quiz_score', v_avg,
    'next_event', v_event,
    'streak_days', coalesce(v_streak, 0));
end $$;

-- quiz grading happens on the server; answer keys never leave the database
create or replace function public.submit_quiz(p_quiz uuid, p_answers int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_lesson uuid; v_pass int; v_recent int;
  v_total int; v_correct int; v_score int; v_passed boolean; v_wrong int[];
begin
  if v_uid is null then raise exception 'Belum masuk' using errcode = '28000'; end if;
  select q.lesson_id, q.pass_score into v_lesson, v_pass from public.quizzes q where q.id = p_quiz;
  if v_lesson is null then raise exception 'Kuis tidak ditemukan'; end if;
  if not private.can_access_lesson(v_lesson) then raise exception 'Kamu belum punya akses ke kuis ini' using errcode = '42501'; end if;

  select count(*) into v_recent from public.quiz_attempts
   where user_id = v_uid and quiz_id = p_quiz and created_at > now() - interval '24 hours';
  if v_recent >= 3 then raise exception 'Batas 3 percobaan per 24 jam sudah tercapai. Coba lagi besok.'; end if;

  select count(*),
         count(*) filter (where k.correct_index = p_answers[qq.position]),
         coalesce(array_agg(qq.position order by qq.position) filter (where k.correct_index is distinct from p_answers[qq.position]), '{}')
    into v_total, v_correct, v_wrong
    from public.quiz_questions qq join private.quiz_keys k on k.question_id = qq.id
   where qq.quiz_id = p_quiz;
  if v_total = 0 then raise exception 'Kuis belum punya soal'; end if;

  v_score := round(100.0 * v_correct / v_total);
  v_passed := v_score >= v_pass;

  insert into public.quiz_attempts (user_id, quiz_id, answers, score, passed)
  values (v_uid, p_quiz, to_jsonb(p_answers), v_score, v_passed);

  if v_passed then
    insert into public.lesson_progress (user_id, lesson_id) values (v_uid, v_lesson) on conflict do nothing;
  end if;

  return jsonb_build_object('score', v_score, 'passed', v_passed, 'pass_score', v_pass,
                            'wrong_positions', to_jsonb(v_wrong), 'attempts_left', greatest(0, 2 - v_recent));
end $$;

create or replace function public.verify_certificate(p_code text)
returns table (full_name text, course_title text, level_code text, level_title text, kind text, issued_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.full_name, c.title, v.code, v.title, ce.kind, ce.issued_at
    from public.certificates ce
    join public.profiles p on p.id = ce.user_id
    join public.courses c on c.id = ce.course_id
    left join public.levels v on v.id = ce.level_id
   where ce.verify_code = p_code
$$;

-- ========== Agent lifecycle RPCs ==========
create or replace function private.own_agent(p_agent uuid) returns public.agent_configs
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs;
begin
  select * into r from public.agent_configs where id = p_agent and (user_id = auth.uid() or private.is_staff());
  if r.id is null then raise exception 'Agent tidak ditemukan' using errcode = '42501'; end if;
  return r;
end $$;

create or replace function public.agent_accept_disclosures(p_agent uuid, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.status <> 'draft' then raise exception 'Agent sudah berjalan'; end if;
  if p_version <> private.current_disclosures_version() then raise exception 'Versi pernyataan risiko sudah berubah. Muat ulang halaman.'; end if;
  update public.agent_configs set disclosures_version = p_version, disclosures_accepted_at = now() where id = p_agent;
end $$;

create or replace function public.agent_record_permission(p_agent uuid, p_grant_ref text, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.status <> 'draft' then raise exception 'Agent sudah berjalan'; end if;
  if p_days not in (7, 30, 90) then raise exception 'Masa berlaku izin harus 7, 30, atau 90 hari'; end if;
  update public.agent_configs
     set permission_grant_ref = left(p_grant_ref, 200), permission_expires_at = now() + make_interval(days => p_days),
         permission_revoked_at = null
   where id = p_agent;
end $$;

create or replace function public.agent_start_simulation(p_agent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.user_id <> auth.uid() then raise exception 'Hanya pemilik yang bisa memulai Agent' using errcode = '42501'; end if;
  if not private.is_agent_eligible() then raise exception 'Agent terbuka untuk Academy/Private yang sudah lulus Ujian L3' using errcode = '42501'; end if;
  if r.status <> 'draft' then raise exception 'Agent sudah berjalan'; end if;
  if r.wallet_address is null or r.pool_id is null or r.preset is null or r.capital_cap_usd is null then
    raise exception 'Lengkapi wallet, pool, strategi, dan modal dulu';
  end if;
  if r.disclosures_version is distinct from private.current_disclosures_version() then raise exception 'Setujui pernyataan risiko dulu'; end if;
  if r.permission_expires_at is null or r.permission_expires_at <= now() or r.permission_revoked_at is not null then
    raise exception 'Berikan izin terbatas dulu';
  end if;
  update public.agent_configs set status = 'simulating', simulation_started_at = now() where id = p_agent;
  insert into public.agent_events (agent_id, user_id, kind, message)
  values (p_agent, r.user_id, 'simulation_started', 'Mode simulasi 7 hari dimulai. Tidak ada transaksi on-chain.');
end $$;

create or replace function public.agent_go_live(p_agent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.user_id <> auth.uid() then raise exception 'Hanya pemilik yang bisa menjalankan Agent' using errcode = '42501'; end if;
  if not private.is_agent_eligible() then raise exception 'Agent terbuka untuk Academy/Private yang sudah lulus Ujian L3' using errcode = '42501'; end if;
  if r.status <> 'simulating' then raise exception 'Agent harus selesai mode simulasi dulu'; end if;
  if r.simulation_started_at > now() - interval '7 days' then
    raise exception 'Simulasi baru bisa selesai pada %', to_char((r.simulation_started_at + interval '7 days') at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI "WIB"');
  end if;
  if r.permission_expires_at <= now() or r.permission_revoked_at is not null then raise exception 'Izin sudah habis atau dicabut'; end if;
  update public.agent_configs set status = 'live', live_started_at = now() where id = p_agent;
  insert into public.agent_events (agent_id, user_id, kind, message)
  values (p_agent, r.user_id, 'live_started', 'Agent live dengan dana sungguhan.');
end $$;

-- kill switch: always allowed for the owner (or staff), whatever the tier or eligibility
create or replace function public.agent_kill(p_agent uuid, p_reason text default 'manual') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.status = 'stopped' then return; end if;
  update public.agent_configs set status = 'stopped', stopped_at = now(), stop_reason = left(coalesce(p_reason, 'manual'), 120)
   where id = p_agent;
  insert into public.agent_events (agent_id, user_id, kind, message, data)
  values (p_agent, r.user_id, 'kill_switch', 'Kill switch dijalankan. Agent berhenti dan menarik likuiditas ke wallet.',
          jsonb_build_object('reason', p_reason, 'previous_status', r.status));
end $$;

create or replace function public.agent_mark_revoked(p_agent uuid, p_tx_ref text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.agent_configs := private.own_agent(p_agent);
begin
  if r.status <> 'stopped' then perform public.agent_kill(p_agent, 'izin dicabut'); end if;
  update public.agent_configs set permission_revoked_at = now() where id = p_agent;
  insert into public.agent_events (agent_id, user_id, kind, message, data)
  values (p_agent, r.user_id, 'permission_revoked', 'Izin sesi dicabut.', jsonb_build_object('tx_ref', p_tx_ref));
end $$;

-- ========== Staff RPCs ==========
create or replace function public.grade_submission(p_submission uuid, p_score int, p_feedback text, p_return boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Khusus mentor' using errcode = '42501'; end if;
  update public.submissions
     set score = case when p_return then null else p_score end, feedback = p_feedback,
         status = case when p_return then 'returned'::public.submission_status else 'graded'::public.submission_status end,
         graded_by = auth.uid(), graded_at = now()
   where id = p_submission;
end $$;

create or replace function public.issue_program_certificate(p_user uuid, p_course uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if not private.is_staff() then raise exception 'Khusus mentor' using errcode = '42501'; end if;
  insert into public.certificates (user_id, course_id, kind) values (p_user, p_course, 'program')
  on conflict (user_id, course_id, level_id, kind) do update set issued_at = public.certificates.issued_at
  returning verify_code into v_code;
  return v_code;
end $$;

create or replace function public.admin_set_membership(p_email text, p_tier public.tier_level, p_role public.app_role default null,
  p_cohort uuid default null, p_period_end timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not private.is_admin() then raise exception 'Khusus admin' using errcode = '42501'; end if;
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'Pengguna % belum mendaftar', p_email; end if;
  update public.memberships
     set tier = p_tier, role = coalesce(p_role, role), cohort_id = coalesce(p_cohort, cohort_id),
         period_end = p_period_end, source = 'admin'
   where user_id = v_user;
end $$;
