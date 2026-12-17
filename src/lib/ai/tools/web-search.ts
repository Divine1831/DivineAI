import { searchConfig } from "@/lib/env";
import { ProviderError } from "@/lib/ai/providers/types";
import type { Citation } from "@/lib/types";

export interface WebSearchResult {
  query: string;
  provider: "tavily" | "serper" | "brave";
  answer?: string;
  results: Citation[];
  searchedAt: string;
}

export function isWebSearchConfigured(): boolean {
  return Boolean(searchConfig.apiKey);
}

/**
 * Real web search through a configured provider (Tavily, Serper or Brave).
 * Results are returned exactly as the provider supplied them — never fabricated.
 */
export async function webSearch(query: string, maxResults = 5, signal?: AbortSignal): Promise<WebSearchResult> {
  if (!searchConfig.apiKey) {
    throw new ProviderError(
      "Web search is not configured on this server. Set WEB_SEARCH_API_KEY (Tavily, Serper or Brave) to enable Research mode.",
      503,
      "search_not_configured",
    );
  }
  const cleanQuery = query.trim().slice(0, 300);
  if (cleanQuery.length < 2) throw new ProviderError("Search query is too short.", 400, "invalid_query");
  const provider = searchConfig.provider;

  try {
    if (provider === "serper") return await searchSerper(cleanQuery, maxResults, signal);
    if (provider === "brave") return await searchBrave(cleanQuery, maxResults, signal);
    return await searchTavily(cleanQuery, maxResults, signal);
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(`Web search failed: ${(error as Error).message}`, 502, "search_failed");
  }
}

async function searchTavily(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchResult> {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${searchConfig.apiKey}` },
    signal,
    body: JSON.stringify({ query, max_results: maxResults, search_depth: "advanced", include_answer: true }),
  });
  if (!response.ok) throw new ProviderError(`Tavily search returned HTTP ${response.status}.`, 502, "search_failed");
  const data = (await response.json()) as {
    answer?: string;
    results?: { title?: string; url?: string; content?: string; published_date?: string }[];
  };
  return {
    query,
    provider: "tavily",
    answer: data.answer,
    results: (data.results ?? []).slice(0, maxResults).map((item) => ({
      title: item.title ?? item.url ?? "Untitled result",
      url: item.url ?? "",
      snippet: item.content,
      publishedAt: item.published_date,
      source: hostname(item.url),
    })),
    searchedAt: new Date().toISOString(),
  };
}

async function searchSerper(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchResult> {
  const response = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-KEY": searchConfig.apiKey! },
    signal,
    body: JSON.stringify({ q: query, num: maxResults }),
  });
  if (!response.ok) throw new ProviderError(`Serper search returned HTTP ${response.status}.`, 502, "search_failed");
  const data = (await response.json()) as {
    organic?: { title?: string; link?: string; snippet?: string; date?: string }[];
    answerBox?: { answer?: string; snippet?: string };
  };
  return {
    query,
    provider: "serper",
    answer: data.answerBox?.answer ?? data.answerBox?.snippet,
    results: (data.organic ?? []).slice(0, maxResults).map((item) => ({
      title: item.title ?? item.link ?? "Untitled result",
      url: item.link ?? "",
      snippet: item.snippet,
      publishedAt: item.date,
      source: hostname(item.link),
    })),
    searchedAt: new Date().toISOString(),
  };
}

async function searchBrave(query: string, maxResults: number, signal?: AbortSignal): Promise<WebSearchResult> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json", "X-Subscription-Token": searchConfig.apiKey! },
    signal,
  });
  if (!response.ok) throw new ProviderError(`Brave search returned HTTP ${response.status}.`, 502, "search_failed");
  const data = (await response.json()) as {
    web?: { results?: { title?: string; url?: string; description?: string; page_age?: string }[] };
  };
  return {
    query,
    provider: "brave",
    results: (data.web?.results ?? []).slice(0, maxResults).map((item) => ({
      title: item.title ?? item.url ?? "Untitled result",
      url: item.url ?? "",
      snippet: item.description,
      publishedAt: item.page_age,
      source: hostname(item.url),
    })),
    searchedAt: new Date().toISOString(),
  };
}

function hostname(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

export const webSearchToolDefinition = {
  name: "web_search",
  description:
    "Search the public web for current, factual information. Returns real result titles, URLs, snippets and publication dates. Use it for anything time-sensitive, for verifying facts, and whenever the user asks for research or sources.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "A focused search query (max 300 characters)." },
      maxResults: { type: "number", description: "Number of results to return, 1-10. Defaults to 5." },
    },
    required: ["query"],
  },
} as const;
