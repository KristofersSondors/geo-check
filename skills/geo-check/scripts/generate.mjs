#!/usr/bin/env node
/**
 * geo-generate: Crawls a live URL and drafts starter llms.txt, robots.txt, and JSON-LD schema.
 * Zero external dependencies. Requires Node 18+.
 *
 * Usage:
 *   node generate.mjs <url> [--block-training]
 */

const args = process.argv.slice(2);
const blockTraining = args.includes('--block-training');
const rawUrl = args.find(a => !a.startsWith('--'));

if (!rawUrl || args.includes('--help') || args.includes('-h')) {
  console.log(`geo-generate v1.0.0 — Draft llms.txt, robots.txt, and JSON-LD from a live URL

Usage:
  node generate.mjs <url> [--block-training]`);
  process.exit(0);
}

const target = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl);
const res = await fetch(target.href, {
  headers: { 'user-agent': 'geo-check/1.0 (+https://github.com/KristofersSondors/geo-check)' },
});
const html = await res.text();

const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || target.hostname).replace(/\s+/g, ' ').trim();
const desc = (
  html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ||
  html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i)?.[1] ||
  `Official website for ${title}.`
).trim();

const links = [];
const seen = new Set();
for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
  const href = m[1].trim();
  const label = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  if (!label || label.length > 60) continue;
  try {
    const abs = new URL(href, target.origin);
    if (abs.origin === target.origin && !seen.has(abs.href) && abs.pathname !== '/') {
      seen.add(abs.href);
      links.push({ label, url: abs.href });
    }
  } catch {}
}

const sameAs = [];
for (const m of html.matchAll(/href=["'](https?:\/\/(?:www\.)?(?:github\.com|linkedin\.com|x\.com|twitter\.com|instagram\.com)\/[^"'#?]+)["']/gi)) {
  if (!sameAs.includes(m[1])) sameAs.push(m[1]);
}

console.log('================ llms.txt ================');
console.log(`# ${title}\n`);
console.log(`> ${desc}\n`);
console.log('## Key Pages');
console.log(`- [Home](${target.origin}/): Main overview page`);
for (const l of links.slice(0, 12)) {
  console.log(`- [${l.label}](${l.url})`);
}
if (sameAs.length) {
  console.log('\n## Profiles');
  for (const s of sameAs) console.log(`- ${s}`);
}

console.log('\n================ robots.txt ================');
console.log('User-agent: *');
console.log('Allow: /\n');
console.log('# Explicitly welcome AI search & citation bots');
for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'PerplexityBot']) {
  console.log(`User-agent: ${bot}\nAllow: /\n`);
}
if (blockTraining) {
  console.log('# Block AI model training crawlers while keeping AI search visibility');
  for (const bot of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot']) {
    console.log(`User-agent: ${bot}\nDisallow: /\n`);
  }
}
console.log(`Sitemap: ${target.origin}/sitemap.xml`);

console.log('\n================ JSON-LD Schema ================');
const schema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${target.origin}/#organization`,
      name: title,
      url: `${target.origin}/`,
      description: desc,
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      '@type': 'WebSite',
      '@id': `${target.origin}/#website`,
      url: `${target.origin}/`,
      name: title,
      description: desc,
      publisher: { '@id': `${target.origin}/#organization` },
    },
  ],
};
console.log(`<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`);
