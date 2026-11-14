"""Position observations separated from collection failures and missing measurements."""
from collections import Counter
from . import db, serp_tracking


def build(domain: str | None = None) -> dict:
    rows = serp_tracking.list_keywords(domain)
    observations = []
    for row in rows:
        history = row.get("history") or {}
        failed = bool(row.get("last_update_error"))
        position = int(row.get("position") or 0)
        state = "collection_failed" if failed else "not_measured" if not history else "ranked" if position > 0 else "not_found_in_checked_results"
        observations.append({"keyword_id": row["id"], "keyword": row["keyword"], "domain": row["domain"],
                             "country": row["country"], "city": row["city"], "device": row["device"],
                             "state": state, "position": position if state == "ranked" else None,
                             "url": row["url"] if state == "ranked" else None,
                             "observed_at": row["last_updated"] if history else None,
                             "last_known_position": next((history[key] for key in sorted(history, key=serp_tracking._day_sort_key, reverse=True) if isinstance(history[key], (int, float)) and history[key] > 0), None) if failed else None,
                             "history": history})
    measured = [row for row in observations if row["state"] in ("ranked", "not_found_in_checked_results")]
    groups = {}
    for row in measured:
        key = (row["country"], row["city"], row["device"])
        group = groups.setdefault(key, {"country": key[0], "city": key[1], "device": key[2], "positions": [], "checked": 0})
        group["checked"] += 1
        if row["position"] is not None:
            group["positions"].append(row["position"])
    segments = []
    for group in groups.values():
        positions = group.pop("positions")
        group["ranked"] = len(positions)
        group["average_observed_position"] = round(sum(positions) / len(positions), 2) if positions else None
        segments.append(group)
    return {"report_version": 1, "generated_at": db.now(), "status": "measured" if measured and len(measured) == len(rows) else "partial" if measured else "not_measured",
            "keywords": len(rows), "states": dict(Counter(row["state"] for row in observations)),
            "segments": segments, "observations": observations,
            "limitations": ["Country, city and device segments are not mixed into a single average.",
                            "Not found means absent within checked results, not absent from the entire search index.",
                            "Historical observations are retained on collection failures; fresh performance is unknown."]}
