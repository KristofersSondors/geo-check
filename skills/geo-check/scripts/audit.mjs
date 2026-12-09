#!/usr/bin/env node
/**
 * geo-check: 10-pillar Generative Engine Optimization (GEO) live website auditor.
 * Reports exact missing points and concrete fixes for every non-perfect pillar.
 * Zero external dependencies. Requires Node 18+.
 *
 * Usage:
 *   node audit.mjs <url> [--json] [--compare <url2>] [--no-link-check]
 */

const UA = 'geo-check/1.1 (+https://github.com/KristofersSondors/geo-check)';

const AI_SEARCH_BOTS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Applebot',
];

const AI_TRAINING_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'CCBot',
  'Bytespider',
  'meta-externalagent',
];

function normalizeUrl(raw) {
  let u = raw.trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return new URL(u);
}

async function fetchWithTiming(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 10000);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': UA,
        accept: opts.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        ...(opts.headers || {}),
      },
    });
    const ttfbMs = Math.round(performance.now() - start);
    const text = opts.headOnly ? '' : await res.text();
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      redirected: res.redirected,
      headers: Object.fromEntries(res.headers.entries()),
      ttfbMs,
      text,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      finalUrl: url,
      redirected: false,
      headers: {},
      ttfbMs: Math.round(performance.now() - start),
      text: '',
      error: err?.name === 'AbortError' ? 'Timeout' : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseRobotsTxt(raw) {
  const groups = [];
  let current = null;
  const sitemaps = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();

    if (key === 'sitemap') {
      if (val) sitemaps.push(val);
    } else if (key === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if ((key === 'allow' || key === 'disallow') && current) {
      current.rules.push({ type: key, path: val });
    }
  }

  function evaluateBot(botName, path = '/') {
    const target = botName.toLowerCase();
    let matched = groups.filter(g => g.agents.includes(target));
    if (matched.length === 0) {
      matched = groups.filter(g => g.agents.includes('*'));
    }
    if (matched.length === 0) return 'allowed';

    const rules = matched.flatMap(g => g.rules).filter(r => r.path !== '');
    let best = null;
    for (const r of rules) {
      const prefix = r.path.replace(/\*.*$/, '');
      if (path.startsWith(prefix)) {
        if (
          !best ||
          prefix.length > best.len ||
          (prefix.length === best.len && r.type === 'allow')
        ) {
          best = { type: r.type, len: prefix.length };
        }
      }
    }
    if (!best) return 'allowed';
    return best.type === 'disallow' ? 'blocked' : 'allowed';
  }

  return { sitemaps, evaluateBot };
}

function extractMeta(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const metas = {};
  const metaRe = /<meta\s+([^>]+)>/gi;
  let m;
  while ((m = metaRe.exec(html))) {
    const attrs = m[1];
    const nameMatch = attrs.match(/(?:name|property)=["']([^"']+)["']/i);
    const contentMatch = attrs.match(/content=["']([^"']*)["']/i);
    if (nameMatch && contentMatch) {
      metas[nameMatch[1].toLowerCase()] = contentMatch[1].trim();
    }
  }

  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)
    || html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  const canonical = canonicalMatch ? canonicalMatch[1].trim() : '';

  const langMatch = html.match(/<html[^>]+lang=["']([^"']+)["']/i);
  const lang = langMatch ? langMatch[1].trim() : '';

  const hasRss = /<link[^>]+type=["']application\/(?:rss|atom)\+xml["']/i.test(html);
  const hasRelMe = /rel=["'][^"']*\bme\b[^"']*["']/i.test(html);

  return { title, metas, canonical, lang, hasRss, hasRelMe };
}

function extractJsonLd(html) {
  const blocks = [];
  const errors = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[1].trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch (err) {
      errors.push(String(err.message || err));
    }
  }

  const entities = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node['@graph']) walk(node['@graph']);
    if (node['@type']) entities.push(node);
  }
  blocks.forEach(walk);

  const types = [...new Set(entities.flatMap(e => (Array.isArray(e['@type']) ? e['@type'] : [e['@type']])))];
  const ids = entities.map(e => e['@id']).filter(Boolean);
  const sameAs = entities.flatMap(e => {
    if (!e.sameAs) return [];
    return Array.isArray(e.sameAs) ? e.sameAs : [e.sameAs];
  });
  const hasDateModified = entities.some(e => Boolean(e.dateModified || e.datePublished));

  return { blockCount: blocks.length, errors, entities, types, ids, sameAs, hasDateModified };
}

function analyzeContent(html) {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const text = withoutScripts.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const words = text ? text.split(/\s+/).length : 0;
  const textRatio = html.length > 0 ? +(text.length / html.length).toFixed(3) : 0;

  const h1Matches = [...withoutScripts.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  const h2Matches = [...withoutScripts.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)];
  const h3Matches = [...withoutScripts.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];

  const hasMain = /<main\b/i.test(withoutScripts);
  const hasArticle = /<article\b/i.test(withoutScripts);
  const hasListsOrTables = /<(?:ul|ol|dl|table)\b/i.test(withoutScripts);
  const looksLikeEmptySpa = words < 40 && /<div\s+id=["'](?:root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i.test(html);

  const lowerHtml = withoutScripts.toLowerCase();
  const trustSignals = {
    privacy: /privacy|privatum/i.test(lowerHtml),
    about: /about|par mums|author|bio|location/i.test(lowerHtml),
    contact: /mailto:|contact|kontakti/i.test(lowerHtml),
  };

  return {
    words,
    textRatio,
    h1Count: h1Matches.length,
    h2Count: h2Matches.length,
    h3Count: h3Matches.length,
    hasMain,
    hasArticle,
    hasListsOrTables,
    looksLikeEmptySpa,
    trustSignals,
  };
}

async function auditSite(rawUrl, options = {}) {
  const u = normalizeUrl(rawUrl);
  const origin = u.origin;

  const [home, robots, llms, llmsFull, sitemap, mdCheck] = await Promise.all([
    fetchWithTiming(u.href),
    fetchWithTiming(`${origin}/robots.txt`, { accept: 'text/plain,*/*' }),
    fetchWithTiming(`${origin}/llms.txt`, { accept: 'text/markdown,text/plain,*/*' }),
    fetchWithTiming(`${origin}/llms-full.txt`, { accept: 'text/markdown,text/plain,*/*' }),
    fetchWithTiming(`${origin}/sitemap.xml`, { accept: 'application/xml,text/xml,*/*' }),
    fetchWithTiming(u.href, { accept: 'text/markdown' }),
  ]);

  const pillars = [];

  // 1. llms.txt & Spec Validation (15 pts)
  let p1 = 0;
  const m1 = [];
  const llmsDetails = {
    present: llms.ok && llms.text.trim().length > 20 && !/^<!doctype html/i.test(llms.text.trim()),
    fullPresent: llmsFull.ok && llmsFull.text.trim().length > 20 && !/^<!doctype html/i.test(llmsFull.text.trim()),
    bytes: llms.ok ? Buffer.byteLength(llms.text, 'utf8') : 0,
    hasH1: false,
    hasSummary: false,
    hasSections: false,
    linkCount: 0,
    brokenLinks: [],
  };
  if (llmsDetails.present) {
    p1 += 6;
    llmsDetails.hasH1 = /^#\s+\S+/m.test(llms.text);
    llmsDetails.hasSummary = /^>\s+\S+/m.test(llms.text);
    llmsDetails.hasSections = /^##\s+\S+/m.test(llms.text);
    const links = [...llms.text.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g)].map(m => m[1]);
    llmsDetails.linkCount = links.length;

    if (llmsDetails.hasH1) p1 += 2;
    else m1.push({ pts: 2, reason: 'Missing `# Title` H1 heading in /llms.txt' });

    if (llmsDetails.hasSummary) p1 += 2;
    else m1.push({ pts: 2, reason: 'Missing `> Summary` blockquote in /llms.txt' });

    if (llmsDetails.hasSections && links.length > 0) p1 += 2;
    else m1.push({ pts: 2, reason: 'Missing `## Section` headings with Markdown `[Title](url)` links in /llms.txt' });

    if (llmsDetails.bytes <= 50000) p1 += 1;
    else m1.push({ pts: 1, reason: `/llms.txt is ${Math.round(llmsDetails.bytes / 1024)} KB (trim below 50 KB; move full docs to /llms-full.txt)` });

    if (!options.noLinkCheck && links.length > 0) {
      const sample = [...new Set(links)].slice(0, 6);
      const checks = await Promise.all(
        sample.map(async link => {
          const r = await fetchWithTiming(link, { timeoutMs: 6000, headOnly: true });
          return { link, status: r.status, ok: r.status >= 200 && r.status < 400 };
        })
      );
      llmsDetails.brokenLinks = checks.filter(c => !c.ok && c.status !== 403 && c.status !== 405 && c.status !== 999);
      if (llmsDetails.brokenLinks.length === 0) p1 += 2;
      else m1.push({ pts: 2, reason: `Broken link(s) in /llms.txt: ${llmsDetails.brokenLinks.map(b => `${b.link} (HTTP ${b.status})`).join(', ')}` });
    } else {
      p1 += 2;
    }
  } else {
    m1.push({ pts: 15, reason: 'Missing /llms.txt (serve a valid Markdown file following llmstxt.org with `# Title`, `> Summary`, and `##` link sections)' });
  }
  pillars.push({ id: 'llms_txt', name: 'llms.txt & Spec Validation', score: Math.min(15, p1), max: 15, missing: m1, details: llmsDetails });

  // 2. AI Crawler Access in robots.txt (15 pts)
  let p2 = 0;
  const m2 = [];
  const robotsPresent = robots.ok && !/^<!doctype html/i.test(robots.text.trim());
  const parsedRobots = robotsPresent ? parseRobotsTxt(robots.text) : { sitemaps: [], evaluateBot: () => 'allowed' };
  const searchBots = Object.fromEntries(AI_SEARCH_BOTS.map(b => [b, parsedRobots.evaluateBot(b, u.pathname)]));
  const trainingBots = Object.fromEntries(AI_TRAINING_BOTS.map(b => [b, parsedRobots.evaluateBot(b, u.pathname)]));
  const blockedSearch = Object.entries(searchBots).filter(([, v]) => v === 'blocked').map(([k]) => k);
  const blockedTraining = Object.entries(trainingBots).filter(([, v]) => v === 'blocked').map(([k]) => k);

  if (robotsPresent) p2 += 3;
  else m2.push({ pts: 3, reason: 'Missing /robots.txt (add one with explicit Allow rules and Sitemap directive)' });

  if (blockedSearch.length === 0) {
    p2 += 12;
  } else {
    const ratio = (AI_SEARCH_BOTS.length - blockedSearch.length) / AI_SEARCH_BOTS.length;
    const earned = Math.round(12 * ratio);
    p2 += earned;
    m2.push({ pts: 12 - earned, reason: `AI search/citation bots blocked in robots.txt: ${blockedSearch.join(', ')} (add \`Allow: /\` for them)` });
  }
  pillars.push({
    id: 'ai_crawlers',
    name: 'AI Search vs Training Crawlers',
    score: Math.min(15, p2),
    max: 15,
    missing: m2,
    details: { robotsPresent, searchBots, trainingBots, blockedSearch, blockedTraining, sitemapsInRobots: parsedRobots.sitemaps },
  });

  // 3. Entity Graph & JSON-LD (15 pts)
  let p3 = 0;
  const m3 = [];
  const ld = home.ok ? extractJsonLd(home.text) : { blockCount: 0, errors: [], entities: [], types: [], ids: [], sameAs: [], hasDateModified: false };
  if (ld.blockCount > 0 && ld.errors.length === 0) p3 += 5;
  else if (ld.errors.length > 0) m3.push({ pts: 5, reason: `Invalid JSON-LD syntax: ${ld.errors[0]}` });
  else m3.push({ pts: 5, reason: 'No `<script type="application/ld+json">` structured data found' });

  if (ld.types.some(t => ['Person', 'Organization', 'LocalBusiness', 'SoftwareApplication', 'Product'].includes(t))) p3 += 4;
  else m3.push({ pts: 4, reason: `Missing primary entity schema (@type Person, Organization, LocalBusiness, Product, or SoftwareApplication; found: ${ld.types.join(', ') || 'none'})` });

  if (ld.ids.length > 0 && ld.entities.length >= 2) p3 += 3;
  else m3.push({ pts: 3, reason: 'Missing `@id` cross-linking across multiple entities in a `@graph` (e.g. connect `WebSite` to `#organization` or `#person`)' });

  if (ld.sameAs.length >= 2) p3 += 3;
  else m3.push({ pts: 3, reason: `Only ${ld.sameAs.length} \`sameAs\` authority link(s) found (add at least 2: LinkedIn, GitHub, Wikidata, Instagram, etc.)` });

  pillars.push({
    id: 'schema_graph',
    name: 'Entity Graph & JSON-LD Depth',
    score: Math.min(15, p3),
    max: 15,
    missing: m3,
    details: { blockCount: ld.blockCount, types: ld.types, entityIds: ld.ids, sameAsCount: ld.sameAs.length, errors: ld.errors },
  });

  // 4. Raw HTML / SSR Readability (10 pts)
  let p4 = 0;
  const m4 = [];
  const content = home.ok ? analyzeContent(home.text) : { words: 0, textRatio: 0, h1Count: 0, h2Count: 0, h3Count: 0, hasMain: false, hasArticle: false, hasListsOrTables: false, looksLikeEmptySpa: false, trustSignals: {} };
  if (!content.looksLikeEmptySpa) p4 += 4;
  else m4.push({ pts: 4, reason: 'Empty client-side SPA root detected (`<div id="root"></div>`) — enable SSR or prerendering' });

  if (content.words >= 80) p4 += 3;
  else if (content.words >= 30) {
    p4 += 2;
    m4.push({ pts: 1, reason: `Raw HTML has only ${content.words} words (aim for 80+ descriptive words in initial HTML)` });
  } else {
    m4.push({ pts: 3, reason: `Raw HTML has only ${content.words} words (AI crawlers without JS see almost no content)` });
  }

  if (content.hasMain || content.hasArticle) p4 += 2;
  else m4.push({ pts: 2, reason: 'Missing semantic `<main>` or `<article>` landmark wrapper around primary content' });

  if (content.textRatio >= 0.05) p4 += 1;
  else m4.push({ pts: 1, reason: `Low text-to-HTML ratio (${(content.textRatio * 100).toFixed(1)}% < 5% — heavy inline script/CSS payload)` });

  pillars.push({
    id: 'ssr_readability',
    name: 'Raw HTML / SSR Readability',
    score: Math.min(10, p4),
    max: 10,
    missing: m4,
    details: { words: content.words, textRatio: content.textRatio, hasMain: content.hasMain, hasArticle: content.hasArticle, looksLikeEmptySpa: content.looksLikeEmptySpa },
  });

  // 5. Citation & Answerability Structure (10 pts)
  let p5 = 0;
  const m5 = [];
  if (content.h1Count === 1) p5 += 4;
  else m5.push({ pts: 4, reason: `Expected exactly 1 <h1>, found ${content.h1Count}` });

  if (content.h2Count >= 1) p5 += 3;
  else m5.push({ pts: 3, reason: 'No `<h2>` section headings found (add clear H2 sections for LLM chunking)' });

  if (content.hasListsOrTables) p5 += 2;
  else m5.push({ pts: 2, reason: 'No `<ul>`, `<ol>`, `<dl>`, or `<table>` structures found (lists/tables improve LLM extraction)' });

  if (ld.hasDateModified || Boolean(home.headers['last-modified'])) p5 += 1;
  else m5.push({ pts: 1, reason: 'No freshness timestamp (`dateModified`/`datePublished` in JSON-LD or `Last-Modified` HTTP header)' });

  pillars.push({
    id: 'answerability',
    name: 'Citation & Answerability Structure',
    score: Math.min(10, p5),
    max: 10,
    missing: m5,
    details: { h1Count: content.h1Count, h2Count: content.h2Count, h3Count: content.h3Count, hasListsOrTables: content.hasListsOrTables, hasFreshnessSignal: ld.hasDateModified || Boolean(home.headers['last-modified']) },
  });

  // 6. Technical Indexability & Speed (10 pts)
  let p6 = 0;
  const m6 = [];
  const meta = home.ok ? extractMeta(home.text) : { title: '', metas: {}, canonical: '', lang: '', hasRss: false, hasRelMe: false };
  const xRobots = (home.headers['x-robots-tag'] || '').toLowerCase();
  const metaRobots = (meta.metas.robots || '').toLowerCase();
  const hasNoindex = xRobots.includes('noindex') || metaRobots.includes('noindex');

  if (home.ok && !hasNoindex) p6 += 3;
  else if (hasNoindex) m6.push({ pts: 3, reason: 'Page sends `noindex` (`X-Robots-Tag` or `<meta name="robots">`), blocking search & AI indexing' });
  else m6.push({ pts: 3, reason: `Homepage returned HTTP ${home.status} (${home.error || 'non-200'})` });

  if (meta.title.length >= 10 && meta.title.length <= 70) p6 += 2;
  else if (meta.title.length > 0) {
    p6 += 1;
    m6.push({ pts: 1, reason: `<title> length is ${meta.title.length} chars (ideal: 10-70 chars)` });
  } else {
    m6.push({ pts: 2, reason: 'Missing `<title>` tag' });
  }

  const descLen = (meta.metas.description || '').length;
  if (descLen >= 50) p6 += 2;
  else m6.push({ pts: 2, reason: descLen === 0 ? 'Missing `<meta name="description">` tag' : `<meta name="description"> is too short (${descLen} chars; aim for 50-160 chars)` });

  if (meta.canonical) p6 += 1;
  else m6.push({ pts: 1, reason: 'Missing `<link rel="canonical" href="...">`' });

  if (meta.lang) p6 += 1;
  else m6.push({ pts: 1, reason: 'Missing `<html lang="...">` attribute' });

  if (home.ttfbMs > 0 && home.ttfbMs < 800) p6 += 1;
  else m6.push({ pts: 1, reason: `Slow TTFB (${home.ttfbMs} ms; aim for <800 ms)` });

  pillars.push({
    id: 'indexability',
    name: 'Technical Indexability & Speed',
    score: Math.min(10, p6),
    max: 10,
    missing: m6,
    details: { status: home.status, ttfbMs: home.ttfbMs, title: meta.title, descriptionLength: descLen, canonical: meta.canonical, lang: meta.lang, hasNoindex },
  });

  // 7. Sitemap & Discovery (10 pts)
  let p7 = 0;
  const m7 = [];
  const sitemapValid = sitemap.ok && /<(?:urlset|sitemapindex)\b/i.test(sitemap.text);
  const sitemapUrls = sitemapValid ? (sitemap.text.match(/<loc>/gi) || []).length : 0;
  const sitemapLastmod = sitemapValid && /<lastmod>/i.test(sitemap.text);
  const robotsLinksSitemap = parsedRobots.sitemaps.length > 0;

  if (sitemapValid) p7 += 5;
  else m7.push({ pts: 5, reason: 'Missing or invalid `/sitemap.xml` (serve XML `<urlset>`)' });

  if (robotsLinksSitemap) p7 += 3;
  else m7.push({ pts: 3, reason: 'Add `Sitemap: ' + origin + '/sitemap.xml` line to `/robots.txt`' });

  if (sitemapLastmod) p7 += 2;
  else m7.push({ pts: 2, reason: 'Add `<lastmod>` ISO dates to `/sitemap.xml` entries' });

  pillars.push({
    id: 'sitemap',
    name: 'Sitemap & Multi-Page Discovery',
    score: Math.min(10, p7),
    max: 10,
    missing: m7,
    details: { sitemapValid, urlCount: sitemapUrls, hasLastmod: sitemapLastmod, declaredInRobots: robotsLinksSitemap },
  });

  // 8. Brand & Social Graph (5 pts)
  let p8 = 0;
  const m8 = [];
  if (meta.metas['og:title'] && meta.metas['og:description']) p8 += 2;
  else m8.push({ pts: 2, reason: 'Missing `og:title` and/or `og:description` Open Graph meta tags' });

  if (meta.metas['og:url'] || meta.metas['og:image']) p8 += 1;
  else m8.push({ pts: 1, reason: 'Missing `og:url` and `og:image` meta tags' });

  if (meta.metas['twitter:card']) p8 += 1;
  else m8.push({ pts: 1, reason: 'Missing `<meta name="twitter:card" content="summary_large_image">`' });

  if (meta.hasRelMe || ld.sameAs.length > 0) p8 += 1;
  else m8.push({ pts: 1, reason: 'Missing `rel="me"` links or JSON-LD `sameAs` social profiles' });

  pillars.push({
    id: 'social_graph',
    name: 'Brand & Social Graph',
    score: Math.min(5, p8),
    max: 5,
    missing: m8,
    details: { ogTitle: Boolean(meta.metas['og:title']), ogDesc: Boolean(meta.metas['og:description']), ogImage: Boolean(meta.metas['og:image']), twitterCard: meta.metas['twitter:card'] || null, hasRelMe: meta.hasRelMe },
  });

  // 9. AI Content Negotiation & Feeds (5 pts)
  let p9 = 0;
  const m9 = [];
  const supportsMarkdown = mdCheck.ok && (mdCheck.headers['content-type'] || '').toLowerCase().includes('text/markdown');
  if (supportsMarkdown) p9 += 3;
  else m9.push({ pts: 3, reason: 'Server does not return `Content-Type: text/markdown` when requested with `Accept: text/markdown` (e.g. enable Cloudflare Markdown for Agents or add a Markdown route)' });

  if (llmsDetails.fullPresent || meta.hasRss) {
    p9 += 2;
  } else {
    if (llmsDetails.present && !supportsMarkdown) {
      p9 += 2;
      m9.push({ pts: 0, reason: 'Optional bonus: add `/llms-full.txt` or an RSS/Atom `<link rel="alternate" type="application/rss+xml">` feed' });
    } else {
      m9.push({ pts: 2, reason: 'Missing `/llms-full.txt` and no RSS/Atom feed (`<link rel="alternate" type="application/rss+xml">`)' });
    }
  }
  pillars.push({
    id: 'ai_negotiation',
    name: 'AI Content Negotiation & Feeds',
    score: Math.min(5, p9),
    max: 5,
    missing: m9,
    details: { supportsAcceptMarkdown: supportsMarkdown, hasLlmsFull: llmsDetails.fullPresent, hasRssFeed: meta.hasRss },
  });

  // 10. Trust & E-E-A-T Signals (5 pts)
  let p10 = 0;
  const m10 = [];
  const isHttps = home.finalUrl.startsWith('https://');
  if (isHttps) p10 += 2;
  else m10.push({ pts: 2, reason: 'Site is not served over HTTPS' });

  if (content.trustSignals.about) p10 += 1;
  else m10.push({ pts: 1, reason: 'No visible About / Author / Location signal found in page HTML' });

  if (content.trustSignals.contact) p10 += 1;
  else m10.push({ pts: 1, reason: 'No visible Contact link or `mailto:` address found in page HTML' });

  if (content.trustSignals.privacy || ld.sameAs.length >= 2) p10 += 1;
  else m10.push({ pts: 1, reason: 'No Privacy policy link or verified `sameAs` links found' });

  pillars.push({
    id: 'trust_eeat',
    name: 'Trust & E-E-A-T Signals',
    score: Math.min(5, p10),
    max: 5,
    missing: m10,
    details: { https: isHttps, ...content.trustSignals },
  });

  const totalScore = pillars.reduce((acc, p) => acc + p.score, 0);
  const grade = totalScore >= 90 ? 'A+' : totalScore >= 80 ? 'A' : totalScore >= 70 ? 'B' : totalScore >= 55 ? 'C' : 'D';

  return {
    url: u.href,
    finalUrl: home.finalUrl,
    auditedAt: new Date().toISOString(),
    score: totalScore,
    grade,
    pillars,
  };
}

function bar(score, max, width = 12) {
  const filled = Math.round((score / max) * width);
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
}

function printReport(report) {
  console.log(`\nGEO-CHECK AUDIT  |  ${report.finalUrl}`);
  console.log('='.repeat(68));
  console.log(`SCORE: ${report.score}/100  (Grade ${report.grade})\n`);

  for (const p of report.pillars) {
    const pts = `${String(p.score).padStart(2)}/${String(p.max).padEnd(2)}`;
    console.log(`  ${bar(p.score, p.max)}  ${pts}  ${p.name}`);
  }

  const crawlers = report.pillars.find(p => p.id === 'ai_crawlers')?.details;
  if (crawlers) {
    console.log('\nAI CRAWLERS (robots.txt):');
    console.log(`  Search/Citation : ${crawlers.blockedSearch.length === 0 ? 'ALL ALLOWED' : 'BLOCKED -> ' + crawlers.blockedSearch.join(', ')}`);
    console.log(`  Training Bots   : ${crawlers.blockedTraining.length === 0 ? 'ALL ALLOWED' : 'BLOCKED -> ' + crawlers.blockedTraining.join(', ')}`);
  }

  const gaps = report.pillars.filter(p => p.score < p.max && p.missing.length > 0);
  if (gaps.length > 0) {
    console.log('\nWHAT IS MISSING (TO REACH 100/100):');
    for (const p of gaps) {
      console.log(`  ${p.name} (${p.score}/${p.max}):`);
      for (const item of p.missing) {
        const tag = item.pts > 0 ? `[-${item.pts} pt${item.pts === 1 ? '' : 's'}]` : '[tip]';
        console.log(`    ${tag} ${item.reason}`);
      }
    }
  } else {
    console.log('\nPerfect 100/100 score! No missing items.');
  }
  console.log('');
}

function printCompare(a, b) {
  console.log(`\nGEO-CHECK COMPARE`);
  console.log('='.repeat(74));
  console.log(`  A: ${a.finalUrl} -> ${a.score}/100 (${a.grade})`);
  console.log(`  B: ${b.finalUrl} -> ${b.score}/100 (${b.grade})\n`);
  console.log(`  ${'PILLAR'.padEnd(36)} ${'SITE A'.padStart(8)} ${'SITE B'.padStart(8)} ${'DIFF'.padStart(7)}`);
  console.log('  ' + '-'.repeat(63));
  for (let i = 0; i < a.pillars.length; i++) {
    const pa = a.pillars[i];
    const pb = b.pillars[i];
    const diff = pa.score - pb.score;
    const diffStr = diff > 0 ? `+${diff}` : `${diff}`;
    console.log(
      `  ${pa.name.padEnd(36)} ${`${pa.score}/${pa.max}`.padStart(8)} ${`${pb.score}/${pb.max}`.padStart(8)} ${diffStr.padStart(7)}`
    );
  }

  for (const [label, rep] of [['SITE A', a], ['SITE B', b]]) {
    const gaps = rep.pillars.filter(p => p.score < p.max && p.missing.length > 0);
    if (gaps.length > 0) {
      console.log(`\nMISSING FOR ${label} (${rep.finalUrl} -> ${rep.score}/100):`);
      for (const p of gaps) {
        console.log(`  ${p.name} (${p.score}/${p.max}):`);
        for (const item of p.missing) {
          const tag = item.pts > 0 ? `[-${item.pts} pt${item.pts === 1 ? '' : 's'}]` : '[tip]';
          console.log(`    ${tag} ${item.reason}`);
        }
      }
    }
  }
  console.log('');
}

// CLI entry
const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(`geo-check v1.1.0 - 10-pillar AI Search / GEO live website auditor

Usage:
  node audit.mjs <url> [options]

Options:
  --json               Output machine-readable JSON
  --compare <url2>     Compare two websites side by side
  --no-link-check      Skip live HTTP checks on links inside llms.txt`);
  process.exit(0);
}

const jsonMode = args.includes('--json');
const noLinkCheck = args.includes('--no-link-check');
const compareIdx = args.indexOf('--compare');
const compareUrl = compareIdx !== -1 ? args[compareIdx + 1] : null;
const targetUrl = args.find((a, i) => !a.startsWith('--') && (compareIdx === -1 || i !== compareIdx + 1));

if (!targetUrl) {
  console.error('Error: please provide a target URL.');
  process.exit(1);
}

const mainReport = await auditSite(targetUrl, { noLinkCheck });
if (compareUrl) {
  const otherReport = await auditSite(compareUrl, { noLinkCheck });
  if (jsonMode) {
    console.log(JSON.stringify({ primary: mainReport, competitor: otherReport }, null, 2));
  } else {
    printCompare(mainReport, otherReport);
  }
} else if (jsonMode) {
  console.log(JSON.stringify(mainReport, null, 2));
} else {
  printReport(mainReport);
}
