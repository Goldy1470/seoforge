export type EmailKind = "weekly_report" | "approval_request" | "alert";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export interface Mailer {
  send(msg: EmailMessage): Promise<{ id: string }>;
}
