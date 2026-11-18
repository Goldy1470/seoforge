import { createEmailActionToken, type EmailActionClaims } from "./action-token";
export function createEmailActionUrl(claims: EmailActionClaims, secret: string, appUrl: string): string {
  const url = new URL("/email-action", appUrl);
  url.searchParams.set("token", createEmailActionToken(claims, secret));
  return url.toString();
}
