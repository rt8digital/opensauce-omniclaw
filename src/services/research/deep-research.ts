/**
 * Deep Research Engine
 * Multi-step iterative research with source synthesis and citation tracking
 */

import { multiSearch, extractPageContent } from './search.ts';
import type {
    ResearchResult,
    ResearchFinding,
    Citation,
    ResearchOptions,
    SearchResult,
    SearchEngineConfig,
} from './types.ts';
import type { ToolResult } from '../tools.ts';

const DEFAULT_OPTIONS: ResearchOptions = {
    depth: 'standard',
    sources: ['web'],
    maxSources: 10,
    maxBrowsePages: 5,
    includeRawContent: false,
};

const DEPTH_CONFIG = {
    quick: { searchQueries: 1, browsPages: 2, maxSources: 5 },
    standard: { searchQueries: 3, browsPages: 5, maxSources: 10 },
    comprehensive: { searchQueries: 5, browsPages: 10, maxSources: 20 },
};

/**
 * Decompose a research topic into sub-questions
 */
function decomposeQuery(topic: string, depth: string): string[] {
    const queries = [topic];

    if (depth === 'quick') return queries;

    // Generate related queries by adding common research suffixes
    const suffixes = [
        'latest developments',
        'expert analysis',
        'statistics data',
        'comparison alternatives',
        'best practices',
    ];

    const selectedSuffixes = depth === 'comprehensive' ? suffixes : suffixes.slice(0, 2);

    for (const suffix of selectedSuffixes) {
        queries.push(`${topic} ${suffix}`);
    }

    return queries;
}

/**
 * Perform deep research on a topic
 */
export async function deepResearch(
    topic: string,
    options: Partial<ResearchOptions> = {},
    searchConfigs: SearchEngineConfig[] = [],
    onProgress?: (status: string) => void
): Promise<ResearchResult> {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const depthConfig = DEPTH_CONFIG[opts.depth];

    const allSearchResults: SearchResult[] = [];
    const findings: ResearchFinding[] = [];
    const citations: Citation[] = [];
    let citationId = 1;

    onProgress?.(`Starting ${opts.depth} research on: ${topic}`);

    // Phase 1: Multi-query search
    const subQueries = decomposeQuery(topic, opts.depth);
    onProgress?.(`Searching ${subQueries.length} queries...`);

    for (const query of subQueries.slice(0, depthConfig.searchQueries)) {
        const results = await multiSearch(query, searchConfigs, Math.ceil(depthConfig.maxSources / subQueries.length));
        allSearchResults.push(...results);
    }

    // Deduplicate by URL
    const uniqueResults = new Map<string, SearchResult>();
    for (const result of allSearchResults) {
        if (result.url && !uniqueResults.has(result.url)) {
            uniqueResults.set(result.url, result);
        }
    }
    const dedupedResults = Array.from(uniqueResults.values()).slice(0, depthConfig.maxSources);

    onProgress?.(`Found ${dedupedResults.length} unique sources. Analyzing...`);

    // Phase 2: Browse top results for deeper content
    const pagesBrowsed: { url: string; title: string; content: string }[] = [];

    for (const result of dedupedResults.slice(0, depthConfig.browsPages)) {
        onProgress?.(`Reading: ${result.title.slice(0, 60)}...`);
        try {
            const page = await extractPageContent(result.url);
            pagesBrowsed.push({
                url: result.url,
                title: page.title || result.title,
                content: page.text.slice(0, 3000),
            });
        } catch {
            // Skip failed pages
        }
    }

    // Phase 3: Extract findings from search results and page content
    onProgress?.('Synthesizing findings...');

    // From search snippets
    for (const result of dedupedResults) {
        if (result.snippet && result.snippet.length > 20) {
            findings.push({
                claim: result.snippet.slice(0, 200),
                evidence: result.snippet,
                source: result.title,
                url: result.url,
                confidence: result.relevanceScore && result.relevanceScore > 0.7 ? 'high' : 'medium',
            });

            citations.push({
                id: citationId++,
                text: result.title,
                url: result.url,
                title: result.title,
                accessedAt: Date.now(),
            });
        }
    }

    // From browsed pages - extract key sentences
    for (const page of pagesBrowsed) {
        const sentences = page.content
            .split(/[.!?]+/)
            .filter(s => s.trim().length > 30 && s.trim().length < 300)
            .slice(0, 5);

        for (const sentence of sentences) {
            findings.push({
                claim: sentence.trim(),
                evidence: sentence.trim(),
                source: page.title,
                url: page.url,
                confidence: 'medium',
            });
        }

        citations.push({
            id: citationId++,
            text: page.title,
            url: page.url,
            title: page.title,
            accessedAt: Date.now(),
        });
    }

    // Phase 4: Generate summary
    const summary = generateResearchSummary(topic, findings, dedupedResults, pagesBrowsed);

    onProgress?.('Research complete!');

    return {
        topic,
        summary,
        findings: findings.slice(0, 30),
        sources: dedupedResults,
        citations: citations.slice(0, 20),
        confidence: findings.length > 10 ? 'high' : findings.length > 5 ? 'medium' : 'low',
        depth: opts.depth,
        timestamp: Date.now(),
    };
}

/**
 * Generate a research summary
 */
function generateResearchSummary(
    topic: string,
    findings: ResearchFinding[],
    searchResults: SearchResult[],
    pages: { url: string; title: string; content: string }[]
): string {
    const sourceCount = searchResults.length;
    const pagesBrowsed = pages.length;
    const highConfidence = findings.filter(f => f.confidence === 'high').length;

    let summary = `## Research Summary: ${topic}\n\n`;
    summary += `**Sources analyzed:** ${sourceCount} search results, ${pagesBrowsed} pages read in depth\n`;
    summary += `**Key findings:** ${findings.length} (${highConfidence} high-confidence)\n\n`;

    // Group top findings
    summary += `### Key Points\n\n`;
    const topFindings = findings.filter(f => f.confidence === 'high').slice(0, 5);
    if (topFindings.length === 0) {
        const medFindings = findings.filter(f => f.confidence === 'medium').slice(0, 5);
        for (const f of medFindings) {
            summary += `- ${f.claim} *(Source: ${f.source})*\n`;
        }
    } else {
        for (const f of topFindings) {
            summary += `- ${f.claim} *(Source: ${f.source})*\n`;
        }
    }

    summary += `\n### Sources\n\n`;
    for (const result of searchResults.slice(0, 10)) {
        summary += `- [${result.title}](${result.url})\n`;
    }

    return summary;
}

/**
 * Tool executor for deep research
 */
export async function executeDeepResearch(params: Record<string, any>): Promise<ToolResult> {
    try {
        const result = await deepResearch(
            params.topic || params.query,
            {
                depth: params.depth || 'standard',
                sources: params.sources || ['web'],
                maxSources: params.maxSources || 10,
                maxBrowsePages: params.maxBrowsePages || 5,
            },
            [], // Search configs would come from settings
        );

        return {
            success: true,
            result: {
                topic: result.topic,
                summary: result.summary,
                findingsCount: result.findings.length,
                topFindings: result.findings.slice(0, 10).map(f => ({
                    claim: f.claim,
                    source: f.source,
                    url: f.url,
                    confidence: f.confidence,
                })),
                sources: result.sources.slice(0, 10).map(s => ({
                    title: s.title,
                    url: s.url,
                    snippet: s.snippet?.slice(0, 200),
                })),
                citations: result.citations.slice(0, 15),
                confidence: result.confidence,
            },
        };
    } catch (error: any) {
        return { success: false, result: null, error: `Research failed: ${error.message}` };
    }
}
