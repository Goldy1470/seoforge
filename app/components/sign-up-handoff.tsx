"use client";

import { SignUp } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";

export function SignUpHandoff() {
  const query = useSearchParams();
  const fromAudit = query.get("from") === "audit";
  const handoff = new URLSearchParams();
  if (fromAudit) {
    for (const key of ["from", "v", "url", "visitor"]) {
      const value = query.get(key);
      if (value && value.length <= (key === "url" ? 2048 : 80)) handoff.set(key, value);
    }
  }
  const forceRedirectUrl = fromAudit ? `/onboarding?${handoff.toString()}` : "/onboarding";
  return <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" forceRedirectUrl={forceRedirectUrl} />;
}