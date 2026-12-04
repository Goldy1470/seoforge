# Rankra Trigger.dev jobs

`trigger.config.ts` + tasks under `trigger/`. The weekly scheduler runs Monday at 06:00 UTC; the daily monitor and outcome checks run at 07:00 and 08:00 UTC. Apply the Supabase migrations before enabling schedules.

Deploy with `npm run deploy` from this folder after `TRIGGER_PROJECT_REF` and the Trigger.dev environment secrets are set. The app also needs `TRIGGER_SECRET_KEY` for owner initiated runs and approval waitpoint completion. Run `..\app\node_modules\.bin\tsc --noEmit -p tsconfig.json` to type-check tasks locally.

The daily data-retention task deletes page snapshots after 30 days and experiment events after 180 days. Site change logs are not deleted. It also removes expired public-fetch leases, 10-minute cache entries, and rate-limit windows.
