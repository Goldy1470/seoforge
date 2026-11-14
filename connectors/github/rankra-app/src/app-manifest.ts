/** GitHub App permissions (production install). */
export const GITHUB_APP_PERMISSIONS = {
  contents: "write",
  pull_requests: "write",
  metadata: "read",
} as const;

export const GITHUB_EVENTS = ["pull_request", "installation", "installation_repositories"] as const;
