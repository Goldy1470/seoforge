import json
from pathlib import Path
from seoforge import db, site_audit


def seed(job, pages, links=()):
    with db._conn() as conn:
        conn.execute("INSERT INTO jobs(id,kind,status,started_at,finished_at,summary) VALUES (?,?,?,?,?,?)",
                     (job,"crawl","done","2026-10-28T10:00:00Z","2026-10-28T10:01:00Z", "{}"))
        for url, status, title in pages:
            conn.execute("INSERT INTO pages(job_id,url,status,title,meta_desc,h1,jsonld) VALUES (?,?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET job_id=excluded.job_id,status=excluded.status,title=excluded.title,meta_desc=excluded.meta_desc,h1=excluded.h1",
                         (job,url,status,title,"Description" if title else "",title or "","[]"))
        for source, target in links:
            conn.execute("INSERT INTO links(job_id,source,target,anchor) VALUES (?,?,?,?)", (job,source,target,"link"))


def test_no_crawl_is_unknown_not_a_clean_audit():
    result = site_audit.build()
    assert result["status"] == "not_measured"


def test_broken_link_evidence_and_real_exports():
    seed("first", [("https://example.com/",200,"Home"),("https://example.com/missing",404,None)], [("https://example.com/","https://example.com/missing")])
    result = site_audit.build()
    broken = next(f for f in result["findings"] if f["rule"] == "broken_internal_link")
    assert broken["evidence"]["http_status"] == 404 and broken["url"] == "https://example.com/"
    assert Path(result["exports"]["csv"]).is_file()
    assert json.loads(Path(result["exports"]["json"]).read_text())["crawl_id"] == "first"


def test_removed_urls_are_not_claimed_resolved():
    seed("first", [("https://example.com/",200,""),("https://example.com/gone",200,"")])
    first = site_audit.build()
    seed("second", [("https://example.com/",200,"Fixed")])
    second = site_audit.build()
    old = {f["id"]: f for f in first["findings"]}
    assert second["delta"]["status"] == "compared"
    assert second["delta"]["not_rechecked"]
    assert all(old[key]["url"] == "https://example.com/" for key in second["delta"]["resolved"])


def test_noindex_is_information_and_not_a_missing_title_recommendation():
    seed("first", [("https://example.com/private",200,"")])
    with db._conn() as conn:
        conn.execute("UPDATE pages SET meta_robots='noindex'")
    result = site_audit.build()
    assert not any(f["rule"] == "missing_title" for f in result["findings"])
    assert next(f for f in result["findings"] if f["rule"] == "noindex")["severity"] == "info"


def test_redirected_alias_is_not_reported_as_duplicate_content():
    seed("redirects", [("https://example.com/old",200,"Same title"),("https://example.com/new",200,"Same title")])
    with db._conn() as conn:
        conn.execute("UPDATE pages SET final_url='https://example.com/new' WHERE url='https://example.com/old'")
    result = site_audit.build()
    assert not any(f["rule"] in ("duplicate_title", "duplicate_description") for f in result["findings"])
    finding = next(f for f in result["findings"] if f["rule"] == "destination_changed")
    assert finding["evidence"]["final_url"] == "https://example.com/new"


def test_inventory_keeps_http_failures_separate_from_robots_blocks():
    import csv
    seed("inventory", [("https://example.com/",200,"Home"),("https://example.com/private",-1,None),("https://example.com/missing",404,None)])
    result = site_audit.export_crawl_inventory()
    with open(result["path"], encoding="utf-8-sig", newline="") as handle:
        rows = {row["Address"]: row for row in csv.DictReader(handle)}
    assert rows["https://example.com/private"]["Status Code"] == ""
    assert rows["https://example.com/private"]["Crawler Status"] == "robots_blocked"
    assert rows["https://example.com/missing"]["Final Status Code"] == "404"
    assert result["rows"] == 3
