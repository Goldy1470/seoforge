import { OnboardingWizard } from "@/components/onboarding-wizard";

export default function OnboardingPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-2 text-2xl font-semibold">Onboard a site</h1>
      <p className="mb-6 text-sm text-zinc-600">URL → platform → connect → Google → guardrails → baseline audit.</p>
      <OnboardingWizard />
    </div>
  );
}
