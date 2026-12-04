import { Suspense } from "react";
import { SignUpHandoff } from "@/components/sign-up-handoff";

export default function SignUpPage() {
  return (
    <div className="flex flex-1 items-center justify-center py-16">
      <Suspense fallback={null}><SignUpHandoff /></Suspense>
    </div>
  );
}