import { validateProductionEnvironment } from "@/lib/observability/env-check";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") validateProductionEnvironment();
}
