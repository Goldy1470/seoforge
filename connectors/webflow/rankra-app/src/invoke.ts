import { verifyPayload } from "./signing";
import { handleInvoke, type HandlerDeps } from "./handlers";

export function processInvoke(req: {
  secret: string;
  path: string;
  method: string;
  headers: Record<string, string | undefined>;
  body: string;
  deps: HandlerDeps;
}) {
  const ts = Number(req.headers["x-rankra-timestamp"]);
  const nonce = req.headers["x-rankra-nonce"] ?? "";
  const sig = req.headers["x-rankra-signature"] ?? "";
  if (!verifyPayload(req.secret, ts, nonce, req.method, req.path, req.body, sig)) {
    return { status: 401, json: { error: "invalid_signature" } };
  }
  const payload = JSON.parse(req.body) as Record<string, unknown>;
  const operation = String(payload.operation ?? "");
  return { status: 200, json: handleInvoke(operation, payload, req.deps) };
}
