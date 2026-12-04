"""Hreflang diagnostics constrained to observed evidence and ISO registries."""
from __future__ import annotations
import json
from collections import defaultdict
from urllib.parse import urlsplit, urlunsplit

RULES = {
    "hreflang_invalid_code": ("warning", "international", "Hreflang code is not supported by the ISO language/script/region format", "Use an ISO 639-1 language, optional ISO 15924 script and ISO 3166-1 alpha-2 region, or x-default."),
    "hreflang_invalid_url": ("warning", "international", "Hreflang destination is not an absolute HTTP URL", "Use a fully qualified HTTP or HTTPS alternate URL."),
    "hreflang_conflicting_targets": ("error", "international", "One hreflang code names different destinations", "Choose the correct destination for this language or region."),
    "hreflang_self_missing": ("warning", "international", "Alternate declarations do not include this page", "Include a self-referencing language alternate in the declared set."),
    "hreflang_return_missing": ("warning", "international", "Observed alternate page lacks a return hreflang link", "Review reciprocal declarations using the actual alternate page URLs."),
    "hreflang_target_error": ("error", "international", "Hreflang destination returned an HTTP error", "Repair the observed destination or update the alternate declaration."),
    "hreflang_target_redirect": ("warning", "international", "Hreflang destination redirects", "Review the final destination and reference the intended canonical localized URL."),
    "hreflang_target_noindex": ("warning", "international", "Observed alternate declares noindex", "Check whether this page belongs in the indexable alternate set before changing its directives."),
    "hreflang_target_noncanonical": ("warning", "international", "Observed alternate declares another canonical URL", "Review canonical and language-target consistency; this is the declared canonical, not Google's selected canonical."),
    "hreflang_target_blocked": ("warning", "international", "Alternate was blocked by robots", "Confirm crawl access and whether the restriction is intentional."),
}


def _key(url):
    parsed = urlsplit(url or "")
    return urlunsplit((parsed.scheme.lower(), parsed.netloc.lower(), parsed.path or "/", parsed.query, ""))


def validate_code(value: str) -> dict:
    if not isinstance(value, str) or not value:
        return {"valid": False, "reason": "empty_code"}
    if value.lower() == "x-default":
        return {"valid": True, "normalized": "x-default"}
    try:
        import pycountry
    except ImportError:
        return {"valid": None, "reason": "iso_registry_unavailable"}
    pieces = value.split("-")
    if len(pieces) > 3 or not pycountry.languages.get(alpha_2=pieces[0].lower()):
        return {"valid": False, "reason": "invalid_language"}
    normalized = [pieces[0].lower()]
    remainder = pieces[1:]
    if remainder and len(remainder[0]) == 4:
        script = remainder.pop(0).title()
        if not pycountry.scripts.get(alpha_4=script):
            return {"valid": False, "reason": "invalid_script"}
        normalized.append(script)
    if remainder:
        if len(remainder) != 1 or not pycountry.countries.get(alpha_2=remainder[0].upper()):
            return {"valid": False, "reason": "invalid_region"}
        normalized.append(remainder[0].upper())
    return {"valid": True, "normalized": "-".join(normalized)}


def _read(value, default):
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value) if value else default
    except (TypeError, ValueError):
        return default


def audit(pages: list[dict]) -> dict:
    by_url = {_key(page["url"]): page for page in pages}
    findings, unobserved = [], set()
    declared = checked = unknown_codes = 0
    def add(rule, source, evidence, discriminator=""):
        findings.append({"rule": rule, "url": source, "evidence": evidence, "discriminator": discriminator})
    for page in pages:
        if page.get("final_url") and _key(page["final_url"]) != _key(page["url"]):
            continue  # a redirected response carries the destination DOM, not source declarations
        alternates = _read(page.get("hreflang"), [])
        if not alternates:
            continue
        source = page["url"]
        mappings = defaultdict(set)
        for alternate in alternates:
            declared += 1
            code, target_url = alternate.get("language", ""), alternate.get("url", "")
            validation = validate_code(code)
            if validation["valid"] is False:
                add("hreflang_invalid_code", source, {"code": code, "reason": validation["reason"], "target": target_url}, code)
            elif validation["valid"] is None:
                unknown_codes += 1
            parsed = urlsplit(target_url)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                add("hreflang_invalid_url", source, {"target": target_url, "code": code}, code)
                continue
            mappings[validation.get("normalized", code.lower())].add(_key(target_url))
            target = by_url.get(_key(target_url))
            if target is None:
                unobserved.add(target_url)
                continue
            checked += 1
            status = target.get("status")
            if status is not None and status >= 400:
                add("hreflang_target_error", source, {"target": target_url, "status": status}, target_url)
                continue
            if status == -1:
                add("hreflang_target_blocked", source, {"target": target_url}, target_url)
                continue
            if status != 200:
                continue  # a failed fetch cannot establish directives or reciprocal markup
            final = target.get("final_url")
            if final and _key(final) != _key(target_url):
                add("hreflang_target_redirect", source, {"target": target_url, "final_url": final, "initial_status": target.get("initial_status")}, target_url)
                continue  # target markup belongs to the final response, not the source URL
            headers = _read(target.get("response_headers"), {})
            if "noindex" in ((target.get("meta_robots") or "") + " " + headers.get("x-robots-tag", "")).lower():
                add("hreflang_target_noindex", source, {"target": target_url}, target_url)
            canonical = target.get("canonical")
            if canonical and _key(canonical) != _key(target_url):
                add("hreflang_target_noncanonical", source, {"target": target_url, "declared_canonical": canonical}, target_url)
            if target.get("hreflang") is not None:
                returns = {_key(node.get("url", "")) for node in _read(target["hreflang"], [])}
                if _key(source) not in returns:
                    add("hreflang_return_missing", source, {"target": target_url, "observed_return_targets": sorted(returns)}, target_url)
        for code, targets in mappings.items():
            if len(targets) > 1:
                add("hreflang_conflicting_targets", source, {"code": code, "targets": sorted(targets)}, code)
        if mappings and not any(_key(source) in targets for targets in mappings.values()):
            add("hreflang_self_missing", source, {"declared_targets": sorted({url for targets in mappings.values() for url in targets})})
    return {"findings": findings, "coverage": {"declarations": declared, "observed_targets": checked,
            "unobserved_targets": sorted(unobserved), "unvalidated_codes": unknown_codes,
            "status": "partial" if unknown_codes or unobserved else "checked" if declared else "no_declarations"},
            "limitations": ["Unobserved alternate pages are not labeled broken or validated.",
                             "Declared canonical and indexing directives do not establish Google's indexing decisions.",
                             "Missing x-default is not considered an error; it is optional."]}
