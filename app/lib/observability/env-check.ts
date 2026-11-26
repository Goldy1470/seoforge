const REQUIRED_PRODUCTION_ENV = [
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY", "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SITE_URL",
  "EMAIL_ACTION_TOKEN_SECRET", "TRIGGER_SECRET_KEY", "TRIGGER_PROJECT_REF", "PUBLIC_RATE_LIMIT_SALT",
] as const;

export function missingProductionEnvironment(env: NodeJS.ProcessEnv): string[] {
  return REQUIRED_PRODUCTION_ENV.filter((key) => !env[key]?.trim());
}

export function validateProductionEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== "production") return;
  const missing = missingProductionEnvironment(env);
  if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
}
