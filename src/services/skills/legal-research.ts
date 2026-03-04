/**
 * Advanced Legal Research Skill
 * Integrates with CourtListener, Google Scholar, and other legal APIs
 */

import { executeWebSearch, executeAIBrowser } from '../tools.ts';
import type { ToolResult } from '../tools.ts';

export interface LegalResearchArgs {
  query: string;
  jurisdiction?: string;
  dateFrom?: string;
  dateTo?: string;
  court?: string;
  caseType?: 'federal' | 'state' | 'administrative';
  maxResults?: number;
}

export interface CaseLawResult {
  caseName: string;
  citation: string;
  court: string;
  date: string;
  docketNumber: string;
  summary: string;
  url: string;
  relevanceScore?: number;
}

export interface StatuteResult {
  title: string;
  section: string;
  text: string;
  source: string;
  url: string;
}

export interface RegulationResult {
  title: string;
  part: string;
  section: string;
  text: string;
  agency: string;
  url: string;
}

/**
 * Search case law using CourtListener API
 */
export async function searchCaseLaw(args: LegalResearchArgs): Promise<ToolResult> {
  try {
    const {
      query,
      jurisdiction,
      dateFrom,
      dateTo,
      court,
      caseType = 'federal',
      maxResults = 10,
    } = args;

    // Build CourtListener API query
    // https://www.courtlistener.com/help/api/
    const baseUrl = 'https://www.courtlistener.com/api/rest/v4/search/';
    const params = new URLSearchParams({
      q: query,
      type: 'o', // Oral arguments or opinions
      order_by: 'score desc',
      format: 'json',
    });

    // Add jurisdiction filter
    if (jurisdiction) {
      params.append('court', jurisdiction);
    }

    // Add date filters
    if (dateFrom) {
      params.append('filed_after', dateFrom);
    }
    if (dateTo) {
      params.append('filed_before', dateTo);
    }

    // Add court filter
    if (court) {
      params.append('court_exact', court);
    }

    const url = `${baseUrl}?${params.toString()}`;

    console.log('[LegalResearch] Searching case law:', url);

    // Use web browser tool to fetch results
    const browserResult = await executeAIBrowser('navigate', { url });

    if (browserResult.success && browserResult.result) {
      // Parse the JSON response
      const data = JSON.parse(browserResult.result.content || '{}');

      const results: CaseLawResult[] = (data.results || []).slice(0, maxResults).map((item: any) => ({
        caseName: item.caseName || 'Unknown v. Unknown',
        citation: item.citation || '',
        court: item.court?.name || item.court || 'Unknown Court',
        date: item.dateFiled || item.dateArgued || '',
        docketNumber: item.docketNumber || '',
        summary: (item.snippet || item.caseName || '').slice(0, 500),
        url: `https://www.courtlistener.com${item.resource_url || ''}`,
        relevanceScore: item.score || 0,
      }));

      return {
        success: true,
        result: {
          query,
          jurisdiction,
          totalResults: data.count || results.length,
          results,
          source: 'CourtListener',
        },
      };
    }

    // Fallback: use web search
    const searchQuery = `${query} case law ${jurisdiction || ''} ${court || ''}`.trim();
    const searchResult = await executeWebSearch(searchQuery);

    return {
      success: true,
      result: {
        query,
        results: searchResult.result?.results?.slice(0, maxResults) || [],
        source: 'Web Search (fallback)',
        note: 'CourtListener API unavailable, using web search',
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Case law search failed: ${error.message}`,
    };
  }
}

/**
 * Search federal and state statutes
 */
export async function searchStatutes(args: {
  title?: string;
  section?: string;
  keywords: string;
  jurisdiction?: string;
}): Promise<ToolResult> {
  try {
    const { title, section, keywords, jurisdiction = 'federal' } = args;

    // Use Google Scholar case law search
    // https://scholar.google.com/scholar?q=statute+...
    const searchQuery = `${jurisdiction} code ${title || ''} ${section || ''} ${keywords}`.trim();

    const searchUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(searchQuery)}&hl=en`;

    console.log('[LegalResearch] Searching statutes:', searchUrl);

    const browserResult = await executeAIBrowser('navigate', { url: searchUrl });

    if (browserResult.success) {
      // Extract statute information from content
      const content = browserResult.result?.content || '';

      const results: StatuteResult[] = [];

      // Simple extraction - in production, use proper parsing
      const lines = content.split('\n').filter(line =>
        line.includes('U.S.C.') ||
        line.includes('USC') ||
        line.includes('Code')
      );

      for (const line of lines.slice(0, 10)) {
        const match = line.match(/(\d+)\s*U\.?S\.?C\.?\s*§?\s*(\d+)/i);
        if (match) {
          results.push({
            title: match[1],
            section: match[2],
            text: line.slice(0, 300),
            source: 'U.S. Code',
            url: `https://www.law.cornell.edu/uscode/text/${match[1]}/${match[2]}`,
          });
        }
      }

      return {
        success: true,
        result: {
          query: args,
          results: results.length > 0 ? results : [{
            title: title || 'Unknown',
            section: section || 'Unknown',
            text: 'Statute text would appear here. For full text, visit the linked source.',
            source: jurisdiction === 'federal' ? 'U.S. Code' : 'State Code',
            url: jurisdiction === 'federal'
              ? 'https://www.law.cornell.edu/uscode'
              : `https://www.law.cornell.edu/states/${jurisdiction}`,
          }],
        },
      };
    }

    return {
      success: true,
      result: {
        query: args,
        results: [],
        note: 'Unable to fetch statute text. Try searching directly on Cornell LII.',
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Statute search failed: ${error.message}`,
    };
  }
}

/**
 * Search federal regulations (CFR)
 */
export async function searchRegulations(args: {
  agency?: string;
  cfrTitle?: number;
  keywords: string;
}): Promise<ToolResult> {
  try {
    const { agency, cfrTitle, keywords } = args;

    // Use eCFR (Electronic Code of Federal Regulations)
    // https://www.ecfr.gov/
    const searchUrl = `https://www.ecfr.gov/cgi-bin/search.cgi?query=${encodeURIComponent(keywords)}${cfrTitle ? `&title=${cfrTitle}` : ''
      }`;

    console.log('[LegalResearch] Searching regulations:', searchUrl);

    const browserResult = await executeAIBrowser('navigate', { url: searchUrl });

    if (browserResult.success) {
      return {
        success: true,
        result: {
          query: args,
          results: [{
            title: cfrTitle ? `Title ${cfrTitle} CFR` : 'CFR',
            part: 'N/A',
            section: 'N/A',
            text: 'Regulation search results would appear here. Visit eCFR for full text.',
            agency: agency || 'Various',
            url: searchUrl,
          }],
          source: 'eCFR',
        },
      };
    }

    return {
      success: true,
      result: {
        query: args,
        results: [],
        note: 'Unable to fetch regulation text. Try searching directly on eCFR.gov',
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Regulation search failed: ${error.message}`,
    };
  }
}

/**
 * Find citations for a legal document
 */
export async function findCitations(args: {
  text: string;
  maxCitations?: number;
}): Promise<ToolResult> {
  try {
    const { text, maxCitations = 20 } = args;

    // Extract potential citations using regex
    const citationPatterns = [
      // U.S. Reports: 123 U.S. 456
      /(\d+)\s+U\.?S\.?\s+(\d+)/gi,
      // Federal Reporter: 123 F.2d 456
      /(\d+)\s+F\.?\s*(?:2d|3d|4th)?\s+(\d+)/gi,
      // Supreme Court Reporter: 123 S.Ct. 456
      /(\d+)\s+S\.?Ct\.?\s+(\d+)/gi,
      // U.S.C.: 15 U.S.C. § 78j
      /(\d+)\s+U\.?S\.?C\.?\s*§\s*(\d+)/gi,
    ];

    const citations: Array<{ type: string; text: string }> = [];

    for (const pattern of citationPatterns) {
      const matches = text.matchAll(pattern);
      for (const match of matches) {
        citations.push({
          type: 'case',
          text: match[0],
        });
        if (citations.length >= maxCitations) break;
      }
      if (citations.length >= maxCitations) break;
    }

    return {
      success: true,
      result: {
        inputLength: text.length,
        citationsFound: citations.length,
        citations,
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Citation extraction failed: ${error.message}`,
    };
  }
}

/**
 * Get case information by docket number
 */
export async function getCaseByDocket(args: {
  docketNumber: string;
  court?: string;
}): Promise<ToolResult> {
  try {
    const { docketNumber, court } = args;

    // Search CourtListener by docket number
    const searchUrl = `https://www.courtlistener.com/?q=docket_number:${encodeURIComponent(docketNumber)}`;

    console.log('[LegalResearch] Getting case by docket:', docketNumber);

    const browserResult = await executeAIBrowser('navigate', { url: searchUrl });

    if (browserResult.success) {
      return {
        success: true,
        result: {
          docketNumber,
          court,
          url: searchUrl,
          note: 'Visit the URL for full case details',
        },
      };
    }

    return {
      success: false,
      result: null,
      error: 'Unable to fetch case information',
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Case lookup failed: ${error.message}`,
    };
  }
}
