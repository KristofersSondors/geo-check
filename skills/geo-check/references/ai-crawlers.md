# AI Crawlers Reference (Search vs Training)

Modern AI platforms separate **search/citation retrieval** from **model pre-training**. Blocking the wrong user-agent can remove a site from ChatGPT Search, Perplexity, or Claude citations while leaving scrapers untouched.

## AI Search & Citation Bots (Allow for GEO Visibility)

| User-Agent | Platform | Role |
| --- | --- | --- |
| `OAI-SearchBot` | OpenAI / ChatGPT Search | Indexes pages for ChatGPT search citations |
| `ChatGPT-User` | OpenAI / ChatGPT | Live user-triggered page fetches |
| `Claude-SearchBot` | Anthropic | Indexes pages for Claude search results |
| `Claude-User` | Anthropic | Live user-triggered fetches from Claude |
| `PerplexityBot` | Perplexity | Indexes pages for Perplexity answers |
| `Perplexity-User` | Perplexity | Live user-triggered fetches |
| `Applebot` | Apple Intelligence / Siri | Search and answer indexing |

## AI Training Crawlers (Optional to Allow or Block)

| User-Agent | Platform | Role |
| --- | --- | --- |
| `GPTBot` | OpenAI | Model training corpus |
| `ClaudeBot` | Anthropic | Model training corpus |
| `Google-Extended` | Google | Gemini / Vertex AI training opt-out token |
| `CCBot` | Common Crawl | Open web dataset used by many LLM trainers |
| `Bytespider` | ByteDance | Training & search crawler |
| `meta-externalagent` | Meta | Meta AI training & retrieval |

## Recommended `robots.txt` Recipes

### Recipe A: Open to All Search & AI Bots (Maximum Visibility)
```txt
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

### Recipe B: Allow AI Search Citations, Block Model Training
```txt
User-agent: *
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: CCBot
Disallow: /

Sitemap: https://example.com/sitemap.xml
```
