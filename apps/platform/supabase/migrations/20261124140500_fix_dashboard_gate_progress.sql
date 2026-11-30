-- gate progress counts lessons up to and including the level that holds the Agent gate exam (L3)
do $$
begin
  execute replace(pg_get_functiondef('public.get_dashboard()'::regprocedure),
                  'v.position <= 4',
                  'v.position <= (select gv.position from public.lessons gl join public.levels gv on gv.id = gl.level_id where gl.is_agent_gate limit 1)');
end $$;
