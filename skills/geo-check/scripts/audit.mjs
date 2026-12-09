#!/usr/bin/env node
/**
 * geo-check: 10-pillar Generative Engine Optimization (GEO) live website auditor.
 * Zero external dependencies. Requires Node 18+.
 *
 * Usage:
 *   node audit.mjs <url> [--json] [--compare <url2>] [--no-link-check]
 */

const UA = 'geo-check/1.0 (+https://github.com/KristofersSondors/geo-check)';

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
    // Longest matching prefix wins; Allow beats Disallow on tie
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
      const parsed = JSON.parse(raw);
      blocks.push(parsed);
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
    if (node['@type']) {
      entities.push(node);
    }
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
  const findings = [];

  // 1. llms.txt & llms-full.txt (15 pts)
  let p1 = 0;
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
    if (llmsDetails.hasSummary) p1 += 2;
    if (llmsDetails.hasSections && links.length > 0) p1 += 2;
    if (llmsDetails.bytes <= 50000) p1 += 1;
    else findings.push({ severity: 'warn', pillar: 'llms.txt', msg: `llms.txt is ${Math.round(llmsDetails.bytes / 1024)} KB (>50 KB may exceed LLM context budgets).` });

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
      else findings.push({ severity: 'fail', pillar: 'llms.txt', msg: `Found ${llmsDetails.brokenLinks.length} broken link(s) inside llms.txt.` });
    } else {
      p1 += 2;
    }
  } else {
    findings.push({ severity: 'fail', pillar: 'llms.txt', msg: 'Missing /llms.txt. Add a structured llmstxt.org file so AI assistants accurately summarize your site.' });
  }
  pillars.push({ id: 'llms_txt', name: 'llms.txt & Spec Validation', score: Math.min(15, p1), max: 15, details: llmsDetails });

  // 2. AI Crawler Access in robots.txt (15 pts)
  let p2 = 0;
  const robotsPresent = robots.ok && !/^<!doctype html/i.test(robots.text.trim());
  const parsedRobots = robotsPresent ? parseRobotsTxt(robots.text) : { sitemaps: [], evaluateBot: () => 'allowed' };
  const searchBots = Object.fromEntries(AI_SEARCH_BOTS.map(b => [b, parsedRobots.evaluateBot(b, u.pathname)]));
  const trainingBots = Object.fromEntries(AI_TRAINING_BOTS.map(b => [b, parsedRobots.evaluateBot(b, u.pathname)]));
  const blockedSearch = Object.entries(searchBots).filter(([, v]) => v === 'blocked').map(([k]) => k);
  const blockedTraining = Object.entries(trainingBots).filter(([, v]) => v === 'blocked').map(([k]) => k);

  if (robotsPresent) p2 += 3;
  else findings.push({ severity: 'warn', pillar: 'robots.txt', msg: 'No /robots.txt found. Add one with explicit Allow rules and a Sitemap directive.' });

  if (blockedSearch.length === 0) {
    p2 += 12;
  } else {
    const ratio = (AI_SEARCH_BOTS.length - blockedSearch.length) / AI_SEARCH_BOTS.length;
    p2 += Math.round(12 * ratio);
    findings.push({ severity: 'fail', pillar: 'robots.txt', msg: `AI search/citation bots blocked: ${blockedSearch.join(', ')}.` });
  }
  pillars.push({
    id: 'ai_crawlers',
    name: 'AI Search vs Training Crawlers',
    score: Math.min(15, p2),
    max: 15,
    details: { robotsPresent, searchBots, trainingBots, blockedSearch, blockedTraining, sitemapsInRobots: parsedRobots.sitemaps },
  });

  // 3. Entity Graph & JSON-LD (15 pts)
  let p3 = 0;
  const ld = home.ok ? extractJsonLd(home.text) : { blockCount: 0, errors: [], entities: [], types: [], ids: [], sameAs: [], hasDateModified: false };
  if (ld.blockCount > 0 && ld.errors.length === 0) p3 += 5;
  else if (ld.errors.length > 0) findings.push({ severity: 'fail', pillar: 'Schema.org', msg: `Invalid JSON-LD syntax: ${ld.errors[0]}` });
  else findings.push({ severity: 'fail', pillar: 'Schema.org', msg: 'No JSON-LD structured data found. Add Person/Organization + WebSite @graph schema.' });

  if (ld.types.some(t => ['Person', 'Organization', 'LocalBusiness', 'SoftwareApplication', 'Product'].includes(t))) p3 += 4;
  if (ld.ids.length > 0 && ld.entities.length >= 2) p3 += 3;
  if (ld.sameAs.length >= 2) p3 += 3;
  else if (ld.blockCount > 0) findings.push({ severity: 'warn', pillar: 'Schema.org', msg: 'Add sameAs authority links (GitHub, LinkedIn, Wikidata) to strengthen entity disambiguation.' });

  pillars.push({
    id: 'schema_graph',
    name: 'Entity Graph & JSON-LD Depth',
    score: Math.min(15, p3),
    max: 15,
    details: { blockCount: ld.blockCount, types: ld.types, entityIds: ld.ids, sameAsCount: ld.sameAs.length, errors: ld.errors },
  });

  // 4. Raw HTML / SSR Readability (10 pts)
  let p4 = 0;
  const content = home.ok ? analyzeContent(home.text) : { words: 0, textRatio: 0, h1Count: 0, h2Count: 0, h3Count: 0, hasMain: false, hasArticle: false, hasListsOrTables: false, looksLikeEmptySpa: false, trustSignals: {} };
  if (!content.looksLikeEmptySpa) p4 += 4;
  else findings.push({ severity: 'fail', pillar: 'SSR Readability', msg: 'Page appears to be an empty client-side SPA shell. Enable SSR or prerendering so AI crawlers see content.' });

  if (content.words >= 80) p4 += 3;
  else if (content.words >= 30) p4 += 2;
  else findings.push({ severity: 'warn', pillar: 'SSR Readability', msg: `Very low raw HTML word count (${content.words} words).` });

  if (content.hasMain || content.hasArticle) p4 += 2;
  if (content.textRatio >= 0.05) p4 += 1;
  pillars.push({
    id: 'ssr_readability',
    name: 'Raw HTML / SSR Readability',
    score: Math.min(10, p4),
    max: 10,
    details: { words: content.words, textRatio: content.textRatio, hasMain: content.hasMain, hasArticle: content.hasArticle, looksLikeEmptySpa: content.looksLikeEmptySpa },
  });

  // 5. Citation & Answerability Structure (10 pts)
  let p5 = 0;
  if (content.h1Count === 1) p5 += 4;
  else findings.push({ severity: 'warn', pillar: 'Answerability', msg: `Expected 1 <h1>, found ${content.h1Count}.` });
  if (content.h2Count >= 1) p5 += 3;
  if (content.hasListsOrTables) p5 += 2;
  if (ld.hasDateModified || Boolean(home.headers['last-modified'])) p5 += 1;
  pillars.push({
    id: 'answerability',
    name: 'Citation & Answerability Structure',
    score: Math.min(10, p5),
    max: 10,
    details: { h1Count: content.h1Count, h2Count: content.h2Count, h3Count: content.h3Count, hasListsOrTables: content.hasListsOrTables, hasFreshnessSignal: ld.hasDateModified || Boolean(home.headers['last-modified']) },
  });

  // 6. Technical Indexability & Latency (10 pts)
  let p6 = 0;
  const meta = home.ok ? extractMeta(home.text) : { title: '', metas: {}, canonical: '', lang: '', hasRss: false, hasRelMe: false };
  const xRobots = (home.headers['x-robots-tag'] || '').toLowerCase();
  const metaRobots = (meta.metas.robots || '').toLowerCase();
  const hasNoindex = xRobots.includes('noindex') || metaRobots.includes('noindex');

  if (home.ok && !hasNoindex) p6 += 3;
  else if (hasNoindex) findings.push({ severity: 'fail', pillar: 'Indexability', msg: 'Page has a noindex directive blocking search & AI indexing.' });

  if (meta.title.length >= 10 && meta.title.length <= 70) p6 += 2;
  else if (meta.title.length > 0) p6 += 1;
  else findings.push({ severity: 'fail', pillar: 'Indexability', msg: 'Missing <title> tag.' });

  if ((meta.metas.description || '').length >= 50) p6 += 2;
  else findings.push({ severity: 'warn', pillar: 'Indexability', msg: 'Missing or very short <meta name="description">.' });

  if (meta.canonical) p6 += 1;
  if (meta.lang) p6 += 1;
  if (home.ttfbMs > 0 && home.ttfbMs < 800) p6 += 1;
  pillars.push({
    id: 'indexability',
    name: 'Technical Indexability & Speed',
    score: Math.min(10, p6),
    max: 10,
    details: { status: home.status, ttfbMs: home.ttfbMs, title: meta.title, descriptionLength: (meta.metas.description || '').length, canonical: meta.canonical, lang: meta.lang, hasNoindex },
  });

  // 7. Sitemap & Discovery (10 pts)
  let p7 = 0;
  const sitemapValid = sitemap.ok && /<(?:urlset|sitemapindex)\b/i.test(sitemap.text);
  const sitemapUrls = sitemapValid ? (sitemap.text.match(/<loc>/gi) || []).length : 0;
  const sitemapLastmod = sitemapValid && /<lastmod>/i.test(sitemap.text);
  const robotsLinksSitemap = parsedRobots.sitemaps.length > 0;
  if (sitemapValid) p7 += 5;
  else findings.push({ severity: 'warn', pillar: 'Sitemap', msg: 'No valid /sitemap.xml found.' });
  if (robotsLinksSitemap) p7 += 3;
  if (sitemapLastmod) p7 += 2;
  pillars.push({
    id: 'sitemap',
    name: 'Sitemap & Multi-Page Discovery',
    score: Math.min(10, p7),
    max: 10,
    details: { sitemapValid, urlCount: sitemapUrls, hasLastmod: sitemapLastmod, declaredInRobots: robotsLinksSitemap },
  });

  // 8. Brand & Social Graph (5 pts)
  let p8 = 0;
  if (meta.metas['og:title'] && meta.metas['og:description']) p8 += 2;
  if (meta.metas['og:url'] || meta.metas['og:image']) p8 += 1;
  if (meta.metas['twitter:card']) p8 += 1;
  if (meta.hasRelMe || ld.sameAs.length > 0) p8 += 1;
  pillars.push({
    id: 'social_graph',
    name: 'Brand & Social Graph',
    score: Math.min(5, p8),
    max: 5,
    details: { ogTitle: Boolean(meta.metas['og:title']), ogDesc: Boolean(meta.metas['og:description']), ogImage: Boolean(meta.metas['og:image']), twitterCard: meta.metas['twitter:card'] || null, hasRelMe: meta.hasRelMe },
  });

  // 9. AI Content Negotiation & Feeds (5 pts)
  let p9 = 0;
  const supportsMarkdown = mdCheck.ok && (mdCheck.headers['content-type'] || '').toLowerCase().includes('text/markdown');
  if (supportsMarkdown) p9 += 3;
  if (llmsDetails.fullPresent) p9 += 2;
  if (meta.hasRss) p9 += 2;
  if (llmsDetails.present && p9 === 0) p9 += 2;
  pillars.push({
    id: 'ai_negotiation',
    name: 'AI Content Negotiation & Feeds',
    score: Math.min(5, p9),
    max: 5,
    details: { supportsAcceptMarkdown: supportsMarkdown, hasLlmsFull: llmsDetails.fullPresent, hasRssFeed: meta.hasRss },
  });

  // 10. Trust & E-E-A-T Signals (5 pts)
  let p10 = 0;
  const isHttps = home.finalUrl.startsWith('https://');
  if (isHttps) p10 += 2;
  if (content.trustSignals.about) p10 += 1;
  if (content.trustSignals.contact) p10 += 1;
  if (content.trustSignals.privacy || ld.sameAs.length >= 2) p10 += 1;
  pillars.push({
    id: 'trust_eeat',
    name: 'Trust & E-E-A-T Signals',
    score: Math.min(5, p10),
    max: 5,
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
    findings,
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

  if (report.findings.length > 0) {
    console.log('\nACTIONABLE FINDINGS:');
    for (const f of report.findings) {
      const icon = f.severity === 'fail' ? '[FAIL]' : '[WARN]';
      console.log(`  ${icon} (${f.pillar}) ${f.msg}`);
    }
  } else {
    console.log('\nNo critical issues found.');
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
  console.log('');
}

// CLI entry
const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(`geo-check v1.0.0 — 10-pillar AI Search / GEO live website auditor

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
