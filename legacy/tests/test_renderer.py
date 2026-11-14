import asyncio
import httpx
import pytest
from seoforge import renderer, safe_fetch


def test_worker_command_has_no_host_network_or_bind_mounts():
    command = renderer.container_command("rankra-render-unit")
    assert command[command.index("--network")+1] == "none"
    assert "--read-only" in command and "--privileged" not in command
    assert command[command.index("--cap-drop")+1] == "ALL"
    assert not any(value in command for value in ("-v","--volume","--mount"))
    assert "no-new-privileges" in command


def test_worker_names_cannot_select_existing_containers():
    with pytest.raises(ValueError): renderer.container_command("postgres")
    with pytest.raises(ValueError): renderer.container_command("rankra-render-../../x")


def test_broker_fetch_mode_preserves_original_http_response_and_user_agent():
    seen = []
    def handler(request):
        seen.append(request)
        return httpx.Response(301, headers={"location":"/next", "content-type":"text/html"}, text="Redirect")
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await safe_fetch.fetch("https://example.com/start", client=client, resolver=lambda host:"93.184.216.34", follow_redirects=False, allow_http_errors=True, user_agent="Rankra-fixture")
    result = asyncio.run(run())
    assert result.status == 301 and result.response_headers["location"] == "/next"
    assert len(seen) == 1 and seen[0].headers["user-agent"] == "Rankra-fixture"


def test_broker_can_return_http_error_body_without_weakening_default_fetch():
    async def run(allow):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda request:httpx.Response(404,text="Not here"))) as client:
            return await safe_fetch.fetch("https://example.com/missing", client=client, resolver=lambda host:"93.184.216.34", allow_http_errors=allow, accept=None)
    with pytest.raises(safe_fetch.FetchError): asyncio.run(run(False))
    assert asyncio.run(run(True)).status == 404


def test_private_main_target_is_blocked_before_worker_launch():
    with pytest.raises(safe_fetch.FetchError): asyncio.run(renderer.render_page("http://169.254.169.254/"))


def test_invalid_render_budgets_are_rejected():
    with pytest.raises(ValueError): asyncio.run(renderer.render_page("https://example.com",wait_ms=10001))
    with pytest.raises(ValueError): asyncio.run(renderer.render_crawl("https://example.com",max_pages=21))
