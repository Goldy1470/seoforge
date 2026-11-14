"""Composio: managed per-user auth + proxy execute for site connectors.

Instead of storing provider tokens (GitHub PATs, WP app passwords) in
this process, a connected account is attached to a tenant per toolkit:

  1. POST /tool_router/session          -> session for our user id
  2. POST /tool_router/session/{id}/link -> Connect Link + account id
     (callback_url carries OUR ref; the browser supplies nothing else)
  3. GET  /connected_accounts/{id}      -> poll until ACTIVE
  4. POST /tools/execute/proxy          -> the provider call itself;
     Composio injects credentials server side, so this code never sees
     a token and never sends an Authorization header.

REST v3.1 (current), plain httpx, no SDK. Verified connected-account
ids live in the composio_accounts table and are NEVER accepted from a
browser or model. When COMPOSIO_API_KEY is unset, connectors fall back
to the direct env-credential transports; the ZIP bundle still always
works.
"""
from __future__ import annotations

import json
import time
import uuid
from urllib.parse import parse_qsl, urlsplit

from . import db
from .config import settings

BASE = "https://backend.composio.dev/api/v3.1"

# connector name -> toolkit slug (deterministic, no model in the loop)
TOOLKIT_CONNECTORS = {"github": "github", "wordpress": "wordpress"}
TOOLKIT_LABELS = {"github": "GitHub", "wordpress": "WordPress"}

STATUS_ACTIVE = "ACTIVE"
STATUS_TERMINAL = ("FAILED", "EXPIRED", "REVOKED")

_COLS = (
    "id, tenant_id, toolkit, composio_user_id, session_id, connected_account_id,"
    " link_ref, status, created_at, verified_at"
)


def api_key() -> str:
    return settings.composio_api_key


def enabled() -> bool:
    return bool(api_key())


def user_id_for_tenant(tenant_id: str) -> str:
    """Our stable directory id - never a browser claim, never an email."""
    return f"rankra:{tenant_id or 'owner'}"


# ---------------------------------------------------------------- REST client


def _call(method: str, path: str, body: dict | None = None) -> dict:
    """One Composio REST call (JSON, x-api-key). Parsed dict or {'error': ...}."""
    import httpx

    headers = {"x-api-key": api_key(), "Content-Type": "application/json"}
    try:
        if method == "GET":
            r = httpx.get(f"{BASE}{path}", headers=headers, timeout=30)
        elif method == "POST":
            r = httpx.post(f"{BASE}{path}", headers=headers, json=body or {}, timeout=30)
        else:
            return {"error": f"unsupported method {method}"}
    except Exception as exc:
        return {"error": f"http_error: {exc}"}
    try:
        parsed = r.json()
    except ValueError:
        parsed = {"raw": r.text[:400]}
    if r.status_code >= 300:
        err = parsed.get("error") if isinstance(parsed, dict) else None
        message = err.get("message") if isinstance(err, dict) else ""
        return {
            "error": f"composio_{r.status_code}: {message or str(parsed)[:200]}",
            "status": r.status_code,
        }
    return parsed


def create_session(user_id: str, toolkits: list[str]) -> dict:
    return _call(
        "POST",
        "/tool_router/session",
        {"user_id": user_id, "toolkits": {"enable": list(toolkits)}},
    )


def connect_link(session_id: str, toolkit: str, callback_url: str = "") -> dict:
    body: dict = {"toolkit": toolkit}
    if callback_url:
        body["callback_url"] = callback_url
    return _call("POST", f"/tool_router/session/{session_id}/link", body)


def account(account_id: str) -> dict:
    """One connected-account status read; 'INACTIVE' may still turn ACTIVE."""
    return _call("GET", f"/connected_accounts/{account_id}")


# ---------------------------------------------------------------- proxy seam


def _split_endpoint(endpoint: str) -> tuple[str, list[tuple[str, str]]]:
    """The proxy takes a path relative to the connected provider's base
    URL plus a parameters array - move a trailing '?a=b' into it."""
    endpoint = str(endpoint or "")
    if endpoint.startswith("http://") or endpoint.startswith("https://"):
        return endpoint, []  # absolute URLs are Composio's domain check to enforce
    parts = urlsplit(endpoint)
    query = parse_qsl(parts.query, keep_blank_values=True)
    return (parts.path or "/"), query


def proxy_request(
    toolkit: str,
    account_row: dict,
    endpoint: str,
    method: str = "GET",
    body: dict | None = None,
    params: dict | None = None,
) -> dict:
    """One proxied provider call for a connector's ``_request`` seam.

    Normalized for the connectors: {'status_code','json','text'} or
    {'error': ...}. Never sets an Authorization header; Composio signs
    with the stored connected account."""
    if account_row.get("toolkit") and account_row["toolkit"] != toolkit:
        return {"error": "composio_toolkit_mismatch"}
    endpoint, query = _split_endpoint(endpoint)
    parameters = [{"name": k, "value": str(v), "type": "query"} for k, v in (params or {}).items()]
    parameters.extend({"name": k, "value": v, "type": "query"} for k, v in query)
    payload = {
        "user_id": str(account_row.get("composio_user_id") or ""),
        "connected_account_id": str(account_row.get("connected_account_id") or ""),
        "endpoint": endpoint,
        "method": method.upper(),
    }
    if body is not None:
        payload["body"] = body
    if parameters:
        payload["parameters"] = parameters
    result = _call("POST", "/tools/execute/proxy", payload)
    if result.get("error"):
        return {"error": f"composio_proxy: {result['error']}"}
    try:
        status = int(result.get("status") or 0)
    except (TypeError, ValueError):
        return {"error": "composio_proxy: status_missing"}
    data = result.get("data")
    if isinstance(data, (dict, list)):  # provider JSON arrays must survive too (WP search results)
        parsed, text = data, json.dumps(data)[:400]
    elif isinstance(data, str):
        parsed, text = {}, data[:400]
    else:
        parsed, text = {}, "" if data is None else json.dumps(data)[:400]
    return {"status_code": status, "json": parsed, "text": text}


# ---------------------------------------------------------------- connections


def start_connection(tenant_id: str, toolkit: str, callback_base: str = "") -> dict:
    """Kick off the managed-auth handshake for one tenant and toolkit:
    create the session + Connect Link (our ref rides in callback_url)
    and stamp the pending row we verify server side on the way back."""
    if not enabled():
        return {"error": "composio_not_configured"}
    if not callback_base:
        return {"error": "callback_base_missing"}
    user_id = user_id_for_tenant(tenant_id)
    session = create_session(user_id, [toolkit])
    if session.get("error"):
        return dict(session)
    session_id = session.get("session_id")
    if not session_id:
        return {"error": "composio_session_id_missing"}
    ref = uuid.uuid4().hex[:16]
    link = connect_link(
        session_id,
        toolkit,
        f"{callback_base.rstrip('/')}/console/connections/{toolkit}/callback?ref={ref}",
    )
    if link.get("error"):
        return dict(link)
    redirect_url = link.get("redirect_url")
    account_id = link.get("connected_account_id")
    if not redirect_url or not account_id:
        return {"error": "composio_link_incomplete"}
    with db._conn() as conn:
        conn.execute(
            "INSERT INTO composio_accounts(tenant_id, toolkit, composio_user_id, session_id,"
            " connected_account_id, link_ref, status, created_at)"
            " VALUES (?,?,?,?,?,?,'pending',?)",
            (str(tenant_id), toolkit, user_id, str(session_id), str(account_id), ref, db.now()),
        )
    return {"redirect_url": redirect_url, "connected_account_id": account_id, "ref": ref}


def verify(ref: str, wait_seconds: int = 0) -> dict:
    """Server-side handshake verification: the request only carries the
    ref we generated; the account id and its status come from our row
    and Composio's API. Callback query parameters are not proof of
    ownership and are ignored.

    wait_seconds > 0 keeps polling while INACTIVE (CLI-friendly); web
    routes use 0: one check, then the Re-check button re-runs verify."""
    row = pending_row(ref)
    if row is None:
        return {"status": "unknown_ref"}
    if row.get("status") in STATUS_TERMINAL:
        # a locally-terminal row cannot revive by polling: reconnect instead
        return {"status": row["status"], "row": dict(row)}
    # Even a locally-ACTIVE row is re-verified here: "Re-check" means
    # "is this connection still valid?" - revocations and expiries are
    # only observed through the API (or the lifecycle webhook).
    deadline = time.monotonic() + max(int(wait_seconds), 0)
    current = ""
    while True:
        result = account(str(row.get("connected_account_id") or ""))
        if result.get("error"):
            return {"error": result["error"], "row": dict(row)}
        current = str(result.get("status") or "")
        if current in (STATUS_ACTIVE,) + STATUS_TERMINAL:
            break
        if time.monotonic() >= deadline:
            break
        time.sleep(1)
    if current:
        with db._conn() as conn:
            if current == STATUS_ACTIVE:
                conn.execute(
                    "UPDATE composio_accounts SET status = ?, verified_at = ? WHERE id = ?",
                    (current, db.now(), row["id"]),
                )
            else:
                conn.execute(
                    "UPDATE composio_accounts SET status = ? WHERE id = ?",
                    (current, row["id"]),
                )
        row = pending_row(ref)
    return {"status": current or "pending", "row": dict(row) if row else None}


# ---------------------------------------------------------------- rows


def pending_row(ref: str) -> dict | None:
    with db._conn() as conn:
        row = conn.execute(
            f"SELECT {_COLS} FROM composio_accounts WHERE link_ref = ? ORDER BY id DESC",
            (str(ref or ""),),
        ).fetchone()
    return dict(row) if row else None


def active_account(toolkit: str, tenant_id: str = "") -> dict | None:
    """Newest verified ACTIVE connected account for a toolkit (any tenant
    unless one is given); only ACTIVE rows route through the proxy."""
    sql = (
        "SELECT id, tenant_id, toolkit, composio_user_id, connected_account_id,"
        " status, verified_at FROM composio_accounts WHERE toolkit = ? AND status = 'ACTIVE'"
    )
    args: list = [str(toolkit or "")]
    if tenant_id:
        sql += " AND tenant_id = ?"
        args.append(str(tenant_id))
    with db._conn() as conn:
        row = conn.execute(sql + " ORDER BY id DESC LIMIT 1", args).fetchone()
    return dict(row) if row else None


def list_accounts(toolkit: str = "") -> list[dict]:
    sql = (
        "SELECT id, tenant_id, toolkit, connected_account_id, status, created_at, verified_at"
        " FROM composio_accounts"
    )
    args: list = []
    if toolkit:
        sql += " WHERE toolkit = ?"
        args.append(str(toolkit))
    with db._conn() as conn:
        rows = conn.execute(sql + " ORDER BY id DESC LIMIT 50", args).fetchall()
    return [dict(r) for r in rows]
