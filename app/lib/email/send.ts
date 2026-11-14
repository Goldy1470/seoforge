import type { EmailMessage, Mailer } from "./types";

export function createFakeMailer(): Mailer & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return {
    sent,
    async send(msg) {
      sent.push(msg);
      return { id: `fake_${sent.length}` };
    },
  };
}

/** Production: wire Resend/Postmark in Phase 7+ — never called in Vitest. */
export function createEnvMailer(): Mailer | null {
  if (!process.env.EMAIL_API_KEY) return null;
  return createFakeMailer();
}
