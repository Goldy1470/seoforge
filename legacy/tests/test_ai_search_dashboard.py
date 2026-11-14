from seoforge import db, prompts
from seoforge.config import settings
from seoforge.dashboard import ai_search_console


def test_ai_search_dashboard_separates_saved_answers_and_readiness(monkeypatch):
    monkeypatch.setattr(settings, "site_url", "https://example.com")
    monkeypatch.setattr(settings, "brand_name", "Example Brand")
    assert "No answer samples recorded yet" in ai_search_console()

    prompt = prompts.create_prompt("Example buying question")
    platform = prompts.PLATFORMS[0]
    prompts.record_answer(prompt, platform, "Example Brand is mentioned here.", citations=[])
    prompts.record_answer(prompt, platform, "Example Brand has a guide.",
                          citations=[{"url": "https://example.com/guide"}])
    report = db.save_report("rubric_audit", {})
    body = ai_search_console()
    assert f"/reports/{report}" in body
    assert "<td>2</td><td>2</td><td>1</td>" in body
