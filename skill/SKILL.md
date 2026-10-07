---
name: llmscore-audit
description: Audit any website for AI search readiness (llms.txt, JSON-LD, robots, content gaps, AI visibility) using LLMScore, interpret the 0-100 score, and apply ranked fixes.
---

# LLMScore AI Search Readiness Audit

## Trigger

Use this skill when the user wants to:
- Check if a site is visible to AI search engines (ChatGPT, Perplexity, Claude, Google AI Overviews)
- Improve a site's "AI SEO" / GEO (generative engine optimization)
- Find why AI assistants don't cite or mention a site/brand
- Audit llms.txt, JSON-LD, robots.txt for AI crawlers

## Thinking Frame

An LLMScore audit answers one question: **can an AI crawler read, understand, and attribute this site?**

The 11 categories split into three layers:
1. **Access** (robots, sitemap, canonicals) - can crawlers reach the content?
2. **Understanding** (llms.txt, llms-full.txt, JSON-LD, OG cards) - can they parse what it means?
3. **Content quality** (extractability, internal links, AI visibility, content gaps) - is it worth citing?

Fix access and understanding issues first - they're binary blockers. Content quality issues are incremental improvements.

## Process

### 1. Run the audit
Call the MCP tool `llmscore_audit` with the site URL:
```
llmscore_audit(url: "example.com")
```
Or run a single category for a targeted check:
```
llmscore_category(url: "example.com", category: "json-ld")
```

Categories: llms-txt, llms-full, json-ld, robots, extractability, sitemap, canonicals, og-cards, internal-links, ai-visibility, content-gaps

### 2. Interpret the score
- **80+**: strong - polish remaining warnings
- **60-79**: needs work - fix critical issues first (they're ranked in topFixes)
- **Below 60**: at risk - multiple structural problems; work through topFixes in order

The `topFixes` array is ranked by impact (category weight x severity x category score deficit). Start at the top.

### 3. Get detailed fix instructions
For any issue that needs more detail:
```
llmscore_fix(url: "example.com", category: "llms-txt", issueIndex: 0)
```
Returns the fix instructions, often with code examples / before-after.

### 4. Apply the fixes
For web-repo fixes (llms.txt, robots.txt, sitemap.xml, JSON-LD, canonicals, OG tags), the hosted app at https://llmscore.io can open a GitHub PR with the fixes pre-generated. For manual application, use the fix instructions from step 3.

### 5. Re-audit
Re-run `llmscore_audit` after applying fixes to verify the score moved. Note: results are cached 1 hour.

## Anti-Patterns

- **Don't fix warnings before criticals** - always follow the topFixes ranking order
- **Don't ignore a zero-score category** - a 0 in robots or llms.txt blocks everything downstream
- **Don't trust client-side rendering** - if extractability flags a JS-only shell, that content is invisible to most AI crawlers regardless of everything else
- **Don't create llms.txt without fixing broken URLs first** - stale links in llms.txt teach crawlers to distrust the file

## Verification Gate

Before reporting results to the user:
- Overall score and the three weakest categories are stated
- Each recommended fix maps to a specific issue found (not generic SEO advice)
- Any category scoring 0 or critical-severity issues are explicitly flagged

## MCP Setup

Add to the MCP client config:
```json
{
  "mcpServers": {
    "llmscore": {
      "command": "npx",
      "args": ["tsx", "path/to/mcp-server/index.ts"],
      "env": {
        "LLMSCORE_API_URL": "https://llmscore.io"
      }
    }
  }
}
```

If the MCP server is unavailable, the audit API can be called directly:
```
curl -X POST https://llmscore.io/api/audit -H "content-type: application/json" -d '{"url": "example.com"}'
```
