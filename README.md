# geo-check

A **10-pillar Generative Engine Optimization (GEO)** agent skill, zero-dependency CLI, and `llms.txt` / Schema.org generator for auditing and improving how websites appear in **ChatGPT Search, Perplexity, Claude, and Gemini**.

Works out of the box with **Claude Code**, **Cursor**, **Codex**, **Antigravity**, or directly from any terminal with Node 18+.

---

## Sample Output

```text
GEO-CHECK AUDIT  |  https://kristoferss.lv/
====================================================================
SCORE: 94/100  (Grade A+)

  ████████████  15/15  llms.txt & Spec Validation
  ████████████  15/15  AI Search vs Training Crawlers
  ████████████  15/15  Entity Graph & JSON-LD Depth
  ████████████  10/10  Raw HTML / SSR Readability
  ████████░░░░   7/10  Citation & Answerability Structure
  ████████████  10/10  Technical Indexability & Speed
  ████████████  10/10  Sitemap & Multi-Page Discovery
  ████████████   5/5   Brand & Social Graph
  █████░░░░░░░   2/5   AI Content Negotiation & Feeds
  ████████████   5/5   Trust & E-E-A-T Signals

AI CRAWLERS (robots.txt):
  Search/Citation : ALL ALLOWED
  Training Bots   : ALL ALLOWED
```

---

## Install as an AI Agent Skill

```bash
npx skills add KristofersSondors/geo-check
```

Or copy `skills/geo-check/` into your agent's skills directory (`.claude/skills/`, `.cursor/skills/`, or `.agents/skills/`).

---

## Direct CLI Usage (Zero `npm install` Required)

```bash
# Audit any live website (0-100 GEO score + findings)
node skills/geo-check/scripts/audit.mjs https://example.com

# Machine-readable JSON output (for CI or agent pipelines)
node skills/geo-check/scripts/audit.mjs https://example.com --json

# Compare your site side by side against a competitor
node skills/geo-check/scripts/audit.mjs https://kristoferss.lv --compare https://search.beminas.com

# Export a print-ready HTML/PDF client report (works with single URL or --compare)
node skills/geo-check/scripts/audit.mjs https://beminas.com --compare https://aheadmedia.lv --report geo-report.html

# Auto-draft llms.txt, robots.txt, and JSON-LD @graph from a live URL
node skills/geo-check/scripts/generate.mjs https://example.com

# Draft robots.txt allowing AI search/citation bots while blocking training bots
node skills/geo-check/scripts/generate.mjs https://example.com --block-training
```

---

## The 10 Audited Pillars (100 Points)

| # | Pillar | Points | What It Checks |
| --- | --- | --- | --- |
| 1 | `llms.txt` & Spec Validation | 15 | `/llms.txt` presence, `llmstxt.org` H1/summary/section structure, <50 KB budget, live link health |
| 2 | AI Search vs Training Crawlers | 15 | Separates `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `PerplexityBot` from `GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot` |
| 3 | Entity Graph & JSON-LD Depth | 15 | Valid JSON-LD syntax, `@graph` cross-linking (`@id`), core entity types, `sameAs` authority signals |
| 4 | Raw HTML / SSR Readability | 10 | Word count & text-to-HTML ratio without JS, detects blank SPA shells (`<div id="root"></div>`), semantic landmarks |
| 5 | Citation & Answerability Structure | 10 | Single `<h1>`, heading hierarchy, lists/tables, freshness metadata (`dateModified` / `Last-Modified`) |
| 6 | Technical Indexability & Speed | 10 | HTTP status, TTFB (<800ms), `<title>`, meta description, canonical, `<html lang>`, accidental `noindex` |
| 7 | Sitemap & Discovery | 10 | Valid `/sitemap.xml`, URL count, `<lastmod>`, `Sitemap:` directive in `robots.txt` |
| 8 | Brand & Social Graph | 5 | Open Graph, Twitter cards, `rel="me"` / `sameAs` consistency |
| 9 | AI Content Negotiation & Feeds | 5 | `Accept: text/markdown`, `/llms-full.txt`, RSS/Atom feeds |
| 10 | Trust & E-E-A-T Signals | 5 | HTTPS, About, Contact, and Privacy trust links |

---

## Included Reference Playbooks

- [`skills/geo-check/references/ai-crawlers.md`](skills/geo-check/references/ai-crawlers.md): 2026 AI Search vs Training crawler matrix + `robots.txt` recipes
- [`skills/geo-check/references/schema-templates.md`](skills/geo-check/references/schema-templates.md): Production JSON-LD `@graph` templates for Organization, Person, and FAQPage
- [`skills/geo-check/references/llms-txt-guide.md`](skills/geo-check/references/llms-txt-guide.md): `llmstxt.org` formatting rules and best practices

---

## License

MIT. Built by [Kristofers Sondors](https://kristoferss.lv) & [Beminas Search](https://search.beminas.com).
