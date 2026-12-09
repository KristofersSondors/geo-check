# Schema.org JSON-LD `@graph` Templates for GEO

Always connect entities with `@id` references inside a single `@graph` array so LLMs and knowledge graphs resolve authorship, brand identity, and product ownership cleanly.

## 1. Organization + WebSite (Agency / SaaS)
```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://example.com/#organization",
      "name": "Example Corp",
      "url": "https://example.com/",
      "logo": "https://example.com/logo.png",
      "description": "Concise factual description of what the company builds and who it serves.",
      "sameAs": [
        "https://github.com/example",
        "https://www.linkedin.com/company/example"
      ]
    },
    {
      "@type": "WebSite",
      "@id": "https://example.com/#website",
      "url": "https://example.com/",
      "name": "Example Corp",
      "publisher": { "@id": "https://example.com/#organization" }
    }
  ]
}
</script>
```

## 2. Person + WebSite (Developer / Founder Portfolio)
```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Person",
      "@id": "https://example.dev/#person",
      "name": "Jane Doe",
      "url": "https://example.dev/",
      "jobTitle": "Software Engineer",
      "homeLocation": { "@type": "Place", "name": "Rīga, Latvia" },
      "knowsAbout": ["Rust", "TypeScript", "Python"],
      "sameAs": [
        "https://github.com/janedoe",
        "https://www.linkedin.com/in/janedoe"
      ]
    },
    {
      "@type": "WebSite",
      "@id": "https://example.dev/#website",
      "url": "https://example.dev/",
      "name": "Jane Doe",
      "author": { "@id": "https://example.dev/#person" }
    }
  ]
}
</script>
```

## 3. FAQPage (High-Citation Q&A Blocks)
```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "What does Example do?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Example provides a factual, self-contained 1-2 sentence answer that an AI assistant can quote directly."
      }
    }
  ]
}
</script>
```
