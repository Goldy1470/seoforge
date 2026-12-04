import type { EmailMessage, Mailer } from "./types";
import { Resend } from "resend";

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

export function createResendMailer(options: { apiKey: string; from: string; client?: Resend }): Mailer {
  const client = options.client ?? new Resend(options.apiKey);
  return {
    async send(msg) {
      const { data, error } = await client.emails.send({
        from: options.from,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      if (error) throw new Error(`Resend email failed: ${error.message}`);
      if (!data?.id) throw new Error("Resend returned no email id");
      return { id: data.id };
    },
  };
}

export function createEnvMailer(): Mailer | null {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return null;
  return createResendMailer({ apiKey, from });
}
