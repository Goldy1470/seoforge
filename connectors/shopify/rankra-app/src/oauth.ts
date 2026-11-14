/** OAuth install (production): Shopify managed install + offline token in encrypted session store. */
export const SHOPIFY_OAUTH_SCOPES = [
  "read_products",
  "write_products",
  "read_content",
  "write_content",
  "read_online_store_navigation",
  "write_online_store_navigation",
] as const;

export function oauthAuthorizeUrl(shop: string, clientId: string, redirectUri: string, state: string): string {
  const scopes = SHOPIFY_OAUTH_SCOPES.join(",");
  const host = shop.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const params = new URLSearchParams({
    client_id: clientId,
    scope: scopes,
    redirect_uri: redirectUri,
    state,
  });
  return `https://${host}/admin/oauth/authorize?${params.toString()}`;
}
