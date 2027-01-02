"use strict";

const { fail } = require("./commands");

// Search is explicit. Only the query goes to the search service. Never fetch
// result URLs or let a search result request a WhatsApp action.
async function webSearch(query) {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) fail("Set BRAVE_SEARCH_API_KEY in the host environment for web search.");
  if (!query || query.length > 400) fail("Enter a search query of up to 400 characters.");
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.search = new URLSearchParams({ q: query, count: "5", safesearch: "strict", text_decorations: "false" });
  let results;
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "X-Subscription-Token": key },
      redirect: "error", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error();
    results = (await response.json()).web?.results;
  } catch { fail("Search request failed. Check the service credentials and quota."); }
  const sources = [];
  for (const item of Array.isArray(results) ? results.slice(0,5) : []) {
    let link;
    try { link = new URL(item.url); } catch { continue; }
    if (link.protocol !== "https:" || link.username || link.password || link.href.length > 700) continue;
    sources.push({ title: String(item.title || link.hostname).slice(0,150),
      snippet: String(item.description || "").slice(0,600), url: link.href });
  }
  if (!sources.length) fail("No usable results for that query.");
  return sources;
}

module.exports = { webSearch };
