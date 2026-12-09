---
name: geo-check
description: Audit any website for Generative Engine Optimization (GEO) and AI search visibility (ChatGPT Search, Perplexity, Claude, Gemini) across 10 technical pillars, compare against competitors, and generate or fix llms.txt, robots.txt, sitemap.xml, and Schema.org JSON-LD. Use when auditing a site for AI indexing, optimizing for LLM citations, generating llms.txt, debugging AI crawler blocks, or comparing GEO readiness against competitors.
---

# GEO Check (AI Search Readiness Auditor & Fixer)

Run a live 10-pillar technical GEO audit on any URL using the bundled zero-dependency Node.js scripts (Node 18+), interpret the 0–100 score, and apply concrete fixes directly in the target codebase.

## Workflow

### 1. Run a Live Audit
Execute the bundled script against the target URL:

```bash
node <skill-dir>/scripts/audit.mjs https://example.com
```

Useful flags:
- `--json`: Return structured JSON with per-pillar details, crawler matrix, and exact missing points.
- `--compare https://competitor.com`: Run a side-by-side 10-pillar comparison against a competitor.
- `--report report.html`: Export a clean, printable executive HTML report (with 1-click "Print / Save as PDF") for clients or stakeholders.
- `--no-link-check`: Skip live HEAD checks on links inside `llms.txt` for faster offline/CI runs.

### 2. Present a Full Structured Report in Chat (Default)
Always output a complete, self-contained Markdown report directly in chat:
1. **Score & Grade Summary** (e.g. `91/100 (Grade A+)`).
2. **Full 10-Pillar Table** with scores (or side-by-side diff when comparing).
3. **AI Crawler Policy Summary** (Search/Citation bots vs Model Training bots).
4. **Exact Missing Points Checklist (to reach 100/100):** For **every** pillar below full marks, explicitly list every deducted point (`-3 pts`, `-2 pts`, etc.) and the concrete fix required to earn those points back. Never leave a partial score unexplained.
5. **Prioritized Next Steps** (highest-point fixes first).

If the user asks for a shareable or PDF report, also run with `--report <path>.html` so they can open and print/save it as a PDF in one click.

### 3. The 10 Pillars (100 Points Total)
1. **llms.txt & Spec Validation (15 pts):** Checks `/llms.txt` for valid `llmstxt.org` structure (`#` H1, `>` summary, `##` sections, markdown links), size under 50 KB, and live link health.
2. **AI Search vs Training Crawlers (15 pts):** Parses `/robots.txt` and separates **AI Search/Citation bots** (`OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `PerplexityBot`) from **AI Training bots** (`GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`). Never confuse blocking training bots with blocking search bots.
3. **Entity Graph & JSON-LD Depth (15 pts):** Validates JSON-LD syntax, `@graph` entity linking (`@id`), primary entity type (`Person`, `Organization`, `Product`, `SoftwareApplication`), and `sameAs` authority links.
4. **Raw HTML / SSR Readability (10 pts):** Verifies real readable text exists without executing JavaScript and flags empty SPA shells (`<div id="root"></div>`).
5. **Citation & Answerability Structure (10 pts):** Checks single `<h1>`, `<h2>`/`<h3>` hierarchy, lists/tables, and freshness metadata (`dateModified` / `Last-Modified`).
6. **Technical Indexability & Speed (10 pts):** Checks HTTP status, TTFB (<800ms), `<title>`, `<meta name="description">`, canonical URL, `<html lang>`, and accidental `noindex`.
7. **Sitemap & Discovery (10 pts):** Validates `/sitemap.xml`, URL count, `<lastmod>`, and `Sitemap:` reference in `robots.txt`.
8. **Brand & Social Graph (5 pts):** Open Graph, Twitter cards, and `rel="me"` / `sameAs` links.
9. **AI Content Negotiation & Feeds (5 pts):** Checks `Accept: text/markdown`, `/llms-full.txt`, and RSS/Atom feeds.
10. **Trust & E-E-A-T Signals (5 pts):** HTTPS and visible About, Contact, and Privacy signals.

### 3. Draft Missing Files Automatically
To bootstrap starter `llms.txt`, `robots.txt`, and JSON-LD `@graph` from an existing live site:

```bash
node <skill-dir>/scripts/generate.mjs https://example.com
```

Pass `--block-training` if the user wants to allow AI search/citation bots while disallowing model training crawlers.

### 4. Apply Fixes in the User's Repo
When fixing issues in a project, consult the bundled playbooks as needed:
- `references/ai-crawlers.md`: Exact `robots.txt` recipes for allowing AI search while optionally blocking training crawlers.
- `references/schema-templates.md`: Production JSON-LD `@graph` templates for Person, Organization, SaaS/Software, LocalBusiness, and FAQPage.
- `references/llms-txt-guide.md`: `llmstxt.org` formatting rules, context budgets, and common pitfalls.

After patching files and deploying, re-run `audit.mjs` to verify the updated score.
