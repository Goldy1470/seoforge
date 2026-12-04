import { Suspense } from "react";
import { OnboardingWizard } from "@/components/onboarding-wizard";

export default function OnboardingPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-2 text-2xl font-semibold">Onboard a site</h1>
      <p className="mb-6 text-sm text-zinc-600">Add a site, connect its platform and Google data, set guardrails, and review the first dry-run report.</p>
      <Suspense fallback={<div className="rounded-xl border bg-white p-6 text-sm text-zinc-600">Loading onboarding…</div>}>
        <OnboardingWizard />
      </Suspense>
    </div>
  );
}