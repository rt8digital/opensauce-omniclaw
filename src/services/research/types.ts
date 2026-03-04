/**
 * Research Service Types
 */

export interface SearchResult {
    title: string;
    url: string;
    snippet: string;
    source: string;
    publishedDate?: string;
    relevanceScore?: number;
}

export interface ResearchResult {
    topic: string;
    summary: string;
    findings: ResearchFinding[];
    sources: SearchResult[];
    citations: Citation[];
    confidence: 'high' | 'medium' | 'low';
    depth: ResearchDepth;
    timestamp: number;
}

export interface ResearchFinding {
    claim: string;
    evidence: string;
    source: string;
    url?: string;
    confidence: 'high' | 'medium' | 'low';
}

export interface Citation {
    id: number;
    text: string;
    url: string;
    title: string;
    accessedAt: number;
}

export type ResearchDepth = 'quick' | 'standard' | 'comprehensive';
export type ResearchSource = 'web' | 'news' | 'academic' | 'legal';

export interface ResearchOptions {
    depth: ResearchDepth;
    sources: ResearchSource[];
    maxSources: number;
    maxBrowsePages: number;
    includeRawContent: boolean;
}

export interface SearchEngineConfig {
    type: 'duckduckgo' | 'tavily' | 'serpapi' | 'brave' | 'bing';
    apiKey?: string;
    baseUrl?: string;
}
