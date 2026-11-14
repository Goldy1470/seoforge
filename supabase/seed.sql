insert into public.plans (id, name, limits) values
  ('starter', 'Starter', '{"sites":1,"pages_fetched":200,"changes_per_week":10,"new_drafts_per_month":4,"ai_citation_checks_per_month":20,"bot_events_per_month":5000,"seats":2}'::jsonb),
  ('growth', 'Growth', '{"sites":3,"pages_fetched":600,"changes_per_week":40,"new_drafts_per_month":15,"ai_citation_checks_per_month":80,"bot_events_per_month":25000,"seats":5}'::jsonb),
  ('pro', 'Pro', '{"sites":10,"pages_fetched":2000,"changes_per_week":120,"new_drafts_per_month":40,"ai_citation_checks_per_month":200,"bot_events_per_month":100000,"seats":15}'::jsonb),
  ('agency', 'Agency', '{"sites":50,"pages_fetched":8000,"changes_per_week":500,"new_drafts_per_month":120,"ai_citation_checks_per_month":600,"bot_events_per_month":500000,"seats":50,"white_label":true}'::jsonb)
on conflict (id) do update set limits = excluded.limits, name = excluded.name;
