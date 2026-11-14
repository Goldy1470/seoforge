"""Network-disabled Chromium container with a bounded, SSRF-safe host request broker."""
from __future__ import annotations
import asyncio
import base64
import hashlib
import json
import os
import shutil
import subprocess
import uuid
import urllib.robotparser
from collections import deque
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from . import crawler, db, safe_fetch
from .config import ROOT, settings

IMAGE = "rankra-renderer:1.64.1"
MAX_PROTOCOL_LINE = 16 * 1024 * 1024


class RenderError(RuntimeError):
    pass


def container_command(name: str) -> list[str]:
    if not name.startswith("rankra-render-") or not name.removeprefix("rankra-render-").isalnum():
        raise ValueError("Invalid renderer container identity")
    profile = ROOT / "render_worker" / "seccomp_profile.json"
    return ["docker", "run", "--rm", "--init", "--name", name, "--network", "none", "--read-only",
            "--user", "pwuser", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--security-opt", "seccomp=" + str(profile), "--memory", "1g", "--cpus", "1",
            "--pids-limit", "256", "--shm-size", "256m", "--tmpfs", "/tmp:rw,nosuid,nodev,size=256m,mode=1777", "-i", IMAGE]


def readiness() -> dict:
    result = {"backend": "docker_chromium", "docker_available": shutil.which("docker") is not None,
              "automatic_rendering_available": False, "automatic_rendering_enabled": False,
              "snapshot_comparison_available": True, "browser_launch_verified": False}
    if not result["docker_available"]:
        return {**result, "status": "docker_missing"}
    try:
        process = subprocess.run(["docker", "image", "inspect", IMAGE, "--format", "{{.Id}}"], capture_output=True, timeout=10, text=True)
        if process.returncode:
            return {**result, "status": "image_or_engine_unavailable", "next": "Build render_worker/Dockerfile and check Docker access."}
        return {**result, "status": "worker_image_available", "image_id": process.stdout.strip(),
                "automatic_rendering_available": True, "next": "Run render-page or render-crawl; raw crawling remains the default."}
    except (OSError, subprocess.TimeoutExpired):
        return {**result, "status": "docker_unavailable"}


async def _docker(*arguments, timeout=15):
    process = await asyncio.create_subprocess_exec("docker", *arguments, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        output, errors = await asyncio.wait_for(process.communicate(), timeout)
    except BaseException:
        process.kill()
        await process.wait()
        raise
    return process.returncode, output, errors


async def _verify_isolation(name):
    code, output, _ = await _docker("inspect", name)
    if code:
        raise RenderError("container_inspection_failed")
    info = json.loads(output)[0]
    host = info["HostConfig"]
    if (host.get("NetworkMode") != "none" or not host.get("ReadonlyRootfs") or host.get("Privileged")
            or host.get("Binds") or host.get("CapAdd") or "ALL" not in host.get("CapDrop", [])
            or info["Config"].get("User") not in ("pwuser", "1000", "1000:1000")
            or not any("no-new-privileges" in value for value in host.get("SecurityOpt", []))):
        raise RenderError("container_isolation_policy_failed")
    return {"network": "none", "read_only_root": True, "non_root": True, "capabilities_dropped": True,
            "no_new_privileges": True, "host_bind_mounts": False, "image_id": info["Image"]}


async def _public_fetch(url, *, max_bytes, user_agent):
    return await safe_fetch.fetch(url, accept=None, max_bytes=max_bytes, timeout=8,
                                 follow_redirects=False, allow_http_errors=True, user_agent=user_agent)


async def _execute(job, fetcher):
    name = "rankra-render-" + uuid.uuid4().hex
    process = await asyncio.create_subprocess_exec(*container_command(name), stdin=asyncio.subprocess.PIPE,
              stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, limit=MAX_PROTOCOL_LINE)
    network, documents, pending = [], [], set()
    remaining = job["max_total_bytes"]
    writer_lock, budget_lock, lanes = asyncio.Lock(), asyncio.Lock(), asyncio.Semaphore(4)
    isolation = None
    async def send(message):
        async with writer_lock:
            process.stdin.write((json.dumps(message) + "\n").encode())
            await process.stdin.drain()
    async def drain_errors():
        tail = b""
        while chunk := await process.stderr.read(4096):
            tail = (tail + chunk)[-8192:]
        return tail.decode(errors="replace")
    errors = asyncio.create_task(drain_errors())
    async def respond(event):
        nonlocal remaining
        entry = {"url": event.get("url"), "method": event.get("method"), "resource_type": event.get("resource_type"),
                 "main_document": bool(event.get("main_document"))}
        network.append(entry)
        try:
            safe_fetch.check_url(event["url"])
            if event.get("method") != "GET":
                raise RenderError("non_get_request_blocked")
            async with lanes:
                async with budget_lock:
                    allowance = min(job["max_resource_bytes"], remaining)
                    if allowance <= 0:
                        raise RenderError("byte_budget_exhausted")
                    remaining -= allowance
                try:
                    response = await fetcher(event["url"], max_bytes=allowance, user_agent=job["user_agent"])
                except BaseException:
                    async with budget_lock:
                        remaining += allowance
                    raise
                async with budget_lock:
                    remaining += allowance - len(response.body_bytes)
                entry.update({"status": response.status, "bytes": len(response.body_bytes), "response_headers": response.response_headers})
                if event.get("main_document") and 200 <= response.status < 300 and "html" in response.content_type:
                    documents.append({"url": event["url"], "text": response.text, "headers": response.response_headers,
                                      "network_sha256": hashlib.sha256(response.body_bytes).hexdigest()})
                await send({"type": "response", "id": event["id"], "status": response.status,
                            "headers": {**response.response_headers, "content-type": response.content_type or "application/octet-stream"},
                            "body": base64.b64encode(response.body_bytes).decode()})
        except Exception as error:
            entry["blocked"] = getattr(error, "code", None) or str(error) if isinstance(error, (safe_fetch.FetchError, RenderError)) else "fetch_failed"
            try:
                await send({"type": "response", "id": event["id"], "blocked": True})
            except (BrokenPipeError, ConnectionResetError):
                pass
    try:
        async with asyncio.timeout(job["total_timeout_ms"] / 1000 + 15):
            events = requests = 0
            while True:
                line = await process.stdout.readline()
                if not line:
                    await process.wait()
                    raise RenderError("worker_exited: " + (await errors)[-1200:])
                events += 1
                if events > job["max_requests"] + 64:
                    raise RenderError("protocol_event_budget_exhausted")
                event = json.loads(line)
                if event["type"] == "boot":
                    isolation = await _verify_isolation(name)
                    await send({"type": "start", "job": job})
                elif event["type"] == "request":
                    if not isolation:
                        raise RenderError("request_before_isolation_verification")
                    requests += 1
                    if requests > job["max_requests"]:
                        network.append({"url":event.get("url"), "blocked":"request_budget_exhausted"})
                        await send({"type":"response", "id":event["id"], "blocked":True})
                        continue
                    task = asyncio.create_task(respond(event))
                    pending.add(task)
                    task.add_done_callback(pending.discard)
                elif event["type"] == "blocked_channel":
                    network.append({"url":event.get("url"), "blocked":"websocket_blocked"})
                elif event["type"] == "error":
                    raise RenderError(str(event.get("code")) + ": " + str(event.get("message", ""))[-6000:])
                elif event["type"] == "result":
                    if not isolation or not documents:
                        raise RenderError("successful_main_document_not_observed")
                    return event, documents[-1], network, isolation
    finally:
        for task in list(pending):
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)
        if process.returncode is None:
            process.kill()
            await process.wait()
        if not errors.done():
            errors.cancel()
        await asyncio.gather(errors, return_exceptions=True)
        await _docker("rm", "-f", name, timeout=10)


async def render_page(url: str, *, wait_ms: int = 1500, screenshot: bool = True, fetcher=None) -> dict:
    safe_fetch.check_url(url)
    if not isinstance(wait_ms, int) or isinstance(wait_ms, bool) or not 0 <= wait_ms <= 10000:
        raise ValueError("Render wait must be between 0 and 10000 ms")
    fixture = fetcher is not None
    fetcher = fetcher or _public_fetch
    started = db.now()
    if settings.respect_robots:
        robots = await fetcher(urljoin(url, "/robots.txt"), max_bytes=512 * 1024, user_agent=settings.user_agent)
        if robots.status == 200:
            policy = urllib.robotparser.RobotFileParser()
            policy.parse(robots.text.splitlines())
            if not policy.can_fetch(settings.user_agent, url):
                return {"status":"robots_blocked", "url":url}
        elif robots.status not in (404, 410):
            raise RenderError("robots_policy_unavailable")
    job = {"url": url, "wait_ms": wait_ms, "user_agent": settings.user_agent, "screenshot": screenshot,
           "navigation_timeout_ms": 45000, "total_timeout_ms": 75000, "max_dom_bytes": 5 * 1024 * 1024,
           "max_requests": 60, "max_total_bytes": 32 * 1024 * 1024, "max_resource_bytes": 2 * 1024 * 1024,
           "viewport": {"width":1280, "height":720}}
    event, document, network, isolation = await _execute(job, fetcher)
    output = Path(settings.exports_dir) / ("render_" + uuid.uuid4().hex[:12])
    output.mkdir(parents=True, exist_ok=True)
    raw_path, dom_path = output / "raw.html", output / "rendered.html"
    raw_path.write_text(document["text"], encoding="utf-8")
    dom = base64.b64decode(event["html"], validate=True).decode("utf-8")
    dom_path.write_text(dom, encoding="utf-8")
    from . import render_compare
    comparison = render_compare.compare(event["url"], str(raw_path), str(dom_path), browser="Chromium " + event["browser_version"], captured_at=db.now())
    failures = [entry for entry in network if entry.get("blocked") or entry.get("status", 0) >= 400]
    report = {"status": "partial" if failures else "rendered", "url":url, "final_url":event["url"],
              "final_status":event["status"], "requested_at":started, "completed_at":db.now(),
              "browser_launch_verified":True, "browser_version":event["browser_version"],
              "isolation":isolation, "fixture_network":fixture, "policy":job, "network":network,
              "coverage":{"requests":len(network), "failed_or_blocked":len(failures), "bytes":sum(item.get("bytes",0) for item in network)},
              "raw_document_url":document["url"], "raw_network_sha256":document["network_sha256"], "response_headers":document["headers"],
              "comparison":comparison, "exports":{"raw_html":str(raw_path), "rendered_html":str(dom_path)},
              "limitations":["Public, unauthenticated GET requests only; blocked POSTs and WebSockets can leave applications partially rendered.",
                             "Fixed viewport and post-DOMContentLoaded wait; this is not a visual-performance or search-engine rendering test.",
                             "Page robots policy is checked; third-party resource robots policies are not independently crawled."]}
    if event.get("screenshot"):
        image_path = output / "viewport.png"
        image_path.write_bytes(base64.b64decode(event["screenshot"], validate=True))
        report["exports"]["screenshot"] = str(image_path)
    report["report_id"] = db.save_report("rendered_page", report)
    report_path = output / "report.json"
    report["exports"]["report"] = str(report_path)
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


async def render_crawl(url: str, *, max_pages: int = 3, wait_ms: int = 1500) -> dict:
    if not isinstance(max_pages,int) or isinstance(max_pages,bool) or not 1 <= max_pages <= 20:
        raise ValueError("Rendered crawl page limit must be between 1 and 20")
    start = crawler._norm(url)
    safe_fetch.check_url(start)
    job_id = db.start_job("crawl", {"start":start,"render_mode":"javascript","max_pages":max_pages,"wait_ms":wait_ms})
    queue, seen, pages, edges, reports = deque([(start, 0)]), set(), {}, [], []
    try:
        while queue and len(seen) < max_pages:
            current, depth = queue.popleft()
            if current in seen: continue
            seen.add(current)
            try:
                report = await render_page(current, wait_ms=wait_ms)
                reports.append(report)
                if report["status"] == "robots_blocked":
                    pages[current] = {"status":-1,"depth":depth}
                    continue
                text = Path(report["exports"]["rendered_html"]).read_text(encoding="utf-8")
                record = crawler._parse_page(current, text, report["final_url"])
                navigation = [entry for entry in report["network"] if entry.get("main_document")]
                trace = [{"url":entry["url"],"status":entry["status"],"location":navigation[index+1]["url"]} for index,entry in enumerate(navigation[:-1]) if 300 <= entry.get("status",0) < 400]
                record.update({"status":report["final_status"], "depth":depth, "final_url":report["final_url"],
                               "initial_status":navigation[0].get("status") if navigation else None,
                               "redirect_chain":trace, "links_out":len(record["links"]), "response_headers":report["response_headers"]})
                pages[current] = record
                for link in record["links"]:
                    edges.append((current,link["href"],link["anchor"]))
                    if urlsplit(link["href"]).netloc == urlsplit(start).netloc and link["href"] not in seen:
                        queue.append((link["href"], depth+1))
            except Exception as error:
                pages[current] = {"status":0,"depth":depth,"fetch_error":type(error).__name__}
        partial = any(page.get("status",0) == 0 for page in pages.values()) or any(report["status"] == "partial" for report in reports)
        summary = crawler._summarize(pages,edges)
        summary["avg_response_ms"] = None  # browser time is not an HTTP response-time measurement
        summary["coverage"] = {"render_mode":"javascript", "max_pages":max_pages,"page_limit_reached":bool(queue),
                               "status":"partial" if partial else "measured", "network_isolation":"none", "redirect_chains_captured":True}
        crawler._persist(job_id,pages,edges,summary)
        db.finish_job(job_id,summary)
        result = {"status":"partial" if partial else "done","job_id":job_id,"pages":len(pages),"summary":summary,
                  "render_reports":[report.get("exports",{}).get("report") for report in reports]}
        db.save_report("rendered_crawl",result)
        return result
    except BaseException:
        db.finish_job(job_id,{},status="failed")
        raise
