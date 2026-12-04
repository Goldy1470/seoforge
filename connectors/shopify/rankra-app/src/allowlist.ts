const OPS = [
  "health",
  "detect",
  "list_content",
  "get_content",
  "get_seo",
  "set_seo",
  "set_alt",
  "set_schema",
  "set_robots",
  "set_llms",
  "create_draft",
  "publish_approved",
  "set_redirect",
  "revert",
  "disconnect",
] as const;

export type ShopifyOperation = (typeof OPS)[number];

export function isAllowed(operation: string): operation is ShopifyOperation {
  return (OPS as readonly string[]).includes(operation);
}

export function allOperations(): readonly string[] {
  return OPS;
}
