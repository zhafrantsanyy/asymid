-- ========== Row level security ==========
alter table public.cohorts enable row level security;
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.memberships enable row level security;
alter table public.courses enable row level security;
alter table public.levels enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_content enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table private.quiz_keys enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.events enable row level security;
alter table public.certificates enable row level security;
alter table public.channels enable row level security;
alter table public.posts enable row level security;
alter table public.post_reports enable row level security;
alter table public.agent_pools enable row level security;
alter table public.agent_configs enable row level security;
alter table public.agent_events enable row level security;
alter table public.agent_snapshots enable row level security;
alter table public.notifications enable row level security;

-- catalog (syllabus is public so the landing page can show it)
create policy "catalog readable" on public.courses for select to anon, authenticated using (true);
create policy "catalog readable" on public.levels for select to anon, authenticated using (true);
create policy "catalog readable" on public.lessons for select to anon, authenticated using (true);
create policy "cohorts readable" on public.cohorts for select to authenticated using (true);
create policy "quizzes readable" on public.quizzes for select to authenticated using (true);
create policy "pools readable" on public.agent_pools for select to authenticated using (true);

-- members
create policy "profiles readable by members" on public.profiles for select to authenticated using (true);
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own settings" on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "own settings update" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own membership or staff" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

-- gated content
create policy "content by access" on public.lesson_content for select to authenticated
  using (private.can_access_lesson(lesson_id));
create policy "questions by access" on public.quiz_questions for select to authenticated
  using (private.can_access_lesson((select q.lesson_id from public.quizzes q where q.id = quiz_id)));

-- learning records
create policy "own attempts or staff" on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "own progress or staff" on public.lesson_progress for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "complete accessible non-quiz lesson" on public.lesson_progress for insert to authenticated
  with check (user_id = (select auth.uid())
              and private.can_access_lesson(lesson_id)
              and (select l.kind from public.lessons l where l.id = lesson_id) <> 'quiz');
create policy "uncomplete own non-quiz lesson" on public.lesson_progress for delete to authenticated
  using (user_id = (select auth.uid()) and (select l.kind from public.lessons l where l.id = lesson_id) <> 'quiz');

create policy "assignments for academy cohort" on public.assignments for select to authenticated
  using ((select private.is_staff())
         or ((select private.my_rank()) >= 2 and (cohort_id is null or cohort_id = (select private.my_cohort()))));
create policy "own submissions or staff" on public.submissions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "submit own" on public.submissions for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'submitted' and score is null
              and exists (select 1 from public.assignments a where a.id = assignment_id));
create policy "edit own until graded" on public.submissions for update to authenticated
  using (user_id = (select auth.uid()) and status <> 'graded')
  with check (user_id = (select auth.uid()));

create policy "events by tier" on public.events for select to authenticated
  using ((select private.is_staff())
         or ((select private.my_rank()) >= private.tier_rank(min_tier)
             and (cohort_id is null or cohort_id = (select private.my_cohort()))));

create policy "own certificates or staff" on public.certificates for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

-- community
create policy "channels by access" on public.channels for select to authenticated using (private.can_access_channel(id));
create policy "posts by channel access" on public.posts for select to authenticated using (private.can_access_channel(channel_id));
create policy "post in accessible channel" on public.posts for insert to authenticated
  with check (author_id = (select auth.uid())
              and private.can_access_channel(channel_id)
              and ((select private.is_staff()) or not (select c.is_announcement from public.channels c where c.id = channel_id)));
create policy "edit own post" on public.posts for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "delete own post or staff" on public.posts for delete to authenticated
  using (author_id = (select auth.uid()) or (select private.is_staff()));
create policy "report posts" on public.post_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and private.can_access_channel((select p.channel_id from public.posts p where p.id = post_id)));
create policy "staff read reports" on public.post_reports for select to authenticated using ((select private.is_staff()));

-- agent
create policy "own agents or staff" on public.agent_configs for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "create agent when eligible" on public.agent_configs for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'draft' and (select private.is_agent_eligible()));
create policy "edit own draft agent" on public.agent_configs for update to authenticated
  using (user_id = (select auth.uid()) and status = 'draft')
  with check (user_id = (select auth.uid()) and status = 'draft');
create policy "delete own idle agent" on public.agent_configs for delete to authenticated
  using (user_id = (select auth.uid()) and status in ('draft','stopped'));
create policy "own agent events or staff" on public.agent_events for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy "own agent snapshots or staff" on public.agent_snapshots for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy "own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ========== Grants: least privilege on top of RLS ==========
revoke all on all tables in schema public from anon, authenticated;
grant select on public.courses, public.levels, public.lessons to anon;
grant select on all tables in schema public to authenticated;

grant update (full_name, avatar_url) on public.profiles to authenticated;
grant update (timezone, notify_live, notify_feedback, notify_agent_report, notify_agent_alert) on public.user_settings to authenticated;
grant insert (lesson_id) on public.lesson_progress to authenticated;
grant delete on public.lesson_progress to authenticated;
grant insert (assignment_id, content, link_url) on public.submissions to authenticated;
grant update (content, link_url) on public.submissions to authenticated;
grant insert (channel_id, parent_id, body) on public.posts to authenticated;
grant update (body) on public.posts to authenticated;
grant delete on public.posts to authenticated;
grant insert (post_id, reason) on public.post_reports to authenticated;
grant insert (label, wallet_address, pool_id, preset, capital_cap_usd, range_width_pct, rebalance_trigger,
              max_rebalances_per_week, auto_stop_loss_pct, slippage_bps) on public.agent_configs to authenticated;
grant update (label, wallet_address, pool_id, preset, capital_cap_usd, range_width_pct, rebalance_trigger,
              max_rebalances_per_week, auto_stop_loss_pct, slippage_bps) on public.agent_configs to authenticated;
grant delete on public.agent_configs to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- private schema: usable inside policies, never exposed by the API
revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- public RPCs: signed-in members only (certificate check is public)
revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_dashboard(), public.submit_quiz(uuid, int[]),
  public.agent_accept_disclosures(uuid, text), public.agent_record_permission(uuid, text, int),
  public.agent_start_simulation(uuid), public.agent_go_live(uuid), public.agent_kill(uuid, text),
  public.agent_mark_revoked(uuid, text), public.grade_submission(uuid, int, text, boolean),
  public.issue_program_certificate(uuid, uuid),
  public.admin_set_membership(text, public.tier_level, public.app_role, uuid, timestamptz) to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated;
