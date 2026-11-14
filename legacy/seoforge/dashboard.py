from __future__ import annotations

import json
import os
from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse, RedirectResponse, Response

import re

from . import backlinks, crawler, db, internal_links, integrations, orchestrator, paa
from .config import settings

app = FastAPI(title="Rankra", version="1.0.0")

BRAND_KIT_DIR = Path(__file__).resolve().parent.parent / "brand" / "kit"
BRAND_DIR = BRAND_KIT_DIR.parent
LOGOS_DIR = BRAND_DIR / "logos"
WEB_DIR = Path(__file__).resolve().parent / "web"


def _marketing_page(name: str, request: Request) -> HTMLResponse:
    base = str(request.base_url).rstrip("/")
    html = (WEB_DIR / name).read_text(encoding="utf-8").replace("{{BASE}}", base)
    return HTMLResponse(html)


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def marketing_home(request: Request):
    return _marketing_page("home.html", request)


@app.get("/compare", response_class=HTMLResponse, include_in_schema=False)
def marketing_compare(request: Request):
    return _marketing_page("compare.html", request)


@app.get("/pricing", response_class=HTMLResponse, include_in_schema=False)
def marketing_pricing(request: Request):
    return _marketing_page("pricing.html", request)


@app.get("/site.css", include_in_schema=False)
def marketing_css():
    return FileResponse(WEB_DIR / "site.css", media_type="text/css")


@app.get("/site.js", include_in_schema=False)
def marketing_js():
    return FileResponse(WEB_DIR / "site.js", media_type="text/javascript")


@app.get("/llms.txt", include_in_schema=False)
def marketing_llms():
    return FileResponse(WEB_DIR / "llms.txt", media_type="text/plain; charset=utf-8")


@app.get("/robots.txt", include_in_schema=False)
def marketing_robots(request: Request):
    base = str(request.base_url).rstrip("/")
    body = f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n"
    return Response(body, media_type="text/plain; charset=utf-8")


@app.get("/sitemap.xml", include_in_schema=False)
def marketing_sitemap(request: Request):
    base = str(request.base_url).rstrip("/")
    urls = ["/", "/compare", "/pricing", "/scan"]
    body = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    body += [f"<url><loc>{base}{path}</loc></url>" for path in urls]
    body.append("</urlset>")
    return Response("\n".join(body), media_type="application/xml")


@app.get("/brand/logos/{filename}", include_in_schema=False)
def brand_logo(filename: str):
    p = LOGOS_DIR / Path(filename).name
    if p.suffix.lower() != ".svg" or not p.is_file():
        return Response(status_code=404)
    return FileResponse(p, media_type="image/svg+xml")


@app.get("/brand/rankra-perfect-v2.png", include_in_schema=False)
def brand_og_image():
    p = BRAND_DIR / "rankra-perfect-v2.png"
    return FileResponse(p, media_type="image/png") if p.is_file() else Response(status_code=404)

@app.get("/favicon.ico", include_in_schema=False)
def favicon_ico():
    p = BRAND_KIT_DIR / "favicon.ico"
    return FileResponse(p, media_type="image/x-icon") if p.exists() else Response(status_code=404)

@app.get("/favicon.svg", include_in_schema=False)
def favicon_svg():
    p = BRAND_KIT_DIR / "favicon.svg"
    return FileResponse(p, media_type="image/svg+xml") if p.exists() else Response(status_code=404)

@app.get("/apple-touch-icon.png", include_in_schema=False)
def apple_touch_icon():
    p = BRAND_KIT_DIR / "apple-touch-icon.png"
    return FileResponse(p, media_type="image/png") if p.exists() else Response(status_code=404)

@app.get("/site.webmanifest", include_in_schema=False)
def site_webmanifest():
    p = BRAND_KIT_DIR / "site.webmanifest"
    return FileResponse(p, media_type="application/manifest+json") if p.exists() else Response(status_code=404)

@app.get("/icon-192.png", include_in_schema=False)
@app.get("/icon-512.png", include_in_schema=False)
@app.get("/maskable-512.png", include_in_schema=False)
def pwa_icons(request: Request):
    name = Path(request.url.path).name
    p = BRAND_KIT_DIR / name
    return FileResponse(p, media_type="image/png") if p.exists() else Response(status_code=404)

@app.get("/brand/kit/{filename:path}", include_in_schema=False)
def brand_kit_static(filename: str):
    p = BRAND_KIT_DIR / Path(filename).name
    if p.exists() and p.is_file():
        media = "image/svg+xml" if p.suffix == ".svg" else ("image/x-icon" if p.suffix == ".ico" else "image/png")
        return FileResponse(p, media_type=media)
    return Response(status_code=404)

@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    fav_path = Path(__file__).resolve().parent.parent / "brand" / "kit" / "favicon.ico"
    if fav_path.exists():
        return FileResponse(fav_path, media_type="image/x-icon")
    return Response(status_code=404)


DESIGN_SYSTEM_HEAD = """
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#16191f">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&family=Poppins:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root {
  --dp-color-ground: #fcfcfd;
  --dp-color-ink: #16191f;
  --dp-color-ink-secondary: #454c58;
  --dp-color-ground-muted: #f3f4f6;
  --dp-color-rule: #dde0e6;
  --dp-color-accent: #074ce0;
  --dp-color-field: #16191f;
  --dp-color-on-field: #fcfcfd;
  --dp-color-on-field-secondary: #d0d4dd;
  --dp-color-panel: #ffffff;
  --dp-color-on-accent: #ffffff;
  --dp-font-display: 'Bricolage Grotesque', 'Poppins', ui-sans-serif, system-ui, sans-serif;
  --dp-font-sans: 'Poppins', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --dp-font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --dp-typography-fallback: sans-serif;
  --dp-typography-body: 16px;
  --dp-typography-interface: 15px;
  --dp-typography-small: 14px;
  --dp-typography-metadata: 13px;
  --dp-typography-label: 12px;
  --dp-typography-body-leading: 1.6;
  --dp-spacing-grid-gap: 24px;
  --dp-radius-panel: 12px;
  --dp-border-hairline: 1px;
  --dp-motion-interaction: 160ms;
  --dp-motion-easing: ease-out;
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background: var(--dp-color-ground);
  color: var(--dp-color-ink);
  font-family: var(--dp-font-sans); letter-spacing: -0.011em;
  font-size: var(--dp-typography-body);
  line-height: var(--dp-typography-body-leading);
  -webkit-font-smoothing: antialiased;
}

em, .italic-accent {
  font-style: italic;
  color: var(--dp-color-accent);
  font-weight: inherit;
}
h1, h2, h3, h4, .display-font, .brand, .engine-title, .hero-title {
  text-wrap: balance;
  letter-spacing: -0.03em;
}
code, pre, .mono {
  font-family: var(--dp-font-mono);
}


h1, h2, h3, h4, .display-font {
  font-family: var(--dp-font-display);
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: inherit;
}

.container {
  max-width: 1140px;
  margin: 0 auto;
  padding: 0 24px;
}

/* Nav */
header.site-header {
  border-bottom: var(--dp-border-hairline) solid var(--dp-color-rule);
  background: var(--dp-color-panel);
  position: sticky;
  top: 0;
  z-index: 50;
}
.nav-wrap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 0;
}
.brand {
  font-family: var(--dp-font-display);
  font-size: 22px;
  font-weight: 800;
  color: var(--dp-color-ink);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  letter-spacing: -0.03em;
}
.brand .accent-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--dp-color-accent);
}
.badge-pill {
  font-size: var(--dp-typography-label);
  font-weight: 600;
  background: var(--dp-color-ground-muted);
  color: var(--dp-color-ink-secondary);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  padding: 3px 8px;
  border-radius: 999px;
}
.nav-links {
  display: flex;
  align-items: center;
  gap: 16px;
}
.nav-link {
  font-size: var(--dp-typography-interface);
  font-weight: 500;
  color: var(--dp-color-ink-secondary);
  text-decoration: none;
  transition: color var(--dp-motion-interaction) var(--dp-motion-easing);
}
.nav-link:hover {
  color: var(--dp-color-accent);
}

/* Hero Section (1.45:1 split) */
.hero-split {
  display: grid;
  grid-template-columns: 1.45fr 1fr;
  gap: 40px;
  align-items: center;
  padding: 48px 0 32px 0;
}
.hero-eyebrow {
  font-size: var(--dp-typography-label);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dp-color-accent);
  margin-bottom: 12px;
}
.hero-title {
  font-size: 42px;
  font-weight: 800;
  color: var(--dp-color-ink);
  margin-bottom: 16px;
  letter-spacing: -0.03em;
}
.hero-desc {
  font-size: var(--dp-typography-body);
  color: var(--dp-color-ink-secondary);
  line-height: var(--dp-typography-body-leading);
  margin-bottom: 28px;
  max-width: 580px;
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

/* Product Illustration Diagram */
.hero-diagram {
  background: var(--dp-color-panel);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: var(--dp-radius-panel);
  box-shadow: 0 4px 20px rgba(7, 76, 224, 0.07), 0 1px 3px rgba(22, 25, 31, 0.04);
  padding: 24px;
  position: relative;
}
.diagram-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  position: relative;
}
.diagram-center {
  background: linear-gradient(135deg, #074ce0, #042fa8);
  color: var(--dp-color-on-accent);
  padding: 16px 22px;
  border-radius: 10px;
  text-align: center;
  box-shadow: 0 8px 24px rgba(7, 76, 224, 0.35);
  width: 100%;
}
.diagram-center .engine-title {
  font-family: var(--dp-font-display);
  font-size: 17px;
  font-weight: 700;
}
.diagram-center .engine-sub {
  font-size: var(--dp-typography-label);
  opacity: 0.88;
  margin-top: 2px;
}
.diagram-inputs {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  width: 100%;
}
.diagram-tile {
  background: var(--dp-color-panel);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: var(--dp-typography-metadata);
  color: var(--dp-color-ink);
  display: flex;
  align-items: center;
  gap: 8px;
  box-shadow: 0 1px 3px rgba(22, 25, 31, 0.03);
}
.diagram-tile .tile-icon {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dp-color-accent);
  flex-shrink: 0;
}
.diagram-outputs {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  width: 100%;
}
.diagram-tile-out {
  background: var(--dp-color-ground-muted);
  border: var(--dp-border-hairline) solid #cbd0d9;
  border-radius: 8px;
  padding: 10px 12px;
  font-size: var(--dp-typography-metadata);
  color: var(--dp-color-ink);
  font-weight: 600;
}

/* Ruled Strip */
.ruled-strip {
  border-top: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-bottom: var(--dp-border-hairline) solid var(--dp-color-rule);
  padding: 18px 0;
  margin: 16px 0 36px 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}
.fact-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.fact-label {
  font-size: var(--dp-typography-label);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--dp-color-ink-secondary);
}
.fact-value {
  font-size: var(--dp-typography-interface);
  font-weight: 700;
  color: var(--dp-color-ink);
}

/* Dark Passage 1 */
.dark-passage {
  background: var(--dp-color-field);
  color: var(--dp-color-on-field);
  border-radius: var(--dp-radius-panel);
  padding: 36px;
  margin: 36px 0;
}
.dark-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 24px;
}
.dark-passage h2 {
  font-size: 26px;
  color: var(--dp-color-on-field);
}
.dark-passage p.dark-sub {
  color: var(--dp-color-on-field-secondary);
  font-size: var(--dp-typography-interface);
  margin-top: 4px;
}
.score-cards-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin: 20px 0 28px 0;
}
.score-card-item {
  background: #1f242c;
  border: var(--dp-border-hairline) solid #2d3441;
  border-radius: 8px;
  padding: 16px;
}
.score-card-item .score-title {
  font-size: var(--dp-typography-metadata);
  color: var(--dp-color-on-field-secondary);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.score-card-item .score-val {
  font-family: var(--dp-font-display);
  font-size: 28px;
  font-weight: 800;
  color: #5b8df7;
  margin-top: 4px;
}
.action-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 20px;
  border-top: var(--dp-border-hairline) solid #282f3c;
}

/* Pale-Grey Field */
.pale-field {
  background: var(--dp-color-ground-muted);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: var(--dp-radius-panel);
  padding: 36px;
  margin: 36px 0;
}
.cards-3col {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
  margin-top: 20px;
}
.editorial-card {
  background: var(--dp-color-panel);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: var(--dp-radius-panel);
  padding: 24px;
  box-shadow: 0 2px 8px rgba(22, 25, 31, 0.04);
}
.editorial-card h3 {
  font-size: 19px;
  margin-bottom: 8px;
  color: var(--dp-color-ink);
}
.editorial-card p {
  font-size: var(--dp-typography-small);
  color: var(--dp-color-ink-secondary);
  line-height: 1.55;
}
.editorial-card ul {
  padding-left: 18px;
  margin-top: 10px;
  font-size: var(--dp-typography-small);
  color: var(--dp-color-ink-secondary);
}
.editorial-card li {
  margin-bottom: 6px;
}

/* White Cards & Work Queue */
.white-panel {
  background: var(--dp-color-panel);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: var(--dp-radius-panel);
  padding: 32px;
  margin: 36px 0;
  box-shadow: 0 2px 8px rgba(22, 25, 31, 0.04), 0 8px 24px rgba(22, 25, 31, 0.06);
}
.white-panel h2 {
  font-size: 24px;
  margin-bottom: 18px;
  color: var(--dp-color-ink);
}

/* Tables */
table.dp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--dp-typography-small);
  margin: 16px 0;
}
table.dp-table th {
  background: var(--dp-color-ground-muted);
  color: var(--dp-color-ink-secondary);
  font-family: var(--dp-font-display);
  font-weight: 700;
  text-align: left;
  padding: 12px 14px;
  border-bottom: var(--dp-border-hairline) solid var(--dp-color-rule);
  text-transform: uppercase;
  font-size: var(--dp-typography-label);
  letter-spacing: 0.04em;
}
table.dp-table td {
  padding: 12px 14px;
  border-bottom: var(--dp-border-hairline) solid var(--dp-color-rule);
  color: var(--dp-color-ink);
  vertical-align: middle;
}
table.dp-table tr:hover td {
  background: #fafbfc;
}
.score-badge {
  display: inline-block;
  background: #eef2ff;
  color: var(--dp-color-accent);
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 6px;
  border: var(--dp-border-hairline) solid #d4deff;
}

/* Exports & Reports Grid */
.exports-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
  margin-top: 16px;
}
.export-card {
  display: block;
  background: var(--dp-color-ground);
  border: var(--dp-border-hairline) solid var(--dp-color-rule);
  border-radius: 8px;
  padding: 16px;
  text-decoration: none;
  color: var(--dp-color-ink);
  transition: border-color var(--dp-motion-interaction) var(--dp-motion-easing),
              transform var(--dp-motion-interaction) var(--dp-motion-easing);
}
.export-card:hover {
  border-color: var(--dp-color-accent);
  transform: translateY(-1px);
}
.export-card .export-name {
  font-weight: 700;
  font-size: var(--dp-typography-interface);
  color: var(--dp-color-accent);
  margin-bottom: 4px;
}
.export-card .export-desc {
  font-size: var(--dp-typography-metadata);
  color: var(--dp-color-ink-secondary);
}

/* Dark Passage 2 (Closing & Footer) */
.dark-closing {
  background: var(--dp-color-field);
  color: var(--dp-color-on-field);
  border-radius: var(--dp-radius-panel);
  padding: 36px;
  margin: 36px 0 60px 0;
}
.dark-closing h2 {
  font-size: 24px;
  color: var(--dp-color-on-field);
  margin-bottom: 16px;
}
table.dark-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--dp-typography-small);
  margin-top: 12px;
}
table.dark-table th {
  background: #1c2129;
  color: var(--dp-color-on-field-secondary);
  font-family: var(--dp-font-display);
  font-weight: 600;
  text-align: left;
  padding: 10px 14px;
  border-bottom: var(--dp-border-hairline) solid #282f3c;
  text-transform: uppercase;
  font-size: var(--dp-typography-label);
}
table.dark-table td {
  padding: 10px 14px;
  border-bottom: var(--dp-border-hairline) solid #282f3c;
  color: var(--dp-color-on-field);
}
.status-pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: var(--dp-typography-label);
  font-weight: 600;
}
.status-done { background: #064e3b; color: #6ee7b7; }
.status-running { background: #1e3a8a; color: #93c5fd; }
.status-error { background: #7f1d1d; color: #fca5a5; }

/* Buttons & Inputs */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--dp-font-sans); letter-spacing: -0.011em;
  font-size: var(--dp-typography-interface);
  font-weight: 600;
  padding: 10px 18px;
  border-radius: 8px;
  border: var(--dp-border-hairline) solid transparent;
  cursor: pointer;
  text-decoration: none;
  transition: background var(--dp-motion-interaction) var(--dp-motion-easing),
              color var(--dp-motion-interaction) var(--dp-motion-easing),
              border-color var(--dp-motion-interaction) var(--dp-motion-easing),
              transform var(--dp-motion-interaction) var(--dp-motion-easing);
}
.btn:hover {
  transform: translateY(-1px);
}
.btn:active {
  transform: translateY(0);
}
.btn:focus-visible, button:focus-visible, a:focus-visible, input:focus-visible {
  outline: 2px solid var(--dp-color-accent);
  outline-offset: 2px;
}
.btn-primary {
  background: var(--dp-color-accent);
  color: var(--dp-color-on-accent);
}
.btn-primary:hover {
  background: #063ec0;
}
.btn-secondary {
  background: transparent;
  border-color: var(--dp-color-rule);
  color: var(--dp-color-ink);
}
.btn-secondary:hover {
  background: var(--dp-color-ground-muted);
  border-color: #cbd0d9;
}
.btn-toolbar {
  background: #252a34;
  color: var(--dp-color-on-field);
  border: var(--dp-border-hairline) solid #353b47;
  font-size: var(--dp-typography-small);
  padding: 7px 14px;
}
.btn-toolbar:hover {
  background: #303744;
  border-color: #4b5363;
}
.btn-success {
  background: #16a34a;
  color: #ffffff;
}
.btn-success:hover {
  background: #15803d;
}

/* Motion & Responsive */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}
@media (max-width: 1050px) {
  .hero-split { gap: 24px; }
  .cards-3col, .score-cards-grid { grid-template-columns: repeat(2, 1fr) !important; }
  .exports-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 760px) {
  .hero-split { grid-template-columns: 1fr; }
  .cards-3col, .score-cards-grid { grid-template-columns: 1fr !important; }
  .ruled-strip { gap: 16px; }
  .exports-grid { grid-template-columns: 1fr; }
}
@media (max-width: 480px) {
  .ruled-strip { flex-direction: column; align-items: flex-start; gap: 12px; }
  .action-toolbar { flex-direction: column; }
}

/* ============================================================
   ANIMATIONS — ChatsEO-style entrance & interaction effects
   All gated by prefers-reduced-motion
   ============================================================ */

/* Keyframes */
@keyframes fadeUp {{
  from {{ opacity: 0; transform: translateY(24px); }}
  to   {{ opacity: 1; transform: translateY(0); }}
}}
@keyframes fadeIn {{
  from {{ opacity: 0; }}
  to   {{ opacity: 1; }}
}}
@keyframes slideInRight {{
  from {{ opacity: 0; transform: translateX(20px); }}
  to   {{ opacity: 1; transform: translateX(0); }}
}}
@keyframes countUp {{
  from {{ opacity: 0; transform: scale(0.85); }}
  to   {{ opacity: 1; transform: scale(1); }}
}}
@keyframes pulseAccent {{
  0%, 100% {{ box-shadow: 0 0 0 0 rgba(7,76,224,0.4); }}
  50%       {{ box-shadow: 0 0 0 8px rgba(7,76,224,0); }}
}}
@keyframes orbDraw {{
  from {{ stroke-dashoffset: 628; }}
  to   {{ stroke-dashoffset: 0; }}
}}
@keyframes shimmer {{
  0%   {{ background-position: -200% center; }}
  100% {{ background-position: 200% center; }}
}}

/* Apply animations unless reduced-motion preferred */
@media (prefers-reduced-motion: no-preference) {{
  /* Hero section */
  .hero-section {{
    animation: fadeUp 0.6s var(--dp-motion-easing) both;
  }}
  .hero-section h1 {{
    animation: fadeUp 0.6s var(--dp-motion-easing) 0.05s both;
  }}
  .hero-section p,
  .hero-section .hero-tagline {{
    animation: fadeUp 0.6s var(--dp-motion-easing) 0.1s both;
  }}
  .hero-section .action-toolbar,
  .hero-section .btn {{
    animation: fadeUp 0.5s var(--dp-motion-easing) 0.18s both;
  }}
  .hero-diagram {{
    animation: fadeIn 0.8s var(--dp-motion-easing) 0.2s both;
  }}

  /* Score cards — staggered */
  .score-card:nth-child(1) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.05s both; }}
  .score-card:nth-child(2) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.12s both; }}
  .score-card:nth-child(3) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.19s both; }}
  .score-card:nth-child(4) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.26s both; }}
  .score-card:nth-child(5) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.33s both; }}
  .score-card:nth-child(6) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.40s both; }}

  /* Score numbers count-up pop */
  .score-value, .metric-value {{
    animation: countUp 0.5s var(--dp-motion-easing) 0.3s both;
  }}

  /* Feature cards stagger */
  .feature-card:nth-child(1) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.08s both; }}
  .feature-card:nth-child(2) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.14s both; }}
  .feature-card:nth-child(3) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.20s both; }}
  .feature-card:nth-child(4) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.26s both; }}
  .feature-card:nth-child(5) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.32s both; }}
  .feature-card:nth-child(6) {{ animation: fadeUp 0.5s var(--dp-motion-easing) 0.38s both; }}

  /* Work queue rows slide in */
  .work-queue-row, .table tr, .jobs-list li {{
    animation: slideInRight 0.4s var(--dp-motion-easing) both;
  }}
  .work-queue-row:nth-child(1), .table tr:nth-child(1) {{ animation-delay: 0.05s; }}
  .work-queue-row:nth-child(2), .table tr:nth-child(2) {{ animation-delay: 0.10s; }}
  .work-queue-row:nth-child(3), .table tr:nth-child(3) {{ animation-delay: 0.15s; }}
  .work-queue-row:nth-child(4), .table tr:nth-child(4) {{ animation-delay: 0.20s; }}
  .work-queue-row:nth-child(5), .table tr:nth-child(5) {{ animation-delay: 0.25s; }}

  /* Dark section (process/benefits) */
  .dark-section, .field-section {{
    animation: fadeIn 0.7s var(--dp-motion-easing) 0.1s both;
  }}

  /* Comparison / pricing cards */
  .comparison-card, .plan-card {{
    animation: fadeUp 0.5s var(--dp-motion-easing) both;
    transition: transform var(--dp-motion-interaction) var(--dp-motion-easing),
                box-shadow var(--dp-motion-interaction) var(--dp-motion-easing);
  }}
  .comparison-card:hover, .plan-card:hover {{
    transform: translateY(-4px);
    box-shadow: 0 12px 32px rgba(7,76,224,0.15);
  }}

  /* Primary button pulse on load */
  .btn-primary {{
    animation: pulseAccent 2s ease-in-out 1s 2;
  }}

  /* Ruled strip facts */
  .ruled-strip .stat-item {{
    animation: fadeUp 0.5s var(--dp-motion-easing) both;
  }}
  .ruled-strip .stat-item:nth-child(1) {{ animation-delay: 0.05s; }}
  .ruled-strip .stat-item:nth-child(2) {{ animation-delay: 0.12s; }}
  .ruled-strip .stat-item:nth-child(3) {{ animation-delay: 0.19s; }}
  .ruled-strip .stat-item:nth-child(4) {{ animation-delay: 0.26s; }}
  .ruled-strip .stat-item:nth-child(5) {{ animation-delay: 0.33s; }}

  /* Scan form input focus glow */
  .scan-input:focus, input:focus, textarea:focus {{
    transition: box-shadow var(--dp-motion-interaction) var(--dp-motion-easing),
                border-color var(--dp-motion-interaction) var(--dp-motion-easing);
    box-shadow: 0 0 0 3px rgba(7,76,224,0.18);
  }}

  /* Loader shimmer for async results */
  .loading-shimmer {{
    background: linear-gradient(90deg,
      var(--dp-color-ground-muted) 25%,
      rgba(7,76,224,0.06) 50%,
      var(--dp-color-ground-muted) 75%);
    background-size: 200% 100%;
    animation: shimmer 1.4s infinite;
    border-radius: 6px;
    height: 20px;
  }}
}}

/* Intersection Observer — reveal on scroll */
.reveal {{
  opacity: 0;
  transform: translateY(20px);
  transition: opacity 0.55s var(--dp-motion-easing), transform 0.55s var(--dp-motion-easing);
}}
.reveal.visible {{
  opacity: 1;
  transform: translateY(0);
}}
@media (prefers-reduced-motion: reduce) {{
  .reveal {{ opacity: 1; transform: none; transition: none; }}
}}


/* AI Model Grid Animations */
@keyframes streamPulse {
  from { stroke-dashoffset: 28; }
  to   { stroke-dashoffset: 0; }
}
@keyframes auraBreath {
  0%, 100% { transform: scale(1); opacity: 0.3; }
  50%      { transform: scale(1.15); opacity: 0.6; }
}
.stream-beam {
  animation: streamPulse 1.2s linear infinite;
}
.pulse-aura {
  animation: auraBreath 3s ease-in-out infinite;
  transform-origin: 270px 180px;
}
.model-node {
  transition: transform 0.2s ease, filter 0.2s ease;
}
.model-node:hover {
  transform: translateY(-2px);
  filter: drop-shadow(0 6px 18px rgba(7,76,224,0.18));
}
.live-dot {
  animation: pulseAccent 1.6s infinite;
}

</style>
"""


@app.get("/console/ai-search", response_class=HTMLResponse)
def ai_search_console():
    """Show observed answer samples separately from technical readiness."""
    from html import escape

    with db._conn() as conn:
        observations = conn.execute(
            """SELECT r.platform, COUNT(*) AS samples,
                      SUM(CASE WHEN r.mention_count > 0 THEN 1 ELSE 0 END) AS mentioned,
                      SUM(CASE WHEN r.citation_count > 0 THEN 1 ELSE 0 END) AS cited,
                      MAX(r.at) AS last_sample
               FROM prompt_results r JOIN prompts p ON p.id = r.prompt_id
               WHERE p.is_active = 1
               GROUP BY r.platform ORDER BY r.platform"""
        ).fetchall()
        reports = conn.execute(
            """SELECT id, kind, created_at FROM reports
               WHERE site=? AND kind IN ('rubric_audit', 'aeo_funnel', 'geo_ai_readiness')
               ORDER BY id DESC LIMIT 10""",
            (settings.site_url,),
        ).fetchall()

    rows = "".join(
        f"<tr><td>{escape(str(row['platform']))}</td><td>{row['samples']}</td>"
        f"<td>{row['mentioned']}</td><td>{row['cited']}</td>"
        f"<td>{escape(str(row['last_sample']))}</td></tr>"
        for row in observations
    ) or "<tr><td colspan='5'>No answer samples recorded yet.</td></tr>"
    labels = {"rubric_audit": "Page readiness rubric", "aeo_funnel": "AI Search funnel",
              "geo_ai_readiness": "Crawl and access checks"}
    links = "".join(
        f"<li><a href='/reports/{row['id']}'>{labels[row['kind']]}</a> "
        f"· {escape(str(row['created_at']))}</li>"
        for row in reports
    ) or "<li>No readiness reports saved for this site yet.</li>"
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Search — Rankra</title>{DESIGN_SYSTEM_HEAD}</head>
<body>
  <header class="site-header"><div class="container nav-wrap">
    <a class="brand" href="/console">Rankra</a>
    <div class="nav-links"><a href="/console">Console</a> <a href="/console/agent">Agent</a> <a href="/console/credits">Credits</a></div>
  </div></header>
  <main class="container" style="padding:32px 0 64px">
    <h1>AI Search</h1>
    <section class="white-panel" style="margin-top:20px">
      <h2>Recorded answers</h2>
      <p>These counts come from saved answer samples in this workspace.
         A sample can mention the brand without linking to its site.</p>
      <table class="dp-table">
        <thead><tr><th>Platform</th><th>Samples</th><th>Mentioned</th><th>Cited</th><th>Last sample</th></tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </section>
    <section class="white-panel" style="margin-top:20px">
      <h2>Technical readiness</h2>
      <p>Saved checks for {escape(settings.site_url)}. These check page structure and crawler access.
         Actual mentions and citations are counted in the samples above.</p>
      <ul>{links}</ul>
    </section>
  </main>
</body></html>"""


@app.get("/console/credits", response_class=HTMLResponse)
def credits_console():
    """The credit ledger per seat: what the plan allots this month,
    what the payment events granted, and what engine cycles spent."""
    import html as _html

    from . import tenants

    rows = []
    for tenant in tenants.list_tenants():
        balance = tenants.credit_balance(tenant["id"])
        allowance = balance["allowance"]
        shown = "unmetered" if allowance is None else str(allowance)
        rows.append(
            f"<tr><td>{_html.escape(str(tenant['name']))}</td>"
            f"<td><code>{_html.escape(str(tenant['id']))}</code></td>"
            f"<td>{_html.escape(str(balance['plan']))}</td>"
            f"<td>{_html.escape(str(tenant['status']))}</td>"
            f"<td>{shown}</td><td>{balance['granted']}</td>"
            f"<td>{balance['used']}</td>"
            f"<td><b>{'—' if balance['remaining'] is None else balance['remaining']}</b></td></tr>"
        )
    body_rows = "".join(rows) or "<tr><td colspan='8'>No seats yet.</td></tr>"
    legend = ", ".join(
        f"{plan}: {'unmetered' if value is None else f'{value}/mo'}"
        for plan, value in tenants.PLAN_CREDITS.items()
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Credits — Rankra</title>{DESIGN_SYSTEM_HEAD}</head>
<body>
  <header class="site-header"><div class="container nav-wrap">
    <a class="brand" href="/console">Rankra</a>
    <div class="nav-links"><a href="/console">Console</a> <a href="/console/agent">Agent</a> <a href="/console/ai-search">AI Search</a></div>
  </div></header>
  <main class="container" style="padding:32px 0 64px">
    <h1>Credits</h1>
    <section class="white-panel" style="margin-top:20px">
      <h2>{_html.escape(str(db.now())[:7])} window per seat</h2>
      <p>One credit is one paid engine cycle. Paid plans are allotted credits
         monthly by their Dodo subscription (a delayed webhook falls back to the
         plan allowance); unused credits do not roll over. {_html.escape(legend)}</p>
      <table class="dp-table">
        <thead><tr><th>Seat</th><th>Tenant</th><th>Plan</th><th>Status</th><th>Allotment</th><th>Granted</th><th>Used</th><th>Remaining</th></tr></thead>
        <tbody>{body_rows}</tbody>
      </table>
    </section>
  </main>
</body></html>"""


@app.get("/console", response_class=HTMLResponse)
def index():
    with db._conn() as conn:
        jobs = conn.execute("SELECT id,kind,status,started_at FROM jobs ORDER BY started_at DESC LIMIT 15").fetchall()
        paa_n = conn.execute("SELECT COUNT(*) c FROM paa_questions").fetchone()["c"]
        dirs = conn.execute("SELECT status, COUNT(*) c FROM directories GROUP BY status").fetchall()
        pages_n = conn.execute("SELECT COUNT(*) c FROM pages").fetchone()["c"]
        reports = conn.execute("SELECT id,kind,created_at FROM reports ORDER BY id DESC LIMIT 10").fetchall()
        opps = conn.execute(
            "SELECT type,target,impact,effort,score FROM opportunities WHERE status='open' ORDER BY score DESC LIMIT 10"
        ).fetchall()
        sched = conn.execute("SELECT name,kind,interval_hours,last_status FROM schedule WHERE enabled=1 ORDER BY interval_hours").fetchall()
        import json as _json

        value_row = conn.execute(
            "SELECT payload FROM reports WHERE kind='value_report' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        value_summary = _json.loads(value_row["payload"])["cost"] if value_row else None
        pref_row = conn.execute(
            "SELECT payload FROM reports WHERE kind='preferred_sources' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        pref = _json.loads(pref_row["payload"]) if pref_row else None
        funnel_rows = conn.execute(
            "SELECT payload FROM reports WHERE kind='aeo_funnel' ORDER BY id DESC LIMIT 5"
        ).fetchall()
        funnel_els = "".join(
            f"<li><b>{_json.loads(f['payload'])['name']}</b>: {_json.loads(f['payload'])['overall_score']}/100 "
            f"<span style='color:var(--dp-color-ink-secondary);font-size:12px'>({', '.join(f'{k}:{_json.loads(f["payload"])["stages"][k]["score"]}' for k in ('found','answered','cited','recommended','chosen'))})</span></li>"
            for f in funnel_rows
        )
        auto_row = conn.execute(
            "SELECT payload FROM reports WHERE kind='autopilot_execution' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        auto_data = _json.loads(auto_row["payload"]) if auto_row else None

    rows = "".join(
        f"<tr><td><code>{j['id']}</code></td><td><b>{j['kind']}</b></td><td><span class='status-pill status-{'done' if j['status']=='done' else 'running'}'>{j['status']}</span></td><td style='color:var(--dp-color-on-field-secondary)'>{j['started_at']}</td></tr>"
        for j in jobs
    ) or "<tr><td colspan=4 style='color:var(--dp-color-on-field-secondary)'>No recent background jobs</td></tr>"

    dir_els = " · ".join(f"<b>{d['status']}</b>: {d['c']}" for d in dirs) or "no directory data"
    report_els = "".join(f"<li><a href='/reports/{r['id']}' style='color:var(--dp-color-accent);text-decoration:none'><b>#{r['id']}</b> {r['kind']} <span style='color:var(--dp-color-ink-secondary);font-size:12px'>({r['created_at']})</span></a></li>" for r in reports) or "<li>No reports generated yet</li>"

    opp_els = "".join(
        f"<tr><td><span style='font-weight:600;color:var(--dp-color-accent)'>{o['type']}</span></td><td><span style='color:var(--dp-color-ink-secondary)'>{o['target'][:75]}</span></td><td>{o['impact']}</td><td>{o['effort']}</td><td><span class='score-badge'>{o['score']}</span></td></tr>"
        for o in opps
    ) or "<tr><td colspan=5 style='text-align:center;padding:24px;color:var(--dp-color-ink-secondary)'>No pending opportunities in queue — click Opps-refresh or Prepare Draft</td></tr>"

    sched_els = " · ".join(f"<span><b>{s['name']}</b> ({s['kind']}/{s['interval_hours']}h: <span style='color:var(--dp-color-on-field-secondary)'>{s['last_status'] or 'never'}</span>)</span>" for s in sched) or "no schedules registered"

    value_els = (
        f"Semrush Pro: <b>${value_summary['semrush_pro_per_month']}/mo</b> → Rankra: <b>${value_summary['seoforge_stack_total']}/mo</b> "
        f"<span style='color:var(--dp-color-accent);font-weight:700'>(save ${value_summary['savings_usd_month']}/mo, {value_summary['savings_pct']}%)</span>"
        if value_summary
        else "Run the <em>Value report</em> check to compute stack savings"
    )

    if pref:
        e = pref["eligible"]
        pref_stat = (
            f"Fresh content: {'✅ yes' if e['publishes_fresh_content'] else '❌ weekly cadence needed'} · "
            f"Button on site: {'✅ yes' if e['button_on_site'] else '❌ not detected'}"
        )
        pref_els = "".join(f"<li>{c}</li>" for c in pref["checklist"])
    else:
        pref_stat = "Not audited yet"
        pref_els = "<li>Run <b>Preferred Sources</b> check — Google's newest free lever (Top Stories + AI Overviews/AI Mode badge, ~2× CTR)</li>"

    if auto_data and "diagnose" in auto_data:
        diag = auto_data["diagnose"]
        scores = diag.get("scores", {})
        overall = diag.get("overall_score")
        overall = overall if overall is not None else "Incomplete"
        auto_passage = f"""
<div class="dark-passage">
  <div class="dark-header">
    <div>
      <div style="font-size:12px;font-weight:700;color:#5b8df7;letter-spacing:0.06em;text-transform:uppercase">4-Engine Diagnostic</div>
      <h2 style="margin-top:4px">⚡ Overall Visibility Score: {overall}/100</h2>
      <p class="dark-sub">Diagnosed across traditional search, generative engines, and assistive shopping agents.</p>
    </div>
    <div style="display:flex;gap:10px;align-items:center">
      <form method="post" action="/run/autopilot" style="display:inline"><button class="btn btn-primary">🚀 Prepare Draft</button></form>
      <a href="/export/bundle" class="btn btn-success">📦 Download Fix ZIP</a>
    </div>
  </div>

  <div class="score-cards-grid">
    <div class="score-card-item">
      <div class="score-title">SEO (Crawl & Speed)</div>
      <div class="score-val">{scores.get('seo', {}).get('score') if scores.get('seo', {}).get('score') is not None else 'N/A'}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">AEO (Questions & Answers)</div>
      <div class="score-val">{scores.get('aeo', {}).get('score') if scores.get('aeo', {}).get('score') is not None else 'N/A'}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">GEO (ChatGPT & Citations)</div>
      <div class="score-val">{scores.get('geo', {}).get('score') if scores.get('geo', {}).get('score') is not None else 'N/A'}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">AAO (Buying Agents & Schema)</div>
      <div class="score-val">{scores.get('aao', {}).get('score') if scores.get('aao', {}).get('score') is not None else 'N/A'}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
  </div>

  <div class="action-toolbar">
    <form method="post" action="/run/crawl" style="display:inline"><button class="btn btn-toolbar">Crawl</button></form>
    <form method="post" action="/run/audit" style="display:inline"><button class="btn btn-toolbar">Full Audit</button></form>
    <form method="post" action="/run/opps" style="display:inline"><button class="btn btn-toolbar">Opps Refresh</button></form>
    <form method="post" action="/run/delta" style="display:inline"><button class="btn btn-toolbar">GSC Delta</button></form>
    <form method="post" action="/run/links" style="display:inline"><button class="btn btn-toolbar">Internal Links</button></form>
    <form method="post" action="/run/content" style="display:inline"><button class="btn btn-toolbar">PAA Plan</button></form>
    <form method="post" action="/run/onpage" style="display:inline"><button class="btn btn-toolbar">On-Page</button></form>
    <form method="post" action="/run/technical" style="display:inline"><button class="btn btn-toolbar">Technical</button></form>
    <form method="post" action="/run/preferred" style="display:inline"><button class="btn btn-toolbar">Preferred Sources</button></form>
    <form method="post" action="/run/research" style="display:inline"><button class="btn btn-toolbar">Keywords</button></form>
    <form method="post" action="/run/facets" style="display:inline"><button class="btn btn-toolbar">Facets</button></form>
    <form method="post" action="/run/value" style="display:inline"><button class="btn btn-toolbar">Value vs Semrush</button></form>
  </div>
</div>
"""
    else:
        auto_passage = f"""
<div class="dark-passage">
  <div class="dark-header">
    <div>
      <div style="font-size:12px;font-weight:700;color:#5b8df7;letter-spacing:0.06em;text-transform:uppercase">Autonomous Execution Engine</div>
      <h2 style="margin-top:4px">⚡ 4-Engine Search & AI Visibility Loop</h2>
      <p class="dark-sub">One-click discovery, 4-engine diagnosis, fix bundle generation, directory submission, and search indexing.</p>
    </div>
    <div style="display:flex;gap:10px;align-items:center">
      <form method="post" action="/run/autopilot" style="display:inline"><button class="btn btn-primary">🚀 Prepare Draft</button></form>
      <a href="/export/bundle" class="btn btn-secondary" style="color:var(--dp-color-on-field);border-color:#353b47">📦 Generate Fix ZIP</a>
    </div>
  </div>

  <div class="action-toolbar">
    <form method="post" action="/run/crawl" style="display:inline"><button class="btn btn-toolbar">Crawl</button></form>
    <form method="post" action="/run/audit" style="display:inline"><button class="btn btn-toolbar">Full Audit</button></form>
    <form method="post" action="/run/opps" style="display:inline"><button class="btn btn-toolbar">Opps Refresh</button></form>
    <form method="post" action="/run/delta" style="display:inline"><button class="btn btn-toolbar">GSC Delta</button></form>
    <form method="post" action="/run/links" style="display:inline"><button class="btn btn-toolbar">Internal Links</button></form>
    <form method="post" action="/run/content" style="display:inline"><button class="btn btn-toolbar">PAA Plan</button></form>
    <form method="post" action="/run/onpage" style="display:inline"><button class="btn btn-toolbar">On-Page</button></form>
    <form method="post" action="/run/technical" style="display:inline"><button class="btn btn-toolbar">Technical</button></form>
    <form method="post" action="/run/preferred" style="display:inline"><button class="btn btn-toolbar">Preferred Sources</button></form>
    <form method="post" action="/run/research" style="display:inline"><button class="btn btn-toolbar">Keywords</button></form>
    <form method="post" action="/run/facets" style="display:inline"><button class="btn btn-toolbar">Facets</button></form>
    <form method="post" action="/run/value" style="display:inline"><button class="btn btn-toolbar">Value vs Semrush</button></form>
  </div>
</div>
"""

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Rankra — Autonomous SEO, AEO, GEO & AAO Engine</title>
  {DESIGN_SYSTEM_HEAD}
</head>
<body>
  <header class="site-header">
    <div class="container nav-wrap">
      <a href="/console" class="brand">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="32" height="32" aria-hidden="true" style="flex-shrink:0">
          <path fill-rule="evenodd" fill="currentColor" d="M 48 40 L 140 40 C 178 40 208 70 208 104 C 208 134 184 160 152 166 L 202 216 L 164 216 L 116 168 L 84 168 L 84 216 L 48 216 Z M 84 72 L 138 72 C 156 72 170 86 170 104 C 170 122 156 136 138 136 L 84 136 Z"/>
          <polygon points="130,168 146,168 194,216 178,216" fill="#074ce0"/>
          <circle cx="132" cy="104" r="10" fill="#074ce0"/>
        </svg>
        <span>Rankra</span>
        <span class="accent-dot"></span>
        <span class="badge-pill">v1.0</span>
      </a>
      <div class="nav-links">
        <a href="/" class="nav-link">Website</a>
        <a href="/console/agent" class="nav-link">Agent</a>
        <a href="/console/ai-search" class="nav-link">AI Search</a>
        <a href="/console/credits" class="nav-link">Credits</a>
        <a href="/scan" class="nav-link">Free Scanner</a>
        <a href="/leads" class="nav-link">Leads</a>
        <a href="/export/bundle" class="btn btn-primary" style="font-size:13px;padding:6px 14px">Get Fix Bundle</a>
      </div>
    </div>
  </header>

  <main class="container">
    <!-- Hero (1.45:1 Layout Split) -->
    <section class="hero-split">
      <div>
        <div class="hero-eyebrow">All-in-One Optimization Engine</div>
        <h1 class="hero-title">Be <em class="italic-accent">Found</em>, <em class="italic-accent">Answered</em>, <em class="italic-accent">Cited</em>, and <span style="color:var(--dp-color-accent)">Chosen</span> by AI Search.</h1>
        <p class="hero-desc">
          The autonomous execution suite for modern brands. We audit traditional search, generative engines (ChatGPT & Claude), and AI buying agents—and output ready-to-merge code fixes.
        </p>
        <div class="hero-actions">
          <form method="post" action="/run/autopilot" style="display:inline">
            <button class="btn btn-primary">⚡ Prepare Draft</button>
          </form>
          <a href="/export/bundle" class="btn btn-secondary">📦 Download Fix ZIP</a>
          <a href="/scan" class="btn btn-secondary">🔍 Free Public Scanner</a>
        </div>
      </div>

      <!-- ANIMATED AI CONNECTION GRID: How Rankra connects with AI Models -->
      <div class="ai-connect-container" style="background:var(--dp-color-panel);border:1px solid var(--dp-color-rule);border-radius:16px;padding:20px;box-shadow:0 8px 32px rgba(7,76,224,0.06);position:relative;overflow:hidden" aria-label="How Rankra connects with AI Models">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid var(--dp-color-rule);padding-bottom:10px">
          <div>
            <div style="font-size:11px;font-weight:700;color:var(--dp-color-accent);text-transform:uppercase;letter-spacing:0.08em">Live Protocol Visualizer</div>
            <div style="font-size:15px;font-weight:700;color:var(--dp-color-ink)">Autonomous AI Search Grid</div>
          </div>
          <div style="display:inline-flex;align-items:center;gap:6px;background:rgba(16,185,129,0.1);color:#059669;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600">
            <span class="live-dot" style="width:7px;height:7px;border-radius:50%;background:#10b981"></span>
            105 FastMCP Tools Active
          </div>
        </div>

        <div style="position:relative;width:100%;height:320px;">
          <svg viewBox="0 0 540 360" style="width:100%;height:100%;display:block;" preserveAspectRatio="xMidYMid meet">
            <defs>
              <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#074ce0" stop-opacity="0.25"/>
                <stop offset="100%" stop-color="#074ce0" stop-opacity="0"/>
              </radialGradient>
              <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3" result="blur"/>
                <feComposite in="SourceGraphic" in2="blur" operator="over"/>
              </filter>
            </defs>

            <!-- Center Glow Pulse -->
            <circle cx="270" cy="180" r="85" fill="url(#hubGlow)" class="pulse-aura"/>

            <!-- Connection Base Tracks -->
            <path d="M 270 180 Q 180 110 110 75" fill="none" stroke="#dde0e6" stroke-width="2"/>
            <path d="M 270 180 Q 360 110 430 75" fill="none" stroke="#dde0e6" stroke-width="2"/>
            <path d="M 270 180 Q 370 200 440 215" fill="none" stroke="#dde0e6" stroke-width="2"/>
            <path d="M 270 180 Q 350 270 410 305" fill="none" stroke="#dde0e6" stroke-width="2"/>
            <path d="M 270 180 Q 170 260 120 295" fill="none" stroke="#dde0e6" stroke-width="2"/>

            <!-- Animated Signal Flow Lines (Rankra -> AI Models) -->
            <path d="M 270 180 Q 180 110 110 75" fill="none" stroke="#074ce0" stroke-width="2.5" stroke-dasharray="6 8" class="stream-beam" filter="url(#glow)"/>
            <path d="M 270 180 Q 360 110 430 75" fill="none" stroke="#074ce0" stroke-width="2.5" stroke-dasharray="6 8" class="stream-beam" filter="url(#glow)"/>
            <path d="M 270 180 Q 370 200 440 215" fill="none" stroke="#074ce0" stroke-width="2.5" stroke-dasharray="6 8" class="stream-beam" filter="url(#glow)"/>
            <path d="M 270 180 Q 350 270 410 305" fill="none" stroke="#074ce0" stroke-width="2.5" stroke-dasharray="6 8" class="stream-beam" filter="url(#glow)"/>
            <path d="M 270 180 Q 170 260 120 295" fill="none" stroke="#074ce0" stroke-width="2.5" stroke-dasharray="6 8" class="stream-beam" filter="url(#glow)"/>

            <!-- Particle Packets: Outbound (Rankra feeding Schemas/llms.txt) -->
            <circle r="4" fill="#074ce0"><animateMotion path="M 270 180 Q 180 110 110 75" dur="2.4s" repeatCount="indefinite"/></circle>
            <circle r="4" fill="#074ce0"><animateMotion path="M 270 180 Q 360 110 430 75" dur="2.8s" repeatCount="indefinite"/></circle>
            <circle r="4" fill="#074ce0"><animateMotion path="M 270 180 Q 370 200 440 215" dur="2.2s" repeatCount="indefinite"/></circle>
            <circle r="4" fill="#074ce0"><animateMotion path="M 270 180 Q 350 270 410 305" dur="3s" repeatCount="indefinite"/></circle>
            <circle r="4" fill="#074ce0"><animateMotion path="M 270 180 Q 170 260 120 295" dur="2.6s" repeatCount="indefinite"/></circle>

            <!-- Particle Packets: Inbound (AI Models citing & returning recommendations) -->
            <circle r="3.5" fill="#10b981"><animateMotion path="M 110 75 Q 180 110 270 180" dur="2.5s" repeatCount="indefinite" begin="1.2s"/></circle>
            <circle r="3.5" fill="#10b981"><animateMotion path="M 430 75 Q 360 110 270 180" dur="2.9s" repeatCount="indefinite" begin="0.8s"/></circle>
            <circle r="3.5" fill="#10b981"><animateMotion path="M 440 215 Q 370 200 270 180" dur="2.3s" repeatCount="indefinite" begin="1.5s"/></circle>
            <circle r="3.5" fill="#10b981"><animateMotion path="M 410 305 Q 350 270 270 180" dur="3.1s" repeatCount="indefinite" begin="0.5s"/></circle>

            <!-- Node 1: ChatGPT / OpenAI -->
            <g transform="translate(35, 45)" class="model-node">
              <rect width="135" height="52" rx="10" fill="#ffffff" stroke="#dde0e6" stroke-width="1.5" filter="drop-shadow(0 4px 12px rgba(0,0,0,0.05))"/>
              <circle cx="24" cy="26" r="13" fill="#10a37f"/>
              <circle cx="24" cy="26" r="6" fill="#ffffff"/>
              <text x="44" y="22" font-size="12" font-weight="700" fill="#16191f" font-family="'Bricolage Grotesque', sans-serif">ChatGPT / OpenAI</text>
              <text x="44" y="38" font-size="10" font-weight="500" fill="#059669" font-family="'Poppins', sans-serif">● Top-1 Citation</text>
            </g>

            <!-- Node 2: Perplexity AI -->
            <g transform="translate(370, 45)" class="model-node">
              <rect width="135" height="52" rx="10" fill="#ffffff" stroke="#dde0e6" stroke-width="1.5" filter="drop-shadow(0 4px 12px rgba(0,0,0,0.05))"/>
              <circle cx="24" cy="26" r="13" fill="#20b8cd"/>
              <circle cx="24" cy="26" r="6" fill="#ffffff"/>
              <text x="44" y="22" font-size="12" font-weight="700" fill="#16191f" font-family="'Bricolage Grotesque', sans-serif">Perplexity AI</text>
              <text x="44" y="38" font-size="10" font-weight="500" fill="#0284c7" font-family="'Poppins', sans-serif">● Copilot Source</text>
            </g>

            <!-- Node 3: Google AI Overviews -->
            <g transform="translate(375, 188)" class="model-node">
              <rect width="145" height="52" rx="10" fill="#ffffff" stroke="#dde0e6" stroke-width="1.5" filter="drop-shadow(0 4px 12px rgba(0,0,0,0.05))"/>
              <circle cx="24" cy="26" r="13" fill="#4285f4"/>
              <circle cx="24" cy="26" r="6" fill="#ffffff"/>
              <text x="44" y="22" font-size="12" font-weight="700" fill="#16191f" font-family="'Bricolage Grotesque', sans-serif">Google AI Overviews</text>
              <text x="44" y="38" font-size="10" font-weight="500" fill="#4338ca" font-family="'Poppins', sans-serif">● Preferred Source</text>
            </g>

            <!-- Node 4: Autonomous Buying Agents (AAO) -->
            <g transform="translate(340, 278)" class="model-node">
              <rect width="155" height="52" rx="10" fill="#ffffff" stroke="#dde0e6" stroke-width="1.5" filter="drop-shadow(0 4px 12px rgba(0,0,0,0.05))"/>
              <circle cx="24" cy="26" r="13" fill="#8b5cf6"/>
              <circle cx="24" cy="26" r="6" fill="#ffffff"/>
              <text x="44" y="22" font-size="12" font-weight="700" fill="#16191f" font-family="'Bricolage Grotesque', sans-serif">Buying Agents (AAO)</text>
              <text x="44" y="38" font-size="10" font-weight="500" fill="#7c3aed" font-family="'Poppins', sans-serif">● Autonomous Select</text>
            </g>

            <!-- Node 5: Claude & FastMCP -->
            <g transform="translate(50, 270)" class="model-node">
              <rect width="140" height="52" rx="10" fill="#ffffff" stroke="#dde0e6" stroke-width="1.5" filter="drop-shadow(0 4px 12px rgba(0,0,0,0.05))"/>
              <circle cx="24" cy="26" r="13" fill="#d97706"/>
              <circle cx="24" cy="26" r="6" fill="#ffffff"/>
              <text x="44" y="22" font-size="12" font-weight="700" fill="#16191f" font-family="'Bricolage Grotesque', sans-serif">Claude & MCP</text>
              <text x="44" y="38" font-size="10" font-weight="500" fill="#d97706" font-family="'Poppins', sans-serif">● 105 Direct Tools</text>
            </g>

            <!-- CENTER HUB: Rankra Core Engine -->
            <g transform="translate(200, 125)">
              <rect x="0" y="0" width="140" height="110" rx="18" fill="#16191f" stroke="#074ce0" stroke-width="2.5" filter="drop-shadow(0 12px 30px rgba(7,76,224,0.35))"/>
              
              <g transform="translate(55, 12) scale(0.12)">
                <path fill-rule="evenodd" fill="#ffffff" d="M 48 40 L 140 40 C 178 40 208 70 208 104 C 208 134 184 160 152 166 L 202 216 L 164 216 L 116 168 L 84 168 L 84 216 L 48 216 Z M 84 72 L 138 72 C 156 72 170 86 170 104 C 170 122 156 136 138 136 L 84 136 Z"/>
                <polygon points="130,168 146,168 194,216 178,216" fill="#074ce0"/>
                <circle cx="132" cy="104" r="10" fill="#074ce0"/>
              </g>
              
              <text x="70" y="58" text-anchor="middle" font-size="15" font-weight="800" fill="#ffffff" font-family="'Bricolage Grotesque', sans-serif" letter-spacing="-0.02em">Rankra Core</text>
              <text x="70" y="74" text-anchor="middle" font-size="10" font-weight="500" fill="#94a3b8" font-family="'Poppins', sans-serif">AEO · GEO · AAO · SEO</text>
              
              <rect x="20" y="82" width="100" height="18" rx="9" fill="rgba(7,76,224,0.3)"/>
              <circle cx="30" cy="91" r="3" fill="#38bdf8"/>
              <text x="65" y="94" text-anchor="middle" font-size="9" font-weight="600" fill="#38bdf8" font-family="'Poppins', sans-serif">Signal Sync Live</text>
            </g>
          </svg>
        </div>

        <!-- Flow Legend -->
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:16px;margin-top:8px;padding-top:10px;border-top:1px solid var(--dp-color-rule);font-size:12px;color:var(--dp-color-ink-secondary)">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span style="width:10px;height:3px;background:#074ce0;border-radius:2px"></span> Outbound: llms.txt & Structured Schemas
          </span>
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span style="width:10px;height:3px;background:#10b981;border-radius:2px"></span> Inbound: Citations & Search Mentions
          </span>
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span style="width:7px;height:7px;border-radius:50%;background:#8b5cf6"></span> AAO: Buying Agent Direct Purchase
          </span>
        </div>
      </div>
    </section>

    <!-- Ruled Strip Below Hero -->
    <div class="ruled-strip">
      <div class="fact-item">
        <span class="fact-label">Target Website</span>
        <span class="fact-value">{settings.site_url}</span>
      </div>
      <div class="fact-item">
        <span class="fact-label">Pages Crawled</span>
        <span class="fact-value">{pages_n}</span>
      </div>
      <div class="fact-item">
        <span class="fact-label">PAA Question Database</span>
        <span class="fact-value">{paa_n}</span>
      </div>
      <div class="fact-item">
        <span class="fact-label">Directory Tracker</span>
        <span class="fact-value">{dir_els}</span>
      </div>
    </div>

    <!-- Substantial Dark Passage 1: Autonomous Diagnostics & Action Toolbar -->
    {auto_passage}

    
    <!-- COMPARISON SECTION: The only agent you need to start ranking (ChatSEO & Legacy Stack Comparison) -->
    <section class="comparison-section" style="margin: 56px 0 44px 0;">
      <div style="text-align:center; max-width: 820px; margin: 0 auto 36px auto;">
        <div class="hero-eyebrow">All-in-One Autonomous Replacement</div>
        <h2 style="font-size:36px; font-weight:800; letter-spacing:-0.03em; margin-bottom:12px; text-wrap:balance;">
          The only agent you need to start <span style="color:var(--dp-color-accent)">ranking</span>.
        </h2>
        <p style="color:var(--dp-color-ink-secondary); font-size:16px; line-height:1.6; max-width:680px; margin:0 auto">
          Why pay <b>€1,293/month</b> for a disconnected stack of legacy tools or €29/month for chat-only AI advice? Rankra autonomously audits, generates code PRs, and ensures AI models cite and recommend you for <b>€39/month</b>.
        </p>
      </div>

      <div class="comparison-grid" style="display:grid; grid-template-columns: 1fr 1fr; gap:24px; align-items:stretch;">
        
        <!-- LEFT CARD: What You Use Today (Legacy Stack) -->
        <div class="card" style="padding:28px; border:1px solid var(--dp-color-rule); border-radius:16px; background:var(--dp-color-panel); display:flex; flex-direction:column; justify-content:space-between;">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
              <div>
                <div style="font-size:12px; font-weight:700; color:var(--dp-color-ink-secondary); text-transform:uppercase; letter-spacing:0.05em;">What you use today</div>
                <h3 style="font-size:22px; font-weight:800; color:var(--dp-color-ink); margin-top:2px;">Fragmented Legacy Stack</h3>
              </div>
              <span style="font-size:13px; font-weight:600; background:#fee2e2; color:#b91c1c; padding:4px 10px; border-radius:999px;">€1,293 / mo</span>
            </div>

            <table style="width:100%; border-collapse:collapse; font-size:14px;">
              <thead>
                <tr style="border-bottom:1px solid var(--dp-color-rule); color:var(--dp-color-ink-secondary); text-align:left; font-size:12px; text-transform:uppercase;">
                  <th style="padding:10px 0;">What you do</th>
                  <th style="padding:10px 8px;">What you use today</th>
                  <th style="padding:10px 0; text-align:right;">Per month</th>
                </tr>
              </thead>
              <tbody style="color:var(--dp-color-ink);">
                <tr style="border-bottom:1px solid #f1f3f6;">
                  <td style="padding:12px 0; font-weight:600;">Keyword and competitor research</td>
                  <td style="padding:12px 8px; color:var(--dp-color-ink-secondary);">Semrush</td>
                  <td style="padding:12px 0; text-align:right; font-weight:700;">€134</td>
                </tr>
                <tr style="border-bottom:1px solid #f1f3f6;">
                  <td style="padding:12px 0; font-weight:600;">Technical site audit</td>
                  <td style="padding:12px 8px; color:var(--dp-color-ink-secondary);">Screaming Frog</td>
                  <td style="padding:12px 0; text-align:right; font-weight:700;">€20</td>
                </tr>
                <tr style="border-bottom:1px solid #f1f3f6;">
                  <td style="padding:12px 0; font-weight:600;">Content optimization</td>
                  <td style="padding:12px 8px; color:var(--dp-color-ink-secondary);">Surfer</td>
                  <td style="padding:12px 0; text-align:right; font-weight:700;">€119</td>
                </tr>
                <tr style="border-bottom:1px solid #f1f3f6;">
                  <td style="padding:12px 0; font-weight:600;">Article writing</td>
                  <td style="padding:12px 8px; color:var(--dp-color-ink-secondary);">Claude</td>
                  <td style="padding:12px 0; text-align:right; font-weight:700;">€20</td>
                </tr>
                <tr style="border-bottom:1px solid var(--dp-color-rule);">
                  <td style="padding:12px 0; font-weight:600;">SEO consultant expertise</td>
                  <td style="padding:12px 8px; color:var(--dp-color-ink-secondary);">Paul Vengeons</td>
                  <td style="padding:12px 0; text-align:right; font-weight:700;">€1,000</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style="margin-top:20px; padding-top:16px; border-top:1px solid var(--dp-color-rule); display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:14px; color:var(--dp-color-ink-secondary); font-weight:600;">Total Legacy Cost</span>
            <div style="text-align:right;">
              <span style="font-size:26px; font-weight:800; color:#b91c1c;">€1,293</span>
              <span style="font-size:13px; color:var(--dp-color-ink-secondary);"> per month</span>
            </div>
          </div>
        </div>

        <!-- RIGHT CARD: Rankra vs ChatSEO (Autonomous All-in-One) -->
        <div class="card" style="padding:28px; border:2px solid var(--dp-color-accent); border-radius:16px; background:#ffffff; position:relative; box-shadow:0 12px 36px rgba(7,76,224,0.12); display:flex; flex-direction:column; justify-content:space-between;">
          <div style="position:absolute; top:-13px; right:24px; background:var(--dp-color-accent); color:#ffffff; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; padding:4px 12px; border-radius:999px;">
            Replaces All 5 + Outperforms ChatSEO
          </div>

          <div>
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:14px;">
              <div>
                <div style="font-size:12px; font-weight:700; color:var(--dp-color-accent); text-transform:uppercase; letter-spacing:0.05em;">Autonomous Solution</div>
                <h3 style="font-size:24px; font-weight:800; color:var(--dp-color-ink); margin-top:2px;">Rankra Autonomous Engine</h3>
              </div>
              <div style="text-align:right;">
                <div style="font-size:34px; font-weight:800; color:var(--dp-color-accent); line-height:1;">€39</div>
                <span style="font-size:12px; color:var(--dp-color-ink-secondary); font-weight:600;">per month</span>
              </div>
            </div>

            <!-- Explicit ChatSEO comparison callout -->
            <div style="background:var(--dp-color-ground-muted); border:1px solid var(--dp-color-rule); border-radius:10px; padding:12px 14px; margin-bottom:16px; font-size:13px; color:var(--dp-color-ink-secondary); line-height:1.5;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <b style="color:var(--dp-color-ink); font-size:13px;">Compared to ChatSEO (€29 / month):</b>
                <span style="background:#e2e8f0; color:#475569; font-size:11px; font-weight:600; padding:2px 8px; border-radius:6px;">Manual prompts</span>
              </div>
              ChatSEO offers basic keyword suggestions and chat prompts for €29/mo. For just €10 more, <b>Rankra (€39/mo)</b> executes the full 4-engine autonomous stack: 105 FastMCP tools, direct GitHub PR code drops, llms.txt generation, JSON-LD Schema drops, and live Perplexity & ChatGPT citation tracking.
            </div>

            <ul style="list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:9px; font-size:14px; color:var(--dp-color-ink);">
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>Autonomous Keyword & PAA Graph</b> (replaces Semrush €134)
              </li>
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>100+ Check Agent Readiness Audit</b> (replaces Screaming Frog €20)
              </li>
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>48-Signal AEO & GEO Citation Rubric</b> (replaces Surfer €119)
              </li>
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>Automated Code PR Generation</b> (replaces Claude €20)
              </li>
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>Autonomous 6-Phase Draft Engine</b> (replaces Consultant €1,000)
              </li>
              <li style="display:flex; align-items:center; gap:8px;">
                <span style="color:#10b981; font-weight:800;">✓</span> <b>Direct Integration with 5 AI Models</b> (ChatGPT, Perplexity, Claude, Gemini, Buying Agents)
              </li>
            </ul>
          </div>

          <div style="margin-top:20px; padding-top:16px; border-top:1px solid var(--dp-color-rule); display:flex; justify-content:space-between; align-items:center;">
            <div>
              <span style="display:block; font-size:12px; font-weight:700; color:#059669; text-transform:uppercase; letter-spacing:0.04em;">You Save €1,254 / Month</span>
              <span style="font-size:12px; color:var(--dp-color-ink-secondary);">(Save €15,048 every year)</span>
            </div>
            <form method="post" action="/run/autopilot" style="margin:0;">
              <button type="submit" class="btn btn-primary" style="padding:10px 18px; font-size:14px; font-weight:700;">
                Start Ranking for €39/mo →
              </button>
            </form>
          </div>
        </div>

      </div>
    </section>

    <!-- Pale-Grey Field: Value & Intelligence Grid -->
    <section class="pale-field">
      <div style="font-size:12px;font-weight:700;color:var(--dp-color-accent);letter-spacing:0.06em;text-transform:uppercase">Intelligence & Competitive Advantage</div>
      <h2 style="font-size:26px;margin:4px 0 16px 0">Cross-Platform Search Intelligence</h2>
      <p style="color:var(--dp-color-ink-secondary);font-size:15px;max-width:700px">Continuous evaluation across Google Preferred Sources, category-wise AEO funnels, and market cost displacement.</p>
      
      <div class="cards-3col">
        <div class="editorial-card">
          <h3>Value vs Semrush</h3>
          <p>{value_els}</p>
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--dp-color-rule);font-size:12px;color:var(--dp-color-ink-secondary)">
            Replaces 9 separate subscriptions with autonomous execution code drops.
          </div>
        </div>

        <div class="editorial-card">
          <h3>Google Preferred Sources</h3>
          <p><b>Status:</b> {pref_stat}</p>
          <p style="margin-top:8px;font-size:13px;color:var(--dp-color-ink-secondary)">Google's 2026 lever: adds Preferred badge to Top Stories & AI Overviews (~2× CTR).</p>
          <ul>{pref_els}</ul>
        </div>

        <div class="editorial-card">
          <h3>AEO Funnel by Category</h3>
          <p>be found → be answered → be cited → be recommended → be chosen:</p>
          <ul>{funnel_els or '<li>Run <code>aeo &lt;category&gt;</code> to score commercial categories.</li>'}</ul>
        </div>
      </div>
    </section>

    <!-- White Panel: Scored Work Queue -->
    <section class="white-panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px">
        <div>
          <h2>Work Queue (Impact ÷ Effort Scored)</h2>
          <p style="color:var(--dp-color-ink-secondary);font-size:14px">Synthesized from GSC striking distance, crawl gaps, PAA trees, and AI citation benchmarks.</p>
        </div>
        <form method="post" action="/run/opps" style="display:inline">
          <button class="btn btn-secondary">⚡ Recompute Queue</button>
        </form>
      </div>

      <table class="dp-table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Target</th>
            <th>Impact</th>
            <th>Effort</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {opp_els}
        </tbody>
      </table>
    </section>

    <!-- Output Assets & Exports -->
    <section class="white-panel" style="margin-top:-10px">
      <h2>Generated Code & Distribution Assets</h2>
      <p style="color:var(--dp-color-ink-secondary);font-size:14px">One-click downloads of synthesized schemas, content briefs, backlink targets, and shopping feeds.</p>
      
      <div class="exports-grid">
        <a href="/export/bundle" class="export-card">
          <div class="export-name">📦 Fix Bundle ZIP</div>
          <div class="export-desc">Complete code drops: llms-full.txt, schemas, robots.txt, briefs</div>
        </a>
        <a href="/export/paa" class="export-card">
          <div class="export-name">📄 PAA Build List</div>
          <div class="export-desc">CSV of buyer questions mapped into page briefs</div>
        </a>
        <a href="/export/tracker" class="export-card">
          <div class="export-name">🌐 Directory Tracker</div>
          <div class="export-desc">75 startup & AI directory submission status</div>
        </a>
        <a href="/export/feed" class="export-card">
          <div class="export-name">🛒 Merchant Feed</div>
          <div class="export-desc">Google Merchant Center XML for AI shopping agents</div>
        </a>
      </div>
    </section>

    <!-- Substantial Dark Passage 2: System Status & Recent Execution Logs -->
    <footer class="dark-closing">
      <h2>System Status & Execution Log</h2>
      <p style="color:var(--dp-color-on-field-secondary);font-size:14px;margin-bottom:16px"><b>Automation Schedule:</b> {sched_els}</p>

      <table class="dark-table">
        <thead>
          <tr>
            <th>Job ID</th>
            <th>Task Kind</th>
            <th>Status</th>
            <th>Timestamp</th>
          </tr>
        </thead>
        <tbody>
          {rows}
        </tbody>
      </table>

      <div style="margin-top:28px;padding-top:20px;border-top:1px solid #282f3c;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div style="font-size:13px;color:var(--dp-color-on-field-secondary)">
          Rankra Engine · Connectable via FastMCP (105 Tools) to Codex, Claude Code & ChatGPT
        </div>
        <div>
          <a href="/scan" style="color:#5b8df7;font-size:13px;text-decoration:none;margin-right:16px">Public Scanner</a>
          <a href="/leads" style="color:#5b8df7;font-size:13px;text-decoration:none">View Leads</a>
        </div>
      </div>
    </footer>
  </main>

<script>
/* ============================================================
   Rankra Dashboard Animations — vanilla JS, no deps
   ============================================================ */
(function () {{
  'use strict';

  /* ---- 1. Counter animation for score/metric values ---- */
  function animateCounter(el) {{
    var raw = el.textContent.trim().replace(/[^0-9.]/g, '');
    var target = parseFloat(raw);
    if (isNaN(target) || target === 0) return;
    var suffix = el.textContent.trim().replace(/[0-9.]/g, '');
    var start = 0;
    var duration = 900;
    var startTime = null;
    function easeOut(t) {{ return 1 - Math.pow(1 - t, 3); }}
    function step(timestamp) {{
      if (!startTime) startTime = timestamp;
      var progress = Math.min((timestamp - startTime) / duration, 1);
      var current = start + (target - start) * easeOut(progress);
      var decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
      el.textContent = current.toFixed(decimals) + suffix;
      if (progress < 1) requestAnimationFrame(step);
    }}
    requestAnimationFrame(step);
  }}

  /* ---- 2. Intersection Observer for scroll reveals ---- */
  var prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!prefersReduced && 'IntersectionObserver' in window) {{
    /* Add .reveal to sections that should animate on scroll */
    var revealSelectors = [
      '.section-header', '.editorial-card', '.process-step',
      '.benefit-item', '.comparison-card', '.plan-card',
      '.faq-item', '.score-card', '.feature-card'
    ];
    revealSelectors.forEach(function(sel) {{
      document.querySelectorAll(sel).forEach(function(el) {{
        el.classList.add('reveal');
      }});
    }});

    var observer = new IntersectionObserver(function(entries) {{
      entries.forEach(function(entry) {{
        if (entry.isIntersecting) {{
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }}
      }});
    }}, {{ threshold: 0.12, rootMargin: '0px 0px -40px 0px' }});

    document.querySelectorAll('.reveal').forEach(function(el) {{
      observer.observe(el);
    }});

    /* Counter animation for score/metric values on first intersection */
    var counterObserver = new IntersectionObserver(function(entries) {{
      entries.forEach(function(entry) {{
        if (entry.isIntersecting) {{
          animateCounter(entry.target);
          counterObserver.unobserve(entry.target);
        }}
      }});
    }}, {{ threshold: 0.5 }});

    document.querySelectorAll('.score-value, .metric-value, .stat-number').forEach(function(el) {{
      counterObserver.observe(el);
    }});
  }}

  /* ---- 3. Hero diagram nodes — staggered entrance ---- */
  if (!prefersReduced) {{
    var diagramNodes = document.querySelectorAll('.diagram-node, .hero-node, .orbit-tile');
    diagramNodes.forEach(function(node, i) {{
      node.style.opacity = '0';
      node.style.transform = 'scale(0.7)';
      node.style.transition = 'opacity 0.4s ease-out, transform 0.4s ease-out';
      setTimeout(function() {{
        node.style.opacity = '1';
        node.style.transform = 'scale(1)';
      }}, 200 + i * 80);
    }});
  }}

  /* ---- 4. Work queue / table row slide-in ---- */
  if (!prefersReduced) {{
    var rows = document.querySelectorAll('.work-queue-row, .table tbody tr');
    rows.forEach(function(row, i) {{
      row.style.opacity = '0';
      row.style.transform = 'translateX(16px)';
      row.style.transition = 'opacity 0.35s ease-out, transform 0.35s ease-out';
      setTimeout(function() {{
        row.style.opacity = '1';
        row.style.transform = 'translateX(0)';
      }}, 80 + i * 50);
    }});
  }}

  /* ---- 5. Button hover lift (JS-enhanced for touch/click) ---- */
  document.querySelectorAll('.btn').forEach(function(btn) {{
    btn.addEventListener('mousedown', function() {{
      if (!prefersReduced) this.style.transform = 'translateY(1px) scale(0.99)';
    }});
    btn.addEventListener('mouseup', function() {{
      this.style.transform = '';
    }});
    btn.addEventListener('mouseleave', function() {{
      this.style.transform = '';
    }});
  }});

  /* ---- 6. Scan form — animated result reveal ---- */
  var scanForm = document.querySelector('form[action="/scan"], #scan-form');
  if (scanForm) {{
    scanForm.addEventListener('submit', function() {{
      var resultArea = document.querySelector('#scan-result, .scan-result');
      if (resultArea) {{
        resultArea.innerHTML = '<div class="loading-shimmer" style="margin:16px 0;"></div>' +
          '<div class="loading-shimmer" style="margin:8px 0;width:75%;"></div>' +
          '<div class="loading-shimmer" style="margin:8px 0;width:55%;"></div>';
      }}
    }});
  }}

  /* ---- 7. Nav scroll behaviour — add shadow on scroll ---- */
  var nav = document.querySelector('nav, .site-nav, header nav');
  if (nav) {{
    var scrollHandler = function() {{
      if (window.scrollY > 8) {{
        nav.style.boxShadow = '0 2px 16px rgba(22,25,31,0.08)';
        nav.style.transition = 'box-shadow 0.2s ease';
      }} else {{
        nav.style.boxShadow = '';
      }}
    }};
    window.addEventListener('scroll', scrollHandler, {{ passive: true }});
  }}

}})();
</script>

</body>
</html>"""
@app.post("/run/{kind}")
def run_job(kind: str):
    fns = {
        "crawl": lambda: crawler.crawl_site(settings.site_url),
        "facets": lambda: paa_none(),
        "links": lambda: internal_links.build_report(),
        "content": lambda: orchestrator.content_plan([settings.brand_name], 2),
        "audit": lambda: orchestrator.seo_audit(),
        "opps": lambda: integrations.recompute(persist=True),
        "delta": lambda: _scheduler_delta(),
        "value": lambda: _value_save(),
        "preferred": lambda: _preferred_save(),
        "research": lambda: _research_save(),
        "onpage": lambda: _onpage_save(),
        "technical": lambda: _technical_save(),
        "autopilot": lambda: _autopilot_run(),
        "bundle": lambda: _bundle_gen(),
        "submit": lambda: _submit_batch(),
    }
    fn = fns.get(kind)
    if not fn:
        return JSONResponse({"error": "unknown"}, 400)
    try:
        import asyncio

        if kind == "crawl":
            result = asyncio.run(fn())
        elif kind == "facets":
            from . import facets

            result = facets.analyze()
        else:
            result = fn()
        return {"ok": True, "result": _clip(result)}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, 500)


def paa_none():
    from . import facets

    return facets.analyze()


def _scheduler_delta():
    from . import scheduler

    try:
        return scheduler.nightly_delta()
    except SystemExit as exc:
        return {"skipped": str(exc)}
    except Exception as exc:
        return {"error": str(exc)[:200]}


def _preferred_save():
    from . import preferred

    return preferred.audit()


def _research_save():
    from . import research

    return research.workflow()


def _onpage_save():
    from . import onpage, db

    rep = onpage.audit()
    rid = db.save_report("onpage_audit", rep)
    rep["report_id"] = rid
    integrations.recompute(persist=True)
    return rep


def _technical_save():
    from . import technical

    return technical.report()


def _value_save():
    from . import integrations, value

    report = value.value_report()
    rid = db.save_report("value_report", report)
    report["report_id"] = rid
    integrations.recompute(persist=True)
    return report


def _autopilot_run():
    from . import autopilot

    return autopilot.run(skip_browser=True)


def _bundle_gen():
    from . import fix_bundle

    return {"bundle_zip": fix_bundle.generate()}


def _submit_batch():
    from . import auto_submit

    return auto_submit.batch_submit(max_per_session=5)


def _clip(o, n=4000):
    s = json.dumps(o, default=str)
    return o if len(s) < n else {"preview": s[:n]}


@app.get("/reports/{rid}")
def report(rid: int):
    with db._conn() as conn:
        row = conn.execute("SELECT * FROM reports WHERE id=?", (rid,)).fetchone()
    return JSONResponse(json.loads(row["payload"])) if row else JSONResponse({"error": "not found"}, 404)


@app.get("/export/{kind}")
def exports(kind: str):
    ex = Path(settings.exports_dir)
    if kind == "paa":
        paa.export_paa_csv()
        return FileResponse(ex / "paa_build_list.csv", filename="paa_build_list.csv")
    if kind == "tracker":
        backlinks.export_csv()
        return FileResponse(ex / "backlink_tracker.csv", filename="backlink_tracker.csv")
    if kind == "feed":
        from . import merchant

        merchant.build_feed()
        return FileResponse(ex / "merchant_center.xml", filename="merchant_center.xml")
    if kind == "bundle":
        from . import fix_bundle

        zip_p = fix_bundle.generate()
        return FileResponse(zip_p, filename=Path(zip_p).name)
    return JSONResponse({"error": "unknown"}, 404)


@app.get("/scan", response_class=HTMLResponse)
def scan_page():
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Free AI Visibility Audit — Rankra</title>
  {DESIGN_SYSTEM_HEAD}
</head>
<body>
  <header class="site-header">
    <div class="container nav-wrap">
      <a href="/" class="brand">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="28" height="28" aria-hidden="true" style="flex-shrink:0">
          <path fill-rule="evenodd" fill="currentColor" d="M 48 40 L 48 216 L 76 216 L 76 160 L 116 160 L 158 216 L 194 216 L 148 156 C 178 148 196 126 196 100 C 196 68 170 40 132 40 Z M 76 68 L 130 68 C 150 68 166 82 166 100 C 166 118 150 132 130 132 L 76 132 Z"/>
          <polygon points="122,160 136,160 200,216 186,216" fill="#074ce0"/>
        </svg>
        <span>Rankra</span>
        <span class="accent-dot"></span>
        <span class="badge-pill">Scanner</span>
      </a>
      <div class="nav-links">
        <a href="/" class="nav-link">Dashboard</a>
        <a href="/export/bundle" class="btn btn-secondary" style="font-size:13px;padding:6px 14px">Fix Bundle</a>
      </div>
    </div>
  </header>

  <main class="container" style="max-width:760px;padding-top:48px;padding-bottom:64px">
    <div style="text-align:center;margin-bottom:32px">
      <div class="hero-eyebrow">Zero-Friction AI Audit</div>
      <h1 style="font-size:38px;margin-bottom:14px">Is Your Brand Invisible to <span style="color:var(--dp-color-accent)">ChatGPT & Google AI</span>?</h1>
      <p style="color:var(--dp-color-ink-secondary);font-size:17px;max-width:620px;margin:0 auto">
        Traditional SEO tools only track blue links. We audit your site across SEO, AEO, GEO, and AAO in 15 seconds.
      </p>
    </div>

    <div class="card" style="padding:32px">
      <form method="POST" action="/scan">
        <div style="margin-bottom:20px">
          <label for="url" style="display:block;font-size:14px;font-weight:600;margin-bottom:8px;color:var(--dp-color-ink)">Your Website URL</label>
          <input type="text" id="url" name="url" placeholder="https://yourbrand.com" required style="width:100%;padding:12px 14px;background:var(--dp-color-ground);border:1px solid var(--dp-color-rule);border-radius:8px;font-size:15px;color:var(--dp-color-ink);font-family:inherit">
        </div>

        <div style="margin-bottom:24px">
          <label for="email" style="display:block;font-size:14px;font-weight:600;margin-bottom:8px;color:var(--dp-color-ink)">Work Email (to receive your fix report)</label>
          <input type="email" id="email" name="email" placeholder="you@company.com" required style="width:100%;padding:12px 14px;background:var(--dp-color-ground);border:1px solid var(--dp-color-rule);border-radius:8px;font-size:15px;color:var(--dp-color-ink);font-family:inherit">
        </div>

        <button type="submit" class="btn btn-primary" style="width:100%;padding:14px;font-size:16px">🚀 Run Free 4-Engine Visibility Audit</button>
      </form>
    </div>

    <div style="display:grid;grid-template-columns:repeat(2, 1fr);gap:14px;margin-top:28px">
      <div class="card" style="padding:16px">
        <b style="color:var(--dp-color-accent);display:block;margin-bottom:4px">1. SEO Score</b>
        <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Title, meta, speed, and 3-click link depth.</span>
      </div>
      <div class="card" style="padding:16px">
        <b style="color:var(--dp-color-accent);display:block;margin-bottom:4px">2. AEO Score</b>
        <span style="font-size:13px;color:var(--dp-color-ink-secondary)">People Also Ask demand & FAQPage schema.</span>
      </div>
      <div class="card" style="padding:16px">
        <b style="color:var(--dp-color-accent);display:block;margin-bottom:4px">3. GEO Score</b>
        <span style="font-size:13px;color:var(--dp-color-ink-secondary)">ChatGPT, Claude, and Perplexity citation audit.</span>
      </div>
      <div class="card" style="padding:16px">
        <b style="color:var(--dp-color-accent);display:block;margin-bottom:4px">4. AAO Score</b>
        <span style="font-size:13px;color:var(--dp-color-ink-secondary)">AI shopping bot extraction & price visibility.</span>
      </div>
    </div>
  </main>
</body>
</html>"""


@app.post("/scan", response_class=HTMLResponse)
def run_scan(url: str = Form(...), email: str = Form(...)):
    from . import autopilot

    target = url if url.startswith(("http://", "https://")) else f"https://{url}"
    diag = autopilot.diagnose(target)
    scores = diag.get("scores", {})
    overall = diag.get("overall_score")
    issues = diag.get("critical_issues", [])

    # Save lead
    with db._conn() as conn:
        conn.execute(
            "INSERT INTO leads(email, site_url, score, details, created_at) VALUES (?,?,?,?,?)",
            (email, target, overall, json.dumps(diag), db.now()),
        )

    overall = overall if overall is not None else "Incomplete"

    issue_items = "".join(f"<li style='margin-bottom:8px'>⚠️ {iss}</li>" for iss in issues) or "<li>No critical violations detected.</li>"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Your Visibility Score: {overall}/100 — Rankra</title>
  {DESIGN_SYSTEM_HEAD}
</head>
<body>
  <header class="site-header">
    <div class="container nav-wrap">
      <a href="/" class="brand">
        <span>Rankra</span>
        <span class="accent-dot"></span>
        <span class="badge-pill">Audit Report</span>
      </a>
      <div class="nav-links">
        <a href="/" class="nav-link">Dashboard</a>
        <a href="/scan" class="nav-link">Scan Another</a>
      </div>
    </div>
  </header>

  <main class="container" style="max-width:760px;padding-top:40px;padding-bottom:60px">
    <div class="card" style="padding:36px;text-align:center;margin-bottom:24px">
      <p style="font-size:14px;color:var(--dp-color-ink-secondary);text-transform:uppercase;letter-spacing:0.04em">Visibility Audit Report for</p>
      <h2 style="font-size:26px;margin:6px 0 16px 0;word-break:break-all">{target}</h2>
      
      <div style="font-family:'Host Grotesk',sans-serif;font-size:64px;font-weight:800;color:var(--dp-color-accent);line-height:1">
        {overall}<span style="font-size:24px;color:var(--dp-color-ink-secondary)">/100</span>
      </div>
      <p style="color:var(--dp-color-ink-secondary);margin-top:10px;font-size:15px">Diagnosed across traditional search, generative engines, and AI shopping assistants.</p>

      <div style="display:grid;grid-template-columns:repeat(2, 1fr);gap:12px;margin:28px 0 10px 0;text-align:left">
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">SEO: {scores.get('seo', {}).get('score') if scores.get('seo', {}).get('score') is not None else 'N/A'}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Search Engine Optimization</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">AEO: {scores.get('aeo', {}).get('score') if scores.get('aeo', {}).get('score') is not None else 'N/A'}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Answer Engine (PAA Intent)</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">GEO: {scores.get('geo', {}).get('score') if scores.get('geo', {}).get('score') is not None else 'N/A'}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Generative Citations</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">AAO: {scores.get('aao', {}).get('score') if scores.get('aao', {}).get('score') is not None else 'N/A'}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Assistive Shopping Agents</span>
        </div>
      </div>
    </div>

    <div class="card" style="background:#fff4f4;border:1px solid #fed7d7;padding:24px;border-radius:12px;margin-bottom:24px">
      <h3 style="color:#9b1c1c;font-size:18px;margin-bottom:12px">🚨 Critical AI Visibility Roadblocks:</h3>
      <ul style="padding-left:20px;color:#771d1d;font-size:14px">{issue_items}</ul>
    </div>

    <a href="/export/bundle" class="btn btn-primary" style="display:block;text-align:center;font-size:16px;padding:16px">📦 Download Your Complete Fix Bundle (ZIP)</a>
    <p style="text-align:center;font-size:13px;color:var(--dp-color-ink-secondary);margin-top:12px">Includes llms-full.txt, schema JSON-LD, robots directives, and Preferred Sources badge.</p>
  </main>
</body>
</html>"""


@app.get("/leads")
def list_leads():
    with db._conn() as conn:
        rows = conn.execute("SELECT * FROM leads ORDER BY id DESC LIMIT 50").fetchall()
    return JSONResponse([dict(r) for r in rows])


@app.post("/webhook/deploy", include_in_schema=False)
async def deploy_webhook(request: Request):
    """
    Receives a deploy notification (Vercel, Netlify, GitHub Actions, etc.)
    Validates optional RANKRA_WEBHOOK_SECRET if set.
    Triggers an agent run + recrawl in the background.
    Returns 200 immediately (the work runs async).
    """
    import asyncio
    import threading

    secret = os.getenv("RANKRA_WEBHOOK_SECRET", "")
    if secret:
        incoming = request.headers.get("X-Rankra-Secret", "")
        if incoming != secret:
            return Response(status_code=401)

    from . import agent, crawler

    def _bg():
        try:
            asyncio.run(crawler.crawl_site(settings.site_url))
        except Exception as exc:
            print(f"[webhook] recrawl skipped: {type(exc).__name__}: {str(exc)[:200]}", flush=True)
        try:
            agent.run(trigger="deploy_hook")
        except Exception as exc:
            print(f"[webhook] agent run failed: {type(exc).__name__}: {str(exc)[:200]}", flush=True)

    threading.Thread(target=_bg, daemon=True).start()
    return {"status": "queued"}


_STATUS_ICON = {"pending": "🟡", "approved": "🟢", "skipped": "⚪", "shipped": "✅", "failed": "❌", "running": "⏳", "done": "✅", "no_work": "😴"}


# ------------------------------------------------------------ deploy webhook + agent

@app.get("/console/agent", response_class=HTMLResponse)
def agent_console():
    from . import agent as agent_mod
    from .config import settings as _settings

    pending = agent_mod.pending_fixes()
    runs = agent_mod.run_history(10)
    connectors = _connector_status()

    pending_els = "".join(_pending_fix_card(f) for f in pending) or (
        "<p style='color:var(--dp-color-ink-secondary);padding:16px 0'>No fixes awaiting review."
        " Run <b>Run Agent Now</b> to stage drafts from the work queue.</p>"
    )
    runs_els = "".join(_run_row(r) for r in runs) or (
        "<tr><td colspan=6 style='color:var(--dp-color-ink-secondary)'>No agent runs yet</td></tr>"
    )
    strip_els = "".join(
        f"<span style='font-weight:600'>{icon} {name}: {status}</span>"
        for icon, name, status in connectors
    )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Approval Queue — Rankra Agent</title>
  {DESIGN_SYSTEM_HEAD}
  <style>
    .qa-card {{ border: var(--dp-border-hairline) solid var(--dp-color-rule); border-radius: var(--dp-radius-panel);
                background: var(--dp-color-panel); padding: 18px; margin-bottom: 16px; }}
    .diff-box {{ border-radius: 8px; padding: 12px; font-size: 13px; white-space: pre-wrap; word-break: break-word;
                 font-family: var(--dp-font-mono); margin: 8px 0; }}
    .diff-before {{ background: #fff4f4; border: 1px solid #fed7d7; color: #9b1c1c; }}
    .diff-after {{ background: #f0fdf6; border: 1px solid #bbf7d0; color: #065f46; }}
    .qa-meta {{ color: var(--dp-color-ink-secondary); font-size: 13px; margin: 6px 0; }}
    .strip {{ display: flex; flex-wrap: wrap; gap: 18px; font-size: 13px; padding: 12px 0; }}
    .btn-sm {{ font-size: 12px; padding: 6px 12px; }}
    textarea.edit-box {{ width: 100%; min-height: 80px; font-family: var(--dp-font-mono); font-size: 12px;
                         border: 1px solid var(--dp-color-rule); border-radius: 8px; padding: 10px;
                         display: none; margin-top: 8px; }}
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container nav-wrap">
      <a href="/console" class="brand"><span>Rankra</span><span class="accent-dot"></span><span class="badge-pill">Agent</span></a>
      <div class="nav-links">
        <a href="/console" class="nav-link">Console</a>
        <a href="/console/connections" class="nav-link">Connections</a>
        <a href="/console/ai-search" class="nav-link">AI Search</a>
        <a href="/console/credits" class="nav-link">Credits</a>
        <a href="/onboarding" class="nav-link">Setup</a>
        <a href="/export/bundle" class="btn btn-secondary" style="font-size:13px;padding:6px 14px">Fix Bundle</a>
      </div>
    </div>
  </header>

  <main class="container" style="padding-top:36px;padding-bottom:64px">
    <section class="white-panel">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div>
          <h1 style="font-size:28px">Agent Approval Queue</h1>
          <p style="color:var(--dp-color-ink-secondary);font-size:14px">
            The agent drafts fixes; nothing ships until a human approves here. {_settings.site_url}
          </p>
        </div>
        <form method="post" action="/console/agent/run"><button class="btn btn-primary">🤖 Crawl &amp; Prepare Fixes</button></form>
      </div>
      <div class="strip">{strip_els}</div>
    </section>

    <section style="margin-top:20px">
      <h2 style="font-size:20px;margin-bottom:12px">Pending fixes</h2>
      {pending_els}
    </section>

    <section style="margin-top:28px">
      <h2 style="font-size:20px;margin-bottom:12px">Run history</h2>
      <table class="dp-table">
        <thead><tr><th>ID</th><th>Trigger</th><th>Status</th><th>Started</th><th>Found</th><th>Staged</th></tr></thead>
        <tbody>{runs_els}</tbody>
      </table>
    </section>
  </main>

<script>
function toggleEdit(id) {{
  var box = document.getElementById('edit-' + id);
  var show = box.style.display !== 'block';
  box.style.display = show ? 'block' : 'none';
  var acts = document.getElementById('acts-' + id);
  if (acts) acts.style.display = show ? 'block' : 'none';
}}
</script>
</body>
</html>"""


def _connector_status() -> list[tuple[str, str, str]]:
    import os

    from . import composio

    out = []
    if composio.enabled():
        accounts = composio.list_accounts()
        for toolkit, label in composio.TOOLKIT_LABELS.items():
            latest = next((r for r in accounts if r["toolkit"] == toolkit), None)
            if latest and latest.get("status") == "ACTIVE":
                out.append((f"{label} (Composio)", "✅ Connected", "managed auth · proxy execute"))
            elif latest and latest.get("status") == "pending":
                out.append((f"{label} (Composio)", "🟡 Awaiting authorization", "finish the Connect Link, then Re-check"))
            elif latest:
                out.append((f"{label} (Composio)", f"⚠️ {latest.get('status')}", "reconnect required"))
            else:
                out.append((f"{label} (Composio)", "⚪ Not connected", "connect at /console/connections"))
    out.append(
        ("GitHub", "✅ Connected", f"repo {os.getenv('GITHUB_REPO')}")
        if os.getenv("GITHUB_TOKEN") and os.getenv("GITHUB_REPO")
        else ("GitHub", "⚠️ Set GITHUB_TOKEN + GITHUB_REPO", "direct fallback connector")
    )
    out.append(
        ("WordPress", "✅ Connected", os.getenv("WP_API_URL"))
        if os.getenv("WP_API_URL") and os.getenv("WP_USERNAME") and os.getenv("WP_APP_PASSWORD")
        else ("WordPress", "⚠️ Set WP_API_URL + WP_USERNAME + WP_APP_PASSWORD", "direct fallback connector")
    )
    out.append(("ZIP fallback", "✅ Always available", "exports/agent_fixes"))
    return out


# ------------------------------------------------------------ integrations (composio)


@app.get("/console/connections", response_class=HTMLResponse)
def connections_console():
    import html as _html

    from . import composio

    latest: dict[str, dict] = {}
    for row in composio.list_accounts():  # newest first
        latest.setdefault(row["toolkit"], row)

    cards = []
    for toolkit, label in composio.TOOLKIT_LABELS.items():
        row = latest.get(toolkit)
        if row and row.get("status") == "ACTIVE":
            pill, note = "✅ Connected", f"managed auth · account {_html.escape(str(row.get('connected_account_id')))}"
        elif row and row.get("status") == "pending":
            pill, note = "🟡 Awaiting authorization", "finish the Connect Link, then Re-check"
        elif row:
            pill, note = f"⚠️ {_html.escape(str(row.get('status')))}", "reconnect required"
        else:
            pill, note = "⚪ Not connected", "no provider token read from this host"
        check = ""
        if row and row.get("link_ref"):
            check = (
                f"<form method=\"post\" action=\"/console/connections/{toolkit}/check\" style=\"display:inline\">"
                f"<input type=\"hidden\" name=\"ref\" value=\"{_html.escape(str(row['link_ref']))}\">"
                f"<button class=\"btn btn-secondary\" style=\"margin-right:8px\">Re-check</button></form> "
            )
        cards.append(
            f"<div class='qa-card' style='display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:center'>"
            f"<div><b style='font-size:16px'>{label}</b> <span style='margin-left:10px'>{pill}</span>"
            f"<p class='qa-meta'>{note}</p></div>"
            f"<div>{check}"
            f"<form method=\"post\" action=\"/console/connections/{toolkit}/connect\" style=\"display:inline\">"
            f"<button class=\"btn btn-primary\">{'Reconnect' if row else 'Connect'}</button></form></div></div>"
        )
    if composio.enabled():
        how = (
            "<p style='color:var(--dp-color-ink-secondary);font-size:14px'>When a toolkit is connected here,"
            " its shipments ride the managed connection (Composio proxy execute; no provider token is stored"
            " or read on this host). The direct env credentials stay available as a fallback, and the ZIP"
            " bundle always ships.</p>"
        )
    else:
        how = (
            "<p style='color:var(--dp-color-ink-secondary);font-size:14px'>No <code>COMPOSIO_API_KEY</code> on"
            " this host, so connectors fall back to direct env credentials (GITHUB_TOKEN / WP_*). Set the key"
            " to connect accounts here and stop storing provider tokens.</p>"
        )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Site Connections — Rankra</title>
  {DESIGN_SYSTEM_HEAD}
  <style>
    .qa-card {{ border: var(--dp-border-hairline) solid var(--dp-color-rule); border-radius: var(--dp-radius-panel);
                background: var(--dp-color-panel); padding: 18px; margin-bottom: 16px; }}
    .qa-meta {{ color: var(--dp-color-ink-secondary); font-size: 13px; margin: 6px 0 0; }}
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container nav-wrap">
      <a href="/console" class="brand"><span>Rankra</span><span class="accent-dot"></span><span class="badge-pill">Agent</span></a>
      <div class="nav-links">
        <a href="/console" class="nav-link">Console</a>
        <a href="/console/agent" class="nav-link">Agent</a>
        <a href="/onboarding" class="nav-link">Setup</a>
      </div>
    </div>
  </header>

  <main class="container" style="padding-top:36px;padding-bottom:64px">
    <section class="white-panel">
      <h1 style="font-size:28px">Site Connections</h1>
      <p style="color:var(--dp-color-ink-secondary);font-size:14px">
        Managed per-user auth for the site connectors, via Composio. {_html.escape(str(settings.site_url))}
      </p>
      {how}
      <div style="margin-top:16px">{''.join(cards)}</div>
    </section>
  </main>
</body>
</html>"""


@app.post("/console/connections/{toolkit}/connect", include_in_schema=False)
def connections_connect(request: Request, toolkit: str):
    """Create the managed-auth handshake and send the browser to the
    Connect Link. The pending row carries OUR ref; nothing is trusted
    from the browser on the way back."""
    import html as _html

    from fastapi.responses import RedirectResponse

    from . import composio
    from . import tenants

    if toolkit not in composio.TOOLKIT_CONNECTORS:
        return HTMLResponse(
            "<h1>Unknown toolkit</h1><p><a href='/console/connections'>Back to connections</a></p>", status_code=400
        )
    tenant = tenants.ensure_owner()
    result = composio.start_connection(tenant["id"], toolkit, str(request.base_url).rstrip("/"))
    if result.get("error") == "composio_not_configured":
        return HTMLResponse(
            "<h1>Composio not configured</h1><p>Set <code>COMPOSIO_API_KEY</code> in .env so connectors"
            " can use managed auth; direct env credentials still work meanwhile.</p>"
            "<p><a href='/console/connections'>Back to connections</a></p>",
            status_code=503,
        )
    if result.get("error"):
        return HTMLResponse(
            f"<h1>Could not start the connection</h1><p><code>{_html.escape(str(result['error']))}</code></p>"
            "<p><a href='/console/connections'>Back to connections</a></p>",
            status_code=502,
        )
    return RedirectResponse(result["redirect_url"], status_code=303)


def _connection_status_page(toolkit: str, result: dict) -> HTMLResponse:
    """One render for the callback and the Re-check route (same rules)."""
    import html as _html

    from . import composio

    label = composio.TOOLKIT_CONNECTORS.get(toolkit, toolkit)
    status = str(result.get("status") or "")
    error = result.get("error")
    ref = _html.escape(str(result.get("row", {}).get("link_ref") or "")) if result.get("row") else ""
    back = "<a class='btn btn-secondary' href='/console/connections'>Back to connections</a>"
    if error:
        icon, heading, detail, action = "🛰️", "Could not reach Composio", (
            f"<code>{_html.escape(str(error))}</code> - the connection stays pending; retry the Re-check."
        ), back
        state_code = 502
    elif status == "ACTIVE":
        icon, heading, detail, action = "✅", "Connected", (
            f"<b>{_html.escape(label)}</b> connects through Composio managed auth: provider calls are signed"
            " server side and no provider token is stored on this host."
        ), "<a class='btn btn-primary' href='/console/agent'>Open the agent</a> " + back
        state_code = 200
    elif status in ("pending", "INACTIVE"):
        icon, heading, detail, action = "🟡", "Almost there", (
            "Authorization is not confirmed yet. Finish the Connect Link in the provider, then re-check."
        ), (
            f"<form method=\"post\" action=\"/console/connections/{toolkit}/check\" style=\"display:inline\">"
            f"<input type=\"hidden\" name=\"ref\" value=\"{ref}\">"
            f"<button class=\"btn btn-primary\">Re-check now</button></form> " + back
        )
        state_code = 200
    elif status in composio.STATUS_TERMINAL:
        icon, heading, detail, action = "🔌", "Connection ended", (
            f"{_html.escape(label)} reported <code>{status}</code>. Reconnect to resume shipping through it."
        ), back
        state_code = 200
    else:  # unknown_ref or anything unmapped: refuse to invent a state
        icon, heading, detail, action = "❓", "Unknown connection", (
            "This callback ref matches no pending connection attempt - the handshake may have expired."
            " Start a new connection."
        ), back
        state_code = 404
    return HTMLResponse(f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Site Connections — Rankra</title>{DESIGN_SYSTEM_HEAD}</head>
<body><main class="container" style="max-width:640px;padding-top:56px">
  <div class="card" style="padding:36px;text-align:center">
    <h1 style="font-size:28px">{icon} {heading}</h1>
    <p style="color:var(--dp-color-ink-secondary);margin:12px 0">{detail}</p>
    <div style="margin-top:16px">{action}</div>
  </div>
</main></body></html>""", status_code=state_code)


@app.get("/console/connections/{toolkit}/callback", include_in_schema=False)
def connections_callback(toolkit: str, ref: str = ""):
    """The Connect Link's callback_url lands here with only the ref we
    generated; the connected-account id and its status come from our
    row plus Composio's API, never from the request."""
    from . import composio

    if toolkit not in composio.TOOLKIT_CONNECTORS:
        return HTMLResponse(
            "<h1>Unknown toolkit</h1><p><a href='/console/connections'>Back to connections</a></p>", status_code=400
        )
    row = composio.pending_row(ref)
    result: dict = {"status": "unknown_ref"}
    if row and row.get("toolkit") == toolkit:
        result = composio.verify(ref)
    return _connection_status_page(toolkit, result)


@app.post("/console/connections/{toolkit}/check", include_in_schema=False)
def connections_check(toolkit: str, ref: str = Form("")):
    from . import composio

    if toolkit not in composio.TOOLKIT_CONNECTORS:
        return HTMLResponse(
            "<h1>Unknown toolkit</h1><p><a href='/console/connections'>Back to connections</a></p>", status_code=400
        )
    row = composio.pending_row(ref)
    result: dict = {"status": "unknown_ref"}
    if row and row.get("toolkit") == toolkit:
        result = composio.verify(ref)
    return _connection_status_page(toolkit, result)


def _pending_fix_card(f: dict) -> str:
    import html as _html

    target = _html.escape(str(f.get("target_url") or ""))
    desc = _html.escape(str(f.get("fix_description") or ""))
    before = _html.escape(json.dumps(f.get("diff_before") or {}, ensure_ascii=False)[:900])
    after = _html.escape(json.dumps(f.get("diff_after") or {}, ensure_ascii=False)[:900])
    evidence = " · ".join(
        f"{k}={str(v)[:80]}" for k, v in list((f.get("evidence") or {}).items())[:6]
    )
    return f"""<div class="qa-card" id="fix-{f['id']}">
  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center">
    <div><span class="badge-pill" style="background:#eef2ff;color:var(--dp-color-accent)">{_html.escape(str(f.get('opp_type') or ''))}</span>
      <b style="margin-left:8px">#{f['id']}</b> · impact {f.get('impact')}</div>
    <span style="color:var(--dp-color-ink-secondary);font-size:13px">connector: {f.get('connector') or 'zip'}</span>
  </div>
  <p class="qa-meta"><b>What changes:</b> {desc}</p>
  <p class="qa-meta"><b>Target:</b> {target}</p>
  {f"<p class='qa-meta'><b>Evidence:</b> {_html.escape(evidence)}</p>" if evidence else ""}
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
    <div><b style="font-size:12px;color:#9b1c1c">BEFORE</b><div class="diff-box diff-before">{before}</div></div>
    <div><b style="font-size:12px;color:#065f46">AFTER</b><div class="diff-box diff-after">{after}</div></div>
  </div>
  <form method="post" action="/console/agent/edit/{f['id']}" style="margin-top:10px">
    <button type="button" class="btn btn-secondary btn-sm" onclick="toggleEdit({f['id']})">✏️ Edit</button>
    <textarea class="edit-box" id="edit-{f['id']}" name="diff_after">{_html.escape(json.dumps(f.get('diff_after') or {}))}</textarea>
    <div class="edit-actions" id="acts-{f['id']}" style="display:none;margin-top:8px">
      <button type="submit" class="btn btn-primary btn-sm">💾 Save edit</button>
    </div>
  </form>
  <div style="display:flex;gap:8px;margin-top:12px">
    <form method="post" action="/console/agent/approve/{f['id']}" style="display:inline">
      <input type="hidden" name="download" value="true">
      <button class="btn btn-success btn-sm">✅ Approve &amp; Export</button>
    </form>
    <form method="post" action="/console/agent/skip/{f['id']}" style="display:inline">
      <button class="btn btn-secondary btn-sm">❌ Skip</button>
    </form>
  </div>
</div>"""


def _run_row(r: dict) -> str:
    import html as _html

    icon = _STATUS_ICON.get(r.get("status") or "", "")
    return (
        f"<tr><td>#{r['id']}</td><td>{_html.escape(str(r.get('trigger') or ''))}"
        f"{_html.escape(' — ' + r['trigger_detail']) if r.get('trigger_detail') else ''}</td>"
        f"<td>{icon} {r.get('status')}</td><td>{r.get('started_at')}</td>"
        f"<td>{r.get('opportunities_found') if r.get('opportunities_found') is not None else '-'}</td>"
        f"<td>{r.get('fixes_staged') if r.get('fixes_staged') is not None else '-'}</td></tr>"
    )


@app.get("/console/agent/queue")
def agent_queue_json():
    from . import agent

    return JSONResponse(_clip(agent.pending_fixes()))


@app.post("/console/agent/run")
def agent_run_now():
    from . import agent

    try:
        result = agent.run(trigger="manual", refresh_crawl=True)
        return JSONResponse({"ok": True, "result": _clip(result)})
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)}, 500)


@app.post("/console/agent/approve/{fix_id}")
def agent_approve(fix_id: int, download: bool = Form(False)):
    from . import agent

    result = agent.approve_fix(fix_id)
    if result.get("success") and result.get("connector") == "zip":
        download_url = f"/console/agent/export/{fix_id}"
        if download:
            return RedirectResponse(download_url, status_code=303)
        return JSONResponse({"success": True, "connector": "zip", "download_url": download_url})
    return JSONResponse(_clip(result), status_code=400 if result.get("error") else 200)


@app.get("/console/agent/export/{fix_id}")
def agent_export(fix_id: int):
    with db._conn() as conn:
        row = conn.execute(
            "SELECT ship_result FROM approval_queue WHERE id=? AND status='shipped'",
            (fix_id,),
        ).fetchone()
    result = json.loads(row["ship_result"] or "{}") if row else {}
    if result.get("connector") == "zip" and result.get("zip_path"):
        from .config import settings

        root = (Path(settings.exports_dir) / "agent_fixes").resolve()
        path = Path(result["zip_path"]).resolve()
        if path.parent == root and path.suffix == ".zip" and path.is_file():
            return FileResponse(path, filename=path.name, media_type="application/zip")
    return JSONResponse({"error": "Export not found"}, status_code=404)


@app.post("/console/agent/skip/{fix_id}")
def agent_skip(fix_id: int):
    from . import agent

    return JSONResponse({"ok": True, "result": agent.skip_fix(fix_id, reason="skipped from console")})


@app.post("/console/agent/edit/{fix_id}")
def agent_edit(fix_id: int, diff_after: str = Form("")):
    from . import agent

    try:
        import json as _j

        parsed = _j.loads(diff_after)
        if not isinstance(parsed, dict):
            return JSONResponse({"error": "diff_after must be a JSON object"}, 400)
    except (TypeError, ValueError):
        return JSONResponse({"error": "diff_after must be valid JSON"}, 400)

    result = agent.edit_fix(fix_id, parsed)
    return JSONResponse({"ok": "error" not in result, **result}, 400 if "error" in result else 200)


@app.get("/console/agent/runs")
def agent_runs_json():
    from . import agent

    return JSONResponse(agent.run_history(25))


# ------------------------------------------------------------ billing (dodo payments)


DODO_PLANS = {"monitor", "agent"}


def _dodo_base() -> str:
    """REST base URL. Test-mode keys only work against the test host."""
    override = os.getenv("DODO_PAYMENTS_BASE_URL", "").strip()
    if override:
        return str(override).rstrip("/")
    if os.getenv("DODO_PAYMENTS_MODE", "live").strip().lower() == "test":
        return "https://test.dodopayments.com"
    return "https://api.dodopayments.com"


def _dodo_json(method: str, path: str, body: dict | None = None) -> dict:
    """One Dodo Payments REST call, JSON, via httpx. dict or {'error': ...}."""
    import httpx

    key = settings.dodo_api_key
    try:
        if method == "GET":
            r = httpx.get(
                f"{_dodo_base()}{path}", headers={"Authorization": f"Bearer {key}"}, timeout=30
            )
        elif method == "POST":
            r = httpx.post(
                f"{_dodo_base()}{path}",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json=body or {},
                timeout=30,
            )
        else:
            return {"error": f"unsupported method {method}"}
    except Exception as exc:
        return {"error": f"http_error: {exc}"}
    try:
        parsed = r.json()
    except ValueError:
        parsed = {"raw": r.text[:400]}
    if r.status_code >= 300:
        message = parsed.get("message", "") if isinstance(parsed, dict) else ""
        return {"error": f"dodo_{r.status_code}: {message or str(parsed)[:200]}", "status": r.status_code}
    return parsed


def _product_id_for(plan: str) -> str:
    if plan == "agent":
        return settings.dodo_agent_product_id
    return settings.dodo_monitor_product_id


# -- checkout intents: what we are selling before the hosted session exists --


def _intent_insert(plan: str, email: str) -> str:
    """Stamp the session ref (our own token, sent back in the return_url),
    so an untrusted browser redirect can never activate a plan by itself."""
    import uuid

    from . import db

    ref = uuid.uuid4().hex[:16]
    with db._conn() as conn:
        conn.execute(
            "INSERT INTO checkout_intents(checkout_ref, plan, email, status, created_at)"
            " VALUES (?,?,?,'created',?)",
            (ref, plan, str(email or ""), db.now()),
        )
    return ref


def _intent_attach_session(ref: str, session_id: str) -> None:
    from . import db

    with db._conn() as conn:
        conn.execute(
            "UPDATE checkout_intents SET session_id = ? WHERE checkout_ref = ?",
            (str(session_id or ""), str(ref or "")),
        )


def _intent_by_ref(ref: str) -> dict | None:
    from . import db

    with db._conn() as conn:
        row = conn.execute(
            "SELECT checkout_ref, session_id, plan, email, subscription_id, status"
            " FROM checkout_intents WHERE checkout_ref = ?",
            (str(ref or ""),),
        ).fetchone()
    return dict(row) if row else None


def _intent_by_subscription_or_email(subscription_id: str = "", email: str = "") -> dict | None:
    """Resolve the plan for a webhook that carries no metadata."""
    from . import db

    with db._conn() as conn:
        if subscription_id:
            row = conn.execute(
                "SELECT plan FROM checkout_intents WHERE subscription_id = ? ORDER BY id DESC LIMIT 1",
                (str(subscription_id),),
            ).fetchone()
            if row:
                return dict(row)
        if email:
            row = conn.execute(
                "SELECT plan FROM checkout_intents WHERE lower(coalesce(email, '')) = ?"
                " ORDER BY id DESC LIMIT 1",
                (str(email).strip().lower(),),
            ).fetchone()
            if row:
                return dict(row)
    return None


# -- tenants keyed on Dodo ids (mirrors the once-shown-secret discipline) --


def _tenant_for_dodo(subscription_id: str = "", email: str = "") -> dict | None:
    """Find the tenant a Dodo subscription (or its email) was stamped onto."""
    from . import tenants

    want_sub = str(subscription_id or "")
    want_email = str(email or "").strip().lower()
    if want_sub:
        for tenant in tenants.list_tenants():
            if f"dodo_subscription_id={want_sub}" in str(tenant.get("notes") or ""):
                return tenant
    if want_email:
        for tenant in tenants.list_tenants():
            if str(tenant.get("name") or "").strip().lower() == want_email:
                return tenant
    return None


def _update_notes(tenant: dict, **tokens: str) -> None:
    """Merge Dodo id tokens into the tenant notes (k=v, space separated)."""
    from .store import directory

    plain, existing = [], {}
    for part in str(tenant.get("notes") or "").split():
        key, _, value = part.partition("=")
        if "=" in part and key.startswith("dodo_"):
            existing[key] = value
        else:
            plain.append(part)
    existing.update({k: str(v) for k, v in tokens.items() if v})
    merged = " ".join([p for p in plain if p] + [f"{k}={v}" for k, v in existing.items()])
    directory().execute("UPDATE tenants SET notes = ? WHERE id = ?", (merged.strip(), tenant["id"]))


def _dodo_activate(plan: str, email: str, subscription_id: str = "", customer_id: str = "",
                   trigger: str = "dodo_payment") -> dict:
    """subscription.active / payment.succeeded / subscription.renewed:
    activate the tenant once, idempotently, keyed on the Dodo subscription.
    Activation also grants the plan's monthly credit allotment - the same
    grant ref for every payment event of a month, so Dodo's retries and
    event fan-out can never double-credit a paid seat."""
    from . import db, tenants

    plan = str(plan or "").lower()
    email = str(email or "").strip()
    sub_id = str(subscription_id or "")
    if plan and plan not in DODO_PLANS:
        return {"activated": None, "reason": f"unknown_plan {plan}"}
    if not plan and not email and not sub_id:
        return {"activated": None, "reason": "no_plan_no_email"}
    tenant = _tenant_for_dodo(sub_id, email)
    if tenant is None:
        if not plan:
            return {"activated": None, "reason": "plan_unknown"}
        notes = " ".join(f"{k}={v}" for k, v in
                         (("dodo_subscription_id", sub_id), ("dodo_email", email)) if v)
        tenant = tenants.create_tenant(
            name=email or customer_id or "dodo-tenant", plan=plan, status="active", notes=notes
        )
    else:
        if plan and tenant.get("plan") != plan:
            tenants.set_plan(tenant["id"], plan)
        tenants.set_status(tenant["id"], "active")
        _update_notes(tenant, dodo_subscription_id=sub_id, dodo_customer_id=customer_id, dodo_email=email)
    if plan and email:
        # link the checkout intent this payment came from (if any)
        with db._conn() as conn:
            conn.execute(
                "UPDATE checkout_intents SET subscription_id = COALESCE(subscription_id, ?),"
                " status = 'activated'"
                " WHERE status = 'created' AND lower(coalesce(email, '')) = ? AND plan = ?",
                (sub_id or None, email.lower(), plan),
            )
    effective_plan = plan or tenant.get("plan")
    allowance = tenants.credit_allowance(effective_plan)
    if allowance:
        tenants.grant_credits(
            tenant["id"], allowance,
            reason=f"{trigger}:{sub_id}" if sub_id else trigger,
        )
    return {"activated": tenant["id"], "plan": effective_plan, "status": "active"}


def _dodo_event_email(data: dict) -> str:
    customer = data.get("customer")
    if isinstance(customer, dict) and customer.get("email"):
        return str(customer["email"])
    return str(data.get("email") or "")


def _base_url(request: Request) -> str:
    return str(request.base_url).rstrip("/")


@app.get("/checkout/start", response_class=HTMLResponse, include_in_schema=False)
def checkout_start(request: Request, plan: str = "agent"):
    import html as _html

    if plan not in DODO_PLANS:
        return HTMLResponse("<h1>Unknown plan</h1><p><a href='/pricing'>Back to pricing</a></p>", status_code=400)
    label = "Agent — $99/mo" if plan == "agent" else "Monitor — €39/mo"
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Checkout — Rankra {label}</title>{DESIGN_SYSTEM_HEAD}</head>
<body><main class="container" style="max-width:560px;padding-top:56px">
  <div class="card" style="padding:32px">
    <p class="hero-eyebrow">Subscribe</p>
    <h1 style="font-size:26px;margin-bottom:8px">Rankra {_html.escape(label)}</h1>
    <p style="color:var(--dp-color-ink-secondary);margin-bottom:20px">One site per plan. Cancel any time.</p>
    <form method="post" action="/checkout">
      <input type="hidden" name="plan" value="{_html.escape(plan)}">
      <label for="email" style="display:block;font-size:14px;font-weight:600;margin-bottom:8px">Work email</label>
      <input type="email" id="email" name="email" required style="width:100%;padding:12px 14px;border:1px solid var(--dp-color-rule);border-radius:8px;margin-bottom:20px">
      <button class="btn btn-primary" style="width:100%;padding:14px">Continue to checkout →</button>
    </form>
  </div>
</main></body></html>"""


@app.post("/checkout")
def checkout(request: Request, plan: str = Form(...), email: str = Form(...)):
    """Create a Dodo hosted checkout session and redirect to it.

    The intent is stamped BEFORE the redirect (with our own ref in the
    return_url), so the success page can verify the session against the
    API instead of trusting the browser redirect."""
    if plan not in DODO_PLANS:
        return JSONResponse({"error": "unknown_plan"}, 400)
    if not settings.dodo_api_key:
        return JSONResponse(
            {
                "error": "dodo_not_configured",
                "message": "Set DODO_PAYMENTS_API_KEY (and DODO_MONITOR_PRODUCT_ID / DODO_AGENT_PRODUCT_ID) in .env to enable checkout.",
            },
            503,
        )
    product_id = _product_id_for(plan)
    if not product_id:
        return JSONResponse(
            {"error": "product_id_missing", "message": f"Set the DODO_{plan.upper()}_PRODUCT_ID product id in .env."}, 503
        )
    base = _base_url(request)
    ref = _intent_insert(plan, email)
    session = _dodo_json(
        "POST",
        "/checkouts",
        {
            "product_cart": [{"product_id": product_id, "quantity": 1}],
            "customer": {"email": email},
            "return_url": f"{base}/checkout/success?intent={ref}",
            "cancel_url": f"{base}/checkout/cancel?plan={plan}",
            "metadata": {"plan": plan, "ref": ref},
        },
    )
    if session.get("error"):
        return JSONResponse({"ok": False, "error": session["error"]}, 502)
    url = session.get("checkout_url")
    if not url:
        return JSONResponse({"ok": False, "error": "checkout_url_missing"}, 502)
    _intent_attach_session(ref, session.get("session_id", ""))
    from fastapi.responses import RedirectResponse

    return RedirectResponse(url, status_code=303)


@app.get("/checkout/success", include_in_schema=False)
def checkout_success(
    request: Request,
    intent: str = "",
    payment_id: str = "",
    subscription_id: str = "",
    status: str = "",
):
    """The return_url target. The browser redirect alone is never trusted:
    the checkout session is verified against the Dodo API (or the webhook
    arrives) before a plan is activated."""
    import html as _html

    found = _intent_by_ref(intent)
    plan_label = "?"
    state = "pending"
    detail = "Wait a few seconds — the payment keeps processing; the Dodo webhook activates the plan the moment it clears."
    if found is not None:
        plan_label = found["plan"]
        if found["status"] == "activated":
            state = "activated"
        elif found.get("session_id") and settings.dodo_api_key:
            session = _dodo_json("GET", f"/checkouts/{found['session_id']}")
            if session.get("error"):
                detail = f"Could not verify the session (<code>{_html.escape(str(session['error']))}</code>) — the webhook still activates the plan."
            elif str(session.get("payment_status") or "") == "succeeded":
                _dodo_activate(
                    plan=found["plan"],
                    email=found.get("email") or "",
                    subscription_id=subscription_id or found.get("subscription_id") or "",
                    trigger="checkout_verified",
                )
                from . import db

                with db._conn() as conn:
                    conn.execute(
                        "UPDATE checkout_intents SET status = 'activated', subscription_id = COALESCE(subscription_id, ?)"
                        " WHERE checkout_ref = ?",
                        (subscription_id or None, intent),
                    )
                state = "activated"
            else:
                detail = f"Payment shows <b>{_html.escape(str(session.get('payment_status') or 'processing'))}</b> — activation lands via the webhook the moment it clears."
        else:
            detail = "The live session cannot be verified from here (no API key) — activation is confirmed by the signed Dodo webhook."
        if found.get("subscription_id") and not subscription_id:
            subscription_id = found["subscription_id"]
    if state == "activated":
        body = f"""
    <div class="card" style="padding:36px;text-align:center">
      <h1 style="font-size:28px">You're in 🎉</h1>
      <p style="color:var(--dp-color-ink-secondary);margin:12px 0">
        Plan <b>{_html.escape(plan_label)}</b>
        {('· subscription ' + _html.escape(subscription_id)) if subscription_id else ''}
      </p>
      <p style="font-size:14px;color:var(--dp-color-ink-secondary);margin-bottom:20px">Next: connect GSC and your site platform, then run the agent for your first draft.</p>
      <a class="btn btn-primary" href="/onboarding">Run setup</a>
      <a class="btn btn-secondary" href="/console/agent" style="margin-left:8px">Open approval queue</a>
    </div>"""
    else:
        if found is None:
            detail = (
                "Payment received — activation is confirmed by the Dodo webhook, which lands within "
                "seconds of the payment clearing."
            )
        body = f"""
    <div class="card" style="padding:36px;text-align:center">
      <h1 style="font-size:28px">Almost there ⏳</h1>
      <p style="color:var(--dp-color-ink-secondary);margin:12px 0">Plan <b>{_html.escape(plan_label)}</b></p>
      <p style="color:var(--dp-color-ink-secondary)">{detail}</p>
      <p style="font-size:14px;color:var(--dp-color-ink-secondary);margin-top:20px">Refresh this page to re-check.</p>
      <a class="btn btn-secondary" href="/pricing" style="margin-top:8px">Back to pricing</a>
    </div>"""
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Checkout — Rankra</title>{DESIGN_SYSTEM_HEAD}</head>
<body><main class="container" style="max-width:640px;padding-top:56px">{body}</main></body></html>"""


@app.get("/checkout/cancel", include_in_schema=False)
def checkout_cancel():
    return """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Checkout cancelled</title></head>
<body style="font-family:sans-serif;text-align:center;padding-top:80px">
<h1>Checkout cancelled</h1><p>No charge was made.</p><a href="/pricing">Back to pricing</a>
</body></html>"""


@app.post("/webhook/dodo", include_in_schema=False)
async def dodo_webhook(request: Request):
    """Dodo Payments webhooks follow the Standard Webhooks spec: an HMAC
    over `{webhook_id}.{timestamp}.{body}` signed with the endpoint secret
    (DODO_PAYMENTS_WEBHOOK_KEY; delivery retries run up to 8 times, so a
    webhook id activates a plan at most once even across restarts)."""
    import base64
    import hashlib
    import hmac as hmac_mod
    import json as jsonlib
    import sqlite3 as sqlite3_mod
    import time

    from . import db, notify, tenants

    payload = await request.body()
    webhook_id = request.headers.get("webhook-id", "")
    secret = settings.dodo_webhook_key
    if secret:
        ts = request.headers.get("webhook-timestamp", "")
        sig_header = request.headers.get("webhook-signature", "")
        if not webhook_id or not ts or not sig_header:
            return JSONResponse({"error": "signature_missing"}, 400)
        try:
            skew = abs(time.time() - int(ts))
        except ValueError:
            return JSONResponse({"error": "signature_missing"}, 400)
        if skew > 300:
            return JSONResponse({"error": "timestamp_too_old"}, 400)
        raw_key = secret[len("whsec_"):] if secret.startswith("whsec_") else secret
        key = base64.b64decode(raw_key)
        signed = f"{webhook_id}.{ts}.".encode("utf-8") + payload
        expected = base64.b64encode(hmac_mod.new(key, signed, hashlib.sha256).digest()).decode("utf-8")
        given = [part[len("v1,"):] for part in sig_header.split() if part.startswith("v1,")]
        if not any(hmac_mod.compare_digest(part, expected) for part in given):
            return JSONResponse({"error": "signature_mismatch"}, 400)

    try:
        event = jsonlib.loads(payload)
    except ValueError:
        return JSONResponse({"error": "invalid_payload"}, 400)
    if not isinstance(event, dict):
        return JSONResponse({"error": "invalid_payload"}, 400)
    kind = str(event.get("type") or "")
    data = event.get("data") if isinstance(event.get("data"), dict) else {}
    email = _dodo_event_email(data)
    sub_id = str(data.get("subscription_id") or "")
    customer_field = data.get("customer")
    customer_id = str(customer_field.get("customer_id") or "") if isinstance(customer_field, dict) else ""

    result: dict = {"received": kind}
    dedupe_done = False
    if webhook_id:
        # idempotency gate: the Dodo endpoint retries failed deliveries up to
        # 8 times - a replay must never re-activate or re-notify. Committed
        # first, on its own connection; if processing then dies the id is
        # released again so the retry can re-run this event.
        try:
            with db._conn() as conn:
                conn.execute(
                    "INSERT INTO webhook_events(webhook_id, kind, received_at) VALUES (?,?,?)",
                    (webhook_id, kind, db.now()),
                )
            dedupe_done = True
        except sqlite3_mod.IntegrityError:
            return JSONResponse({"received": kind, "duplicate": True})
    try:
        tenant = _tenant_for_dodo(sub_id, email)
        if kind in ("subscription.active", "payment.succeeded", "subscription.renewed"):
            plan = str((data.get("metadata") or {}).get("plan") or "").lower()
            if plan not in DODO_PLANS:
                intent = _intent_by_subscription_or_email(sub_id, email)
                plan = str((intent or {}).get("plan") or "").lower()
            result["activation"] = _dodo_activate(plan, email, sub_id, customer_id, trigger=kind)
        elif kind in ("subscription.cancelled", "subscription.expired", "subscription.failed"):
            if tenant is not None:
                tenants.set_status(tenant["id"], "churned")
                result["tenant"] = tenant["id"]
                result["status"] = "churned"
        elif kind in ("subscription.past_due", "subscription.on_hold", "payment.failed"):
            if tenant is not None:
                tenants.set_status(tenant["id"], "past_due")
                result["tenant"] = tenant["id"]
                result["status"] = "past_due"
                notify.send(
                    "Rankra: payment problem",
                    [f"Tenant {tenant.get('name')} ({tenant['id']}) is past_due — the gate closes until the payment clears."],
                )
        elif kind == "subscription.updated":
            mapped = {
                "active": "active",
                "past_due": "past_due",
                "on_hold": "past_due",
                "cancelled": "churned",
                "expired": "churned",
                "failed": "churned",
                "paused": "suspended",
                "unpaused": "active",
            }.get(str(data.get("status") or ""))
            if tenant is not None and mapped:
                tenants.set_status(tenant["id"], mapped)
                result["tenant"] = tenant["id"]
                result["status"] = mapped
        else:
            result["ignored"] = True
    except Exception:
        # nothing was processed: release the id so Dodo's retry re-runs it
        if dedupe_done:
            with db._conn() as conn:
                conn.execute("DELETE FROM webhook_events WHERE webhook_id = ?", (webhook_id,))
        raise
    return JSONResponse(result)


# ------------------------------------------------------------ onboarding wizard


_ONBOARDING_ENV = {
    "SEOFORGE_SITE_URL": "site_url",
    "GSC_PROPERTY": "gsc_property",
    "GITHUB_TOKEN": "github_token",
    "GITHUB_REPO": "github_repo",
    "GITHUB_BASE_BRANCH": "github_base_branch",
    "WP_API_URL": "wp_api_url",
    "WP_USERNAME": "wp_username",
    "WP_APP_PASSWORD": "wp_app_password",
    "DATAFORSEO_LOGIN": "dataforseo_login",
    "DATAFORSEO_PASSWORD": "dataforseo_password",
}


def _save_env_value(key: str, value: str) -> None:
    """Upsert one KEY=VALUE line into the repo .env (secrets never displayed)."""
    import os as os_mod

    env_file = Path(__file__).resolve().parent.parent / ".env"
    value = str(value or "").strip()
    lines = env_file.read_text(encoding="utf-8").splitlines() if env_file.exists() else []
    found = False
    for i, line in enumerate(lines):
        if line.strip().startswith(f"{key}="):
            lines[i] = f"{key}={value}"
            found = True
            break
    if not found:
        lines.append(f"{key}={value}")
    env_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
    os_mod.environ[key] = value
    # live-refresh the settings attribute when the env var maps to one
    attr = _ONBOARDING_ENV.get(key)
    if attr and hasattr(settings, attr):
        if isinstance(getattr(settings, attr), int):
            try:
                setattr(settings, attr, int(value))
            except ValueError:
                pass
        else:
            setattr(settings, attr, value)


def _onboarding_shell(title: str, body: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>{title} — Rankra Setup</title>{DESIGN_SYSTEM_HEAD}</head>
<body>
  <header class="site-header"><div class="container nav-wrap">
    <a href="/console" class="brand"><span>Rankra</span><span class="accent-dot"></span><span class="badge-pill">Setup</span></a>
    <div class="nav-links"><a href="/console" class="nav-link">Console</a><a href="/pricing" class="nav-link">Pricing</a></div>
  </div></header>
  <main class="container" style="max-width:720px;padding-top:40px;padding-bottom:64px">{body}</main>
</body></html>"""


@app.get("/onboarding", response_class=HTMLResponse, include_in_schema=False)
def onboarding_page():
    body = """<p class="hero-eyebrow">Five steps, about five minutes</p>
  <h1 style="font-size:30px;margin-bottom:20px">Connect your site</h1>
  <p style="color:var(--dp-color-ink-secondary);margin-bottom:28px">
    Each step saves into your <code>.env</code> (values are written to disk, never shown back).
  </p>
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="padding:24px">
      <h2 style="font-size:18px;margin-bottom:10px">1 · Your site URL</h2>
      <form method="post" action="/onboarding/site">
        <input name="url" placeholder="https://yourbrand.com" required style="width:70%;padding:12px;border:1px solid var(--dp-color-rule);border-radius:8px">
        <button class="btn btn-primary">Save</button>
      </form>
    </div>
    <div class="card" style="padding:24px">
      <h2 style="font-size:18px;margin-bottom:10px">2 · Google Search Console</h2>
      <p style="font-size:13px;color:var(--dp-color-ink-secondary);margin-bottom:10px">
        Needs the OAuth client secret at <code>GSC_CREDENTIALS_PATH</code>. The browser popup opens on this host.
      </p>
      <form method="post" action="/onboarding/gsc">
        <input name="property" placeholder="https://yourbrand.com/ or sc-domain:yourbrand.com" style="width:70%;padding:12px;border:1px solid var(--dp-color-rule);border-radius:8px">
        <button class="btn btn-primary">Connect GSC</button>
      </form>
    </div>
    <div class="card" style="padding:24px">
      <h2 style="font-size:18px;margin-bottom:10px">3 · Where fixes ship</h2>
      <p style="font-size:13px;color:var(--dp-color-ink-secondary);margin-bottom:10px">GitHub opens PRs; WordPress patches titles/metas/schema directly.</p>
      <form method="post" action="/onboarding/connector">
        <select name="connector" style="padding:10px;border:1px solid var(--dp-color-rule);border-radius:8px">
          <option value="github">GitHub (pull requests)</option>
          <option value="wordpress">WordPress (REST API)</option>
        </select>
        <div id="gh" style="margin-top:12px;display:grid;gap:8px">
          <input name="github_repo" placeholder="owner/repo">
          <input name="github_branch" placeholder="GITHUB_BASE_BRANCH (default main)">
        </div>
        <div id="wp" style="margin-top:12px;display:none">
          <input name="wp_api_url" placeholder="https://yoursite.com">
          <input name="wp_username" placeholder="WP username">
          <input name="wp_app_password" placeholder="WP application password (xxxx xxxx xxxx xxxx)">
        </div>
        <button class="btn btn-primary" style="margin-top:12px">Save connector</button>
      </form>
    </div>
    <div class="card" style="padding:24px">
      <h2 style="font-size:18px;margin-bottom:10px">4 · DataForSEO (optional)</h2>
      <p style="font-size:13px;color:var(--dp-color-ink-secondary);margin-bottom:10px">Keyword volumes, PAA trees, SERP data. Skip and the queue still works from GSC + crawl.</p>
      <form method="post" action="/onboarding/dataforseo">
        <input name="login" placeholder="DATAFORSEO_LOGIN" style="width:48%;padding:12px;border:1px solid var(--dp-color-rule);border-radius:8px">
        <input name="password" type="password" placeholder="DATAFORSEO_PASSWORD" style="width:48%;padding:12px;border:1px solid var(--dp-color-rule);border-radius:8px">
        <button class="btn btn-primary">Save</button>
      </form>
    </div>
    <div class="card" style="padding:24px">
      <h2 style="font-size:18px;margin-bottom:10px">5 · First scan</h2>
      <p style="font-size:13px;color:var(--dp-color-ink-secondary);margin-bottom:10px">Crawls the site you saved in step 1, builds the scored queue, and shows the top 3 opportunities.</p>
      <form method="post" action="/onboarding/scan">
        <button class="btn btn-primary">Run the first scan</button>
      </form>
    </div>
  </div>
  <script>
  var sel = document.querySelector('select[name=connector]');
  function swap() {
    document.getElementById('gh').style.display = sel.value === 'github' ? 'grid' : 'none';
    document.getElementById('wp').style.display = sel.value === 'wordpress' ? 'grid' : 'none';
  }
  sel.addEventListener('change', swap); swap();
  </script>"""
    return _onboarding_shell("Setup", body)


@app.post("/onboarding/site", include_in_schema=False)
def onboarding_site(url: str = Form(...)):
    target = url.strip()
    if not target.startswith(("http://", "https://")):
        target = f"https://{target}"
    _save_env_value("SEOFORGE_SITE_URL", target.rstrip("/"))
    return _onboarding_shell(
        "Saved",
        f'<div class="card" style="padding:32px"><p class="hero-eyebrow">Step 1 saved</p>'
        f"<h1 style='font-size:24px'>{target}</h1>"
        f'<a class="btn btn-primary" href="/onboarding">Continue to step 2 — GSC</a></div>',
    )


@app.post("/onboarding/gsc", include_in_schema=False)
def onboarding_gsc(property: str = Form("")):
    if property:
        _save_env_value("GSC_PROPERTY", property if property.startswith(("http", "sc-domain:")) else f"https://{property}")
    note = ""
    if os.getenv("GSC_PROPERTY"):
        try:
            from . import gsc

            note = gsc.run_oauth_flow()
        except Exception as exc:
            note = f"OAuth could not run: {type(exc).__name__}: {str(exc)[:200]} (check GSC_CREDENTIALS_PATH, then run cli gsc-auth)"
    return _onboarding_shell(
        "GSC",
        f'<div class="card" style="padding:32px"><p class="hero-eyebrow">Step 2</p><p>{note or "GSC_PROPERTY saved — connect OAuth with the CLI (gsc-auth) when the secret file is ready."}</p>'
        f'<a class="btn btn-primary" href="/onboarding">Continue to step 3 — connector</a></div>',
    )


@app.post("/onboarding/connector", include_in_schema=False)
async def onboarding_connector(request: Request):
    form = await request.form()
    connector = str(form.get("connector", "github"))
    saved = []
    if connector == "github":
        for field, key in (("github_repo", "GITHUB_REPO"), ("github_branch", "GITHUB_BASE_BRANCH")):
            value = str(form.get(field) or "").strip()
            if value:
                _save_env_value(key, value)
                saved.append(key)
    else:
        for field, key in (("wp_api_url", "WP_API_URL"), ("wp_username", "WP_USERNAME"), ("wp_app_password", "WP_APP_PASSWORD")):
            value = str(form.get(field) or "").strip()
            if value:
                _save_env_value(key, value)
                saved.append(key)
    listing = ", ".join(saved) or "nothing new"
    return _onboarding_shell(
        "Connector",
        f'<div class="card" style="padding:32px"><p class="hero-eyebrow">Step 3 saved</p><p>Wrote {listing}.</p>'
        f'<a class="btn btn-primary" href="/onboarding">Continue to step 4 — DataForSEO</a></div>',
    )


@app.post("/onboarding/dataforseo", include_in_schema=False)
def onboarding_dfs(login: str = Form(""), password: str = Form("")):
    saved = []
    if login:
        _save_env_value("DATAFORSEO_LOGIN", login)
        saved.append("DATAFORSEO_LOGIN")
    if password:
        _save_env_value("DATAFORSEO_PASSWORD", password)
        saved.append("DATAFORSEO_PASSWORD")
    return _onboarding_shell(
        "DataForSEO",
        f'<div class="card" style="padding:32px"><p class="hero-eyebrow">Step 4={" saved" if saved else " skipped"}</p>'
        f'<a class="btn btn-primary" href="/onboarding">Continue to step 5 — first scan</a></div>',
    )


@app.post("/onboarding/scan", response_class=HTMLResponse, include_in_schema=False)
def onboarding_scan():
    import asyncio

    from . import crawler, integrations

    try:
        crawl = asyncio.run(crawler.crawl_site(settings.site_url))
    except Exception as exc:
        crawl = {"error": f"{type(exc).__name__}: {str(exc)[:200]}"}
    queue = integrations.recompute(persist=True)
    top3 = (queue.get("top") or [])[:3]
    items = "".join(
        f"<li><b>{o['type']}</b> on {o['target']}"
        f" <span style='color:var(--dp-color-ink-secondary)'>(impact {o['impact']}/effort {o['effort']}, score {o['score']})</span></li>"
        for o in top3
    ) or "<li>No scored opportunities yet — connect GSC or let the crawl finish.</li>"
    error_line = f"<p style='color:#9b1c1c'><b>Crawl error:</b> {crawl.get('error')}</p>" if isinstance(crawl, dict) and crawl.get("error") else ""
    return _onboarding_shell(
        "First scan",
        f"""<div class="card" style="padding:32px">
    <p class="hero-eyebrow">First scan done</p>
    <h1 style="font-size:24px;margin:6px 0 14px">Top 3 opportunities</h1>
    {error_line}
    <ul style="margin:0 0 20px 18px">{items}</ul>
    <a class="btn btn-primary" href="/console/agent">Open the approval queue →</a>
    <a class="btn btn-secondary" href="/console" style="margin-left:8px">Full console</a>
  </div>""",
    )



# ------------------------------------------------------------ bot report


@app.post("/bots/ingest")
async def bots_ingest(request: Request):
    """POST /bots/ingest — AI-bot requests from the site's own edge. Public,
    outside the dashboard: the sender is the site's Cloudflare or Vercel,
    authenticated by its connection secret (Authorization: Bearer) before its
    body is read, so a caller without one can't make the server take in
    20 MB. The body is read by the connection's kind (bot_log_formats): a
    Worker's JSON batch, a Logpush gzipped NDJSON file, or a Vercel drain's
    log entries."""
    import asyncio
    import zlib

    from . import bot_ingest, bot_log_formats

    auth = request.headers.get("authorization") or ""
    secret = re.sub(r"^Bearer\s+", "", auth, flags=re.I)
    connection = bot_ingest.connection_for_secret(secret)
    if not connection:
        return JSONResponse({"error": "unknown_connection"}, status_code=401)
    body = await request.body()
    hash_ = None
    try:
        # Answered 200 so the sender stops resending what was read once.
        if connection["kind"] != "cloudflare_worker":
            hash_ = bot_ingest.log_file_hash(body)
            with db._conn() as conn:
                if bot_ingest.file_was_read(conn, connection["id"], hash_):
                    return JSONResponse(
                        {"received": 0, "verified": 0, "stored": 0, "duplicate": True}
                    )
        try:
            parsed = bot_log_formats.read_sender_body(connection["kind"], body)
        except bot_log_formats.LogTooLargeError as exc:
            return JSONResponse(
                {"error": "too_large", "message": str(exc)}, status_code=413
            )
        except (ValueError, zlib.error, UnicodeError):
            return JSONResponse({"error": "unreadable_body"}, status_code=400)
        # A capped or locked file is answered 200 too: a retry changes nothing.
        if connection["kind"] == "cloudflare_worker":
            result = await bot_ingest.ingest_bot_requests(connection, parsed["requests"])
        else:
            result = await bot_ingest.ingest_log_file(connection, hash_, parsed)
        return JSONResponse({**result, "records": parsed["records"]})
    except Exception:
        return JSONResponse({"error": "ingest_failed"}, status_code=500)


@app.get("/bots/connections")
def bots_connections():
    from . import bot_ingest

    with db._conn() as conn:
        connections = bot_ingest.list_connections(conn)
        month = db.now()[:7] + "-01"
        usage_row = conn.execute(
            "SELECT stored_events, counted_events, capped_at, raw_records,"
            " raw_capped_at FROM bot_usage WHERE month = ?",
            (month,),
        ).fetchone()
    caps = bot_ingest.current_caps()
    return JSONResponse(
        {
            "connections": connections,
            "usage": {
                "month": month,
                "stored": usage_row["stored_events"] if usage_row else 0,
                "counted": usage_row["counted_events"] if usage_row else 0,
                "capped_at": usage_row["capped_at"] if usage_row else None,
                "event_cap": caps["event_cap"],
                # Log senders' records: past the raw cap the files are counted
                # but not read, so the report stops until the month ends.
                "raw": usage_row["raw_records"] if usage_row else 0,
                "raw_capped_at": usage_row["raw_capped_at"] if usage_row else None,
                "raw_cap": caps["raw_cap"],
            },
        }
    )


@app.post("/bots/connections")
async def bots_create_connection(request: Request):
    from . import bot_ingest, bot_sender_setup, bot_worker_script

    try:
        payload = await request.json()
    except Exception:
        payload = {}
    if not isinstance(payload, dict):
        return JSONResponse({"error": "Invalid request"}, status_code=400)
    kind = payload.get("kind")
    if kind not in bot_ingest.CONNECTION_KINDS:
        return JSONResponse({"error": "Invalid request"}, status_code=400)
    if bot_ingest.current_caps()["event_cap"] == 0:
        return JSONResponse(
            {
                "error": "locked",
                "message": "The bot report is off on this server (SEOFORGE_BOT_EVENT_CAP=0).",
            },
            status_code=403,
        )
    # Checked before a connection exists: one the sender can't reach is no use.
    endpoint = bot_ingest.public_ingest_endpoint()
    if not endpoint:
        return JSONResponse(
            {
                "error": "not_set_up",
                "message": "AI-bot connections are not set up on this server yet"
                " (SEOFORGE_PUBLIC_SERVER_URL is missing or not https).",
            },
            status_code=503,
        )
    row = bot_ingest.create_connection(kind, payload.get("domains") or [])
    return JSONResponse(
        {
            "connection": {
                "id": row["id"],
                "kind": row["kind"],
                "domains": row["domains"],
                "created_at": row["created_at"],
            },
            "secret": row["secret"],  # shown once; only its SHA-256 is stored
            "endpoint": endpoint,
            # what the person copies, with the secret in it once
            "worker_script": (
                bot_worker_script.build_worker_script(endpoint)
                if kind == "cloudflare_worker"
                else None
            ),
            "worker_secret_name": (
                bot_worker_script.WORKER_SECRET_NAME if kind == "cloudflare_worker" else None
            ),
            "logpush_job": (
                bot_sender_setup.logpush_job(endpoint, row["secret"])
                if kind == "cloudflare_logpush"
                else None
            ),
            "vercel_drain": (
                bot_sender_setup.vercel_drain(endpoint, row["secret"])
                if kind == "vercel_drain"
                else None
            ),
        },
        status_code=201,
    )


@app.delete("/bots/connections/{connection_id}")
def bots_revoke_connection(connection_id: int):
    from . import bot_ingest

    if not bot_ingest.revoke_connection(connection_id):
        return JSONResponse({"error": "Connection not found"}, status_code=404)
    return Response(status_code=204)


# --------------------------------------------------------- tenant data plane
#
# /api/v1/* is the SaaS shell's face: Bearer sfk_ keys, a plan gate and a
# monthly quota, answered before any engine work runs. The operator's own
# dashboard routes above are unchanged - same-process, local tool.

API_PREFIX = "/api/v1"

# The v1 surface runs engine jobs under the requesting tenant's own scope,
# allow-listed. 'opps' (the cross-source value recalculation) ships first;
# every further kind lands here with its own origin verification.
_V1_RUNS = {
    "opps": lambda: integrations.recompute(persist=True),
}


@app.middleware("http")
async def tenant_api_guard(request: Request, call_next):
    from . import access
    denied = access.decision(request.url.path, request.method, request.headers.get("authorization", ""))
    if denied:
        status, code = denied
        return JSONResponse({"error": code}, status_code=status,
                            headers={"Cache-Control": "no-store"})
    if not request.url.path.startswith(API_PREFIX + "/"):
        return await call_next(request)
    from . import tenants

    parts = request.headers.get("authorization", "").split(None, 1)
    secret = parts[1].strip() if len(parts) == 2 and parts[0].lower() == "bearer" else ""
    tenant = tenants.authenticate(secret)
    if tenant is None:
        return JSONResponse(
            {
                "error": "unauthorized",
                "message": "no valid API key (Authorization: Bearer sfk_...)",
            },
            401,
        )
    opened = tenants.gate(tenant)
    if opened["gate"] != "open":
        return JSONResponse(
            {
                "error": "plan_gate",
                "reason": opened["reason"],
                "message": f"plan status {opened['status']!r} gates engine work",
            },
            402,
        )
    # the auth row is flattened (tenant_id, plan); the gate helpers read
    # a tenant row (id, plan) - build the seat explicitly
    seat = {"id": tenant["tenant_id"], "plan": tenant["plan"]}
    if tenants.over_quota(seat):
        return JSONResponse(
            {
                "error": "quota_exhausted",
                "message": "the plan's monthly request budget is spent",
                "limits": tenants.plan_limits(tenant["plan"]),
            },
            429,
        )
    request.state.tenant = tenant
    return await call_next(request)


@app.get(API_PREFIX + "/whoami")
def api_whoami(request: Request):
    from . import tenants

    t = request.state.tenant
    return {
        "tenant_id": t["tenant_id"],
        "name": t["tenant_name"],
        "plan": t["plan"],
        "status": t["status"],
        "limits": tenants.plan_limits(t["plan"]),
        "usage": tenants.usage(t["tenant_id"]),
        "remaining": tenants.remaining(
            {"id": t["tenant_id"], "plan": t["plan"]}
        ),
    }


@app.post(API_PREFIX + "/run/{kind}")
def api_run(kind: str, request: Request):
    from . import tenancy, tenants

    fn = _V1_RUNS.get(kind)
    if fn is None:
        return JSONResponse(
            {
                "error": "unknown",
                "message": f"the v1 surface runs these kinds: {sorted(_V1_RUNS)}",
            },
            400,
        )
    t = request.state.tenant
    reservation = tenants.reserve_request({"id": t["tenant_id"], "plan": t["plan"]})
    if reservation is None:
        return JSONResponse({"error": "quota_exhausted"}, 429)
    try:
        with tenancy.scoped(t["tenant_id"]):
            result = fn() or {}
        if isinstance(result, dict) and (result.get("error") or result.get("status") in ("failed", "incomplete")):
            tenants.release_request(reservation)
            return JSONResponse({"ok": False, "error": "engine_incomplete"}, 502)
    except (Exception, SystemExit):
        tenants.release_request(reservation)
        # Provider exceptions may contain tokens or customer data; do not echo them.
        return JSONResponse({"ok": False, "error": "engine_execution_failed"}, 500)
    return {"ok": True, "tenant_id": t["tenant_id"], "result": _clip(result)}


@app.middleware("http")
async def request_trace(request: Request, call_next):
    """Correlate responses without recording headers, query strings or bodies."""
    import logging
    import time
    import uuid

    request_id = uuid.uuid4().hex
    request.state.request_id = request_id
    started = time.monotonic()
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    route = request.scope.get("route")
    logging.getLogger("rankra.requests").info(json.dumps({
        "request_id": request_id, "method": request.method,
        "route": getattr(route, "path", "unmatched"), "status": response.status_code,
        "duration_ms": round((time.monotonic() - started) * 1000, 2),
    }))
    return response


def serve(host="127.0.0.1", port=8808):
    import uvicorn

    uvicorn.run(app, host=host, port=port)
