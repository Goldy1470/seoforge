/** Webflow OAuth (production): authorization code → site access token. */
export const WEBFLOW_OAUTH_SCOPES = [
  "pages:read",
  "pages:write",
  "cms:read",
  "cms:write",
  "sites:read",
  "sites:write",
  "authorized_user:read",
] as const;
