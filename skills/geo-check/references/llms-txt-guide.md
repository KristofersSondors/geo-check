# `llms.txt` Authoring Guide (`llmstxt.org`)

`llms.txt` is a concise, human- and LLM-readable Markdown index hosted at `/llms.txt`. It gives AI assistants a clean map of your authoritative pages without noisy navigation chrome or JavaScript bundles.

## Required Structure
1. **H1 (`# Name`):** Exact brand, product, or person name.
2. **Blockquote (`> Summary`):** 1–2 factual sentences explaining what the site is, who it is for, and where it operates.
3. **H2 Sections (`## Section`):** Grouped lists of canonical URLs in `- [Title](https://...): One-line factual description` format.

## Best Practices
- **Keep `/llms.txt` concise (2–15 KB):** Use it as an index, not a raw dump of every blog post. Put full expanded docs in `/llms-full.txt` if needed.
- **Serve with `Content-Type: text/markdown; charset=utf-8` or `text/plain`:** Never return an SPA HTML fallback (`<!doctype html>`) on `/llms.txt`.
- **Keep every link live (HTTP 200):** Broken links inside `llms.txt` waste agent fetch budgets and reduce trust.
- **Avoid marketing fluff:** Prefer concrete facts (pricing tier, tech stack, supported platforms, location, exact product capabilities) that LLMs can cite verbatim.
- **Reference `/llms.txt` in `sitemap.xml`:** Helps discovery crawlers pick up updates quickly.
