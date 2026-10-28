from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse, Response

import re

from . import backlinks, crawler, db, internal_links, integrations, orchestrator, paa
from .config import settings

app = FastAPI(title="Rankra", version="1.0.0")

BRAND_KIT_DIR = Path(__file__).resolve().parent.parent / "brand" / "kit"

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


@app.get("/", response_class=HTMLResponse)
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
    ) or "<tr><td colspan=5 style='text-align:center;padding:24px;color:var(--dp-color-ink-secondary)'>No pending opportunities in queue — click Opps-refresh or run Autopilot</td></tr>"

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
        overall = diag.get("overall_score", 0)
        auto_passage = f"""
<div class="dark-passage">
  <div class="dark-header">
    <div>
      <div style="font-size:12px;font-weight:700;color:#5b8df7;letter-spacing:0.06em;text-transform:uppercase">4-Engine Autopilot Diagnostic</div>
      <h2 style="margin-top:4px">⚡ Overall Visibility Score: {overall}/100</h2>
      <p class="dark-sub">Diagnosed across traditional search, generative engines, and assistive shopping agents.</p>
    </div>
    <div style="display:flex;gap:10px;align-items:center">
      <form method="post" action="/run/autopilot" style="display:inline"><button class="btn btn-primary">🚀 Re-Run Autopilot</button></form>
      <a href="/export/bundle" class="btn btn-success">📦 Download Fix ZIP</a>
    </div>
  </div>

  <div class="score-cards-grid">
    <div class="score-card-item">
      <div class="score-title">SEO (Crawl & Speed)</div>
      <div class="score-val">{scores.get('seo', {}).get('score', 'N/A')}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">AEO (Questions & Answers)</div>
      <div class="score-val">{scores.get('aeo', {}).get('score', 'N/A')}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">GEO (ChatGPT & Citations)</div>
      <div class="score-val">{scores.get('geo', {}).get('score', 'N/A')}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
    </div>
    <div class="score-card-item">
      <div class="score-title">AAO (Buying Agents & Schema)</div>
      <div class="score-val">{scores.get('aao', {}).get('score', 'N/A')}<span style="font-size:14px;color:#8f9ba8">/100</span></div>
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
      <form method="post" action="/run/autopilot" style="display:inline"><button class="btn btn-primary">🚀 Run Complete Autopilot</button></form>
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
      <a href="/" class="brand">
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
            <button class="btn btn-primary">⚡ Run Complete Autopilot</button>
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
                <span style="color:#10b981; font-weight:800;">✓</span> <b>Autonomous 6-Phase Autopilot</b> (replaces Consultant €1,000)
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
    overall = diag.get("overall_score", 42)
    issues = diag.get("critical_issues", [])

    # Save lead
    with db._conn() as conn:
        conn.execute(
            "INSERT INTO leads(email, site_url, score, details, created_at) VALUES (?,?,?,?,?)",
            (email, target, overall, json.dumps(diag), db.now()),
        )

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
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">SEO: {scores.get('seo', {}).get('score', 0)}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Search Engine Optimization</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">AEO: {scores.get('aeo', {}).get('score', 0)}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Answer Engine (PAA Intent)</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">GEO: {scores.get('geo', {}).get('score', 0)}/100</b>
          <span style="font-size:13px;color:var(--dp-color-ink-secondary)">Generative Citations</span>
        </div>
        <div style="background:var(--dp-color-ground-muted);border:1px solid var(--dp-color-rule);padding:14px;border-radius:8px">
          <b style="color:var(--dp-color-ink);display:block;margin-bottom:2px">AAO: {scores.get('aao', {}).get('score', 0)}/100</b>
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
    try:
        with tenancy.scoped(t["tenant_id"]):
            result = fn() or {}
    except Exception as exc:
        return JSONResponse({"ok": False, "error": str(exc)[:200]}, 500)
    tenants.meter(t["tenant_id"], "requests", 1)
    return {"ok": True, "tenant_id": t["tenant_id"], "result": _clip(result)}


def serve(host="127.0.0.1", port=8808):
    import uvicorn

    uvicorn.run(app, host=host, port=port)
