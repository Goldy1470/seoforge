insert into public.plans (id, name, limits) values
  ('starter', 'Starter', '{"sites":1,"changes_per_week":10}'::jsonb),
  ('growth', 'Growth', '{"sites":3,"changes_per_week":40}'::jsonb),
  ('pro', 'Pro', '{"sites":10,"changes_per_week":120}'::jsonb),
  ('agency', 'Agency', '{"sites":50,"changes_per_week":500,"white_label":true}'::jsonb)
on conflict (id) do nothing;
