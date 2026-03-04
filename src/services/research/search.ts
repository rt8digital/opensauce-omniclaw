/**
 * Multi-Engine Search Service
 * Supports DuckDuckGo, Tavily, Brave Search, and custom APIs
 */

import type { SearchResult, SearchEngineConfig } from './types.ts';

const PROXIES = [
    (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
    // (url: string) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}` // Often slow, use as last resort below if needed
];

async function fetchWithProxy(targetUrl: string): Promise<Response> {
    let lastError = null;
    for (const proxyFn of PROXIES) {
        try {
            const url = proxyFn(targetUrl);
            const response = await fetch(url);
            if (!response.ok) {
                lastError = new Error(`Proxy HTTP ${response.status}`);
                continue;
            }
            return response;
        } catch (err) {
            lastError = err;
            continue;
        }
    }
    throw lastError || new Error("All proxies failed");
}

/**
 * Search using DuckDuckGo HTML scraping (default fallback)
 */
async function searchDuckDuckGo(query: string, maxResults: number = 10): Promise<SearchResult[]> {
    try {
        const targetUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
        const response = await fetchWithProxy(targetUrl);
        const html = await response.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const results = doc.querySelectorAll('.result');

        return Array.from(results).slice(0, maxResults).map((result) => ({
            title: result.querySelector('.result__title')?.textContent?.trim() || '',
            snippet: result.querySelector('.result__snippet')?.textContent?.trim() || '',
            url: result.querySelector('.result__url')?.textContent?.trim() || '',
            source: 'DuckDuckGo',
        })).filter(r => r.title && r.snippet);
    } catch (error) {
        console.warn('[Search] DuckDuckGo search failed:', error);
        return [];
    }
}

/**
 * Search using Tavily API (production-grade)
 */
async function searchTavily(query: string, apiKey: string, maxResults: number = 10): Promise<SearchResult[]> {
    try {
        const response = await fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                api_key: apiKey,
                query,
                search_depth: 'advanced',
                max_results: maxResults,
                include_answer: true,
                include_raw_content: false,
            }),
        });

        const data = await response.json();
        return (data.results || []).map((r: any) => ({
            title: r.title || '',
            url: r.url || '',
            snippet: r.content || '',
            source: 'Tavily',
            relevanceScore: r.score,
        }));
    } catch (error) {
        console.warn('[Search] Tavily search failed:', error);
        return [];
    }
}

/**
 * Search using Brave Search API
 */
async function searchBrave(query: string, apiKey: string, maxResults: number = 10): Promise<SearchResult[]> {
    try {
        const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
        const response = await fetch(url, {
            headers: {
                'Accept': 'application/json',
                'Accept-Encoding': 'gzip',
                'X-Subscription-Token': apiKey,
            },
        });

        const data = await response.json();
        return (data.web?.results || []).map((r: any) => ({
            title: r.title || '',
            url: r.url || '',
            snippet: r.description || '',
            source: 'Brave Search',
        }));
    } catch (error) {
        console.warn('[Search] Brave search failed:', error);
        return [];
    }
}

/**
 * Multi-engine search with fallback chain
 */
export async function multiSearch(
    query: string,
    configs: SearchEngineConfig[] = [],
    maxResults: number = 10
): Promise<SearchResult[]> {
    // Try configured engines first
    for (const config of configs) {
        let results: SearchResult[] = [];

        switch (config.type) {
            case 'tavily':
                if (config.apiKey) results = await searchTavily(query, config.apiKey, maxResults);
                break;
            case 'brave':
                if (config.apiKey) results = await searchBrave(query, config.apiKey, maxResults);
                break;
        }

        if (results.length > 0) return results;
    }

    // Fallback to DuckDuckGo
    return searchDuckDuckGo(query, maxResults);
}

/**
 * Extract content from a URL using AI Browser or CORS proxy
 */
export async function extractPageContent(url: string): Promise<{ title: string; text: string; links: { text: string; href: string }[] }> {
    try {
        const response = await fetchWithProxy(url);
        const html = await response.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        doc.querySelectorAll('script, style, nav, footer, header, aside, iframe, noscript').forEach(el => el.remove());

        const title = doc.querySelector('title')?.textContent?.trim() || url;
        const mainContent = doc.querySelector('main, article, .content, #content, .post-content, .entry-content') || doc.body;
        const text = mainContent.textContent?.replace(/\s+/g, ' ').trim() || '';

        const links = Array.from(doc.querySelectorAll('a[href]'))
            .slice(0, 30)
            .map(a => ({
                text: a.textContent?.trim() || '',
                href: a.getAttribute('href') || '',
            }))
            .filter(l => l.text && l.href && !l.href.startsWith('#'));

        return { title, text: text.slice(0, 10000), links };
    } catch (error: any) {
        return { title: url, text: `Failed to extract content: ${error.message}`, links: [] };
    }
}
