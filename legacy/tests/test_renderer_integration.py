"""Opt-in real Chromium tests; network content is supplied by local fixture callbacks."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
import pytest
from seoforge import renderer, safe_fetch

pytestmark = pytest.mark.skipif(os.getenv("SEOFORGE_RENDER_INTEGRATION") != "1", reason="Explicit Docker browser integration run required")


def result(url, text, content_type="text/html", status=200, headers=None):
    body = text.encode()
    return safe_fetch.FetchResult(url,status,body,text,content_type,response_headers=headers or {"content-type":content_type})


def test_real_chromium_executes_scripts_in_network_disabled_container():
    requests = []
    async def fixture(url, **kwargs):
        requests.append(url)
        path = urlsplit(url).path
        if path == "/robots.txt": return result(url,"User-agent: *\nAllow: /", "text/plain")
        if path == "/": return result(url,'<title>Loading</title><div id="app"></div><script src="/app.js"></script>')
        if path == "/app.js": return result(url,'document.title="Rendered"; document.getElementById("app").innerHTML="<h1>Ready</h1>"; fetch("/data").then(r=>r.json()).then(d=>document.body.insertAdjacentHTML("beforeend", "<p>"+d.message+"</p>"));', "application/javascript")
        if path == "/data": return result(url,json.dumps({"message":"Verified dynamic content"}), "application/json")
        return result(url,"",status=404)
    report = asyncio.run(renderer.render_page("https://fixture.example/",wait_ms=1000,fetcher=fixture))
    assert report["browser_launch_verified"] is True
    assert report["isolation"]["network"] == "none" and report["isolation"]["non_root"] is True
    html = Path(report["exports"]["rendered_html"]).read_text()
    assert "Verified dynamic content" in html and "<h1>Ready</h1>" in html
    assert any(change["field"] == "title" for change in report["comparison"]["changes"])
    assert report["fixture_network"] is True
    assert any(url.endswith("/data") for url in requests)
    assert Path(report["exports"]["screenshot"]).read_bytes().startswith(b"\x89PNG")


def test_browser_requests_to_private_addresses_never_reach_fixture_broker():
    requests = []
    async def fixture(url, **kwargs):
        requests.append(url)
        if url.endswith("/robots.txt"): return result(url,"User-agent: *\nAllow: /", "text/plain")
        return result(url,'<h1>Network test</h1><script>fetch("https://127.0.0.1/private").catch(()=>document.body.dataset.privateBlocked="yes");fetch("https://169.254.169.254/latest/meta-data").catch(()=>{});</script>')
    report = asyncio.run(renderer.render_page("https://fixture.example/",wait_ms=1000,fetcher=fixture))
    assert report["isolation"]["network"] == "none"
    assert not any("127.0.0.1" in url or "169.254.169.254" in url for url in requests)
    assert "private-blocked" in Path(report["exports"]["rendered_html"]).read_text()
