import { verifyPayload } from "./signing";
import { handleInvoke, type HandlerDeps } from "./handlers";

export type InvokeRequest = {
  secret: string;
  path: string;
  method: string;
  headers: Record<string, string | undefined>;
  body: string;
  deps: HandlerDeps;
};

export function processInvoke(req: InvokeRequest) {
  const ts = Number(req.headers["x-rankra-timestamp"]);
  const nonce = req.headers["x-rankra-nonce"] ?? "";
  const sig = req.headers["x-rankra-signature"] ?? "";
  if (!verifyPayload(req.secret, ts, nonce, req.method, req.path, req.body, sig)) {
    return { status: 401, json: { error: "invalid_signature" } };
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(req.body) as Record<string, unknown>;
  } catch {
    return { status: 400, json: { error: "invalid_json" } };
  }
  const operation = String(payload.operation ?? "");
  const json = handleInvoke(operation, payload, req.deps);
  return { status: 200, json };
}
