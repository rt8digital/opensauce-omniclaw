/**
 * Advanced Contract Review Skill
 * Analyzes contracts, detects clauses, compares versions, and generates redlines
 */

import type { SkillManifest, SkillToolDefinition, SkillLoadError } from './types.ts';
import { executeFileOperation, executeAIBrowser } from '../tools.ts';
import type { ToolResult } from '../tools.ts';

export interface ContractAnalysisArgs {
  filePath: string;
  contractType?: string;
  jurisdiction?: string;
}

export interface ClauseDetectionArgs {
  filePath: string;
  clauseTypes: string[];
}

export interface VersionComparisonArgs {
  originalPath: string;
  revisedPath: string;
  outputPath?: string;
}

export interface DetectedClause {
  type: string;
  title: string;
  text: string;
  location: {
    page?: number;
    section?: string;
    startOffset: number;
    endOffset: number;
  };
  riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  issues?: string[];
  suggestions?: string[];
}

/**
 * Common contract clause patterns
 */
const CLAUSE_PATTERNS: Record<string, RegExp> = {
  confidentiality: /(?:confidentiality|confidential|non-disclosure|NDA)[\s\S]{50,500}?/gi,
  termination: /(?:termination|terminate|terminates)[\s\S]{50,500}?/gi,
  indemnification: /(?:indemnif(?:y|ication)|hold harmless)[\s\S]{50,500}?/gi,
  limitationOfLiability: /(?:limitation of liability|limited liability|cap on damages)[\s\S]{50,500}?/gi,
  governingLaw: /(?:governing law|choice of law|applicable law|jurisdiction)[\s\S]{50,500}?/gi,
  disputeResolution: /(?:dispute resolution|arbitration|mediation|venue)[\s\S]{50,500}?/gi,
  intellectualProperty: /(?:intellectual property|IP rights|patents|trademarks|copyrights)[\s\S]{50,500}?/gi,
  nonCompete: /(?:non-compete|non-competition|restrictive covenant)[\s\S]{50,500}?/gi,
  nonSolicit: /(?:non-solicit|non-solicitation|employee solicitation)[\s\S]{50,500}?/gi,
  warranty: /(?:warranty|warranties|representations|reps and warranties)[\s\S]{50,500}?/gi,
  forceMajeure: /(?:force majeure|act of god|unforeseeable)[\s\S]{50,500}?/gi,
  assignment: /(?:assignment|assign|transfer of rights)[\s\S]{50,500}?/gi,
  severability: /(?:severability|severable|invalid provision)[\s\S]{50,500}?/gi,
  entireAgreement: /(?:entire agreement|merger|integration|four corners)[\s\S]{50,500}?/gi,
  amendment: /(?:amendment|amend|modification|modify|waiver)[\s\S]{50,500}?/gi,
  autoRenewal: /(?:auto(?:matic)? renewal|evergreen|renew(?:al)? term)[\s\S]{50,500}?/gi,
  paymentTerms: /(?:payment terms|invoice|fees|compensation|consideration)[\s\S]{50,500}?/gi,
  insurance: /(?:insurance|liability coverage|workers comp)[\s\S]{50,500}?/gi,
};

/**
 * Risk keywords for clause analysis
 */
const RISK_KEYWORDS: Record<string, string[]> = {
  critical: [
    'unlimited liability',
    'indemnify against all claims',
    'automatic renewal',
    'perpetual license',
    'irrevocable',
    'waive all rights',
  ],
  high: [
    'sole discretion',
    'without notice',
    'immediate termination',
    'liquidated damages',
    'penalty',
    'consequential damages',
  ],
  medium: [
    'may terminate',
    'reasonable efforts',
    'best efforts',
    'subject to approval',
    'prior written consent',
  ],
};

/**
 * Analyze a contract document
 */
export async function analyzeContract(args: ContractAnalysisArgs): Promise<ToolResult> {
  try {
    const { filePath, contractType = 'General' } = args;

    console.log('[ContractReview] Analyzing contract:', filePath);

    // Read the contract file
    const readResult = await executeFileOperation('read', filePath);

    if (!readResult.success || !readResult.result?.content) {
      return {
        success: false,
        result: null,
        error: `Failed to read contract: ${readResult.error || 'Unknown error'}`,
      };
    }

    const content = readResult.result.content;
    const contractText = typeof content === 'string' ? content : JSON.stringify(content);

    // Detect clauses
    const detectedClauses: DetectedClause[] = [];

    for (const [clauseType, pattern] of Object.entries(CLAUSE_PATTERNS)) {
      const matches = [...contractText.matchAll(pattern)];

      for (const match of matches) {
        const clauseText = match[0].slice(0, 500); // Limit text length
        const riskLevel = assessRisk(clauseText);
        const issues = identifyIssues(clauseText, clauseType);
        const suggestions = generateSuggestions(clauseType, riskLevel);

        detectedClauses.push({
          type: clauseType,
          title: formatClauseTitle(clauseType),
          text: clauseText,
          location: {
            startOffset: match.index || 0,
            endOffset: (match.index || 0) + clauseText.length,
          },
          riskLevel,
          issues,
          suggestions,
        });
      }
    }

    // Sort by risk level
    const riskOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    detectedClauses.sort((a, b) =>
      (riskOrder[a.riskLevel || 'low'] ?? 4) - (riskOrder[b.riskLevel || 'low'] ?? 4)
    );

    // Generate summary
    const summary = generateContractSummary(detectedClauses, contractType);

    return {
      success: true,
      result: {
        filePath,
        contractType,
        analysis: {
          totalClauses: detectedClauses.length,
          criticalIssues: detectedClauses.filter(c => c.riskLevel === 'critical').length,
          highRiskIssues: detectedClauses.filter(c => c.riskLevel === 'high').length,
          mediumRiskIssues: detectedClauses.filter(c => c.riskLevel === 'medium').length,
          lowRiskIssues: detectedClauses.filter(c => c.riskLevel === 'low').length,
        },
        clauses: detectedClauses,
        summary,
        recommendations: generateRecommendations(detectedClauses),
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Contract analysis failed: ${error.message}`,
    };
  }
}

/**
 * Detect specific clause types in a contract
 */
export async function detectClauses(args: ClauseDetectionArgs): Promise<ToolResult> {
  try {
    const { filePath, clauseTypes } = args;

    console.log('[ContractReview] Detecting clauses:', clauseTypes);

    // Read the contract file
    const readResult = await executeFileOperation('read', filePath);

    if (!readResult.success || !readResult.result?.content) {
      return {
        success: false,
        result: null,
        error: `Failed to read contract: ${readResult.error}`,
      };
    }

    const content = readResult.result.content;
    const contractText = typeof content === 'string' ? content : JSON.stringify(content);

    const detected: DetectedClause[] = [];

    for (const clauseType of clauseTypes) {
      const pattern = CLAUSE_PATTERNS[clauseType.toLowerCase()];

      if (!pattern) {
        continue; // Unknown clause type
      }

      const matches = [...contractText.matchAll(pattern)];

      for (const match of matches) {
        const clauseText = match[0].slice(0, 500);

        detected.push({
          type: clauseType,
          title: formatClauseTitle(clauseType),
          text: clauseText,
          location: {
            startOffset: match.index || 0,
            endOffset: (match.index || 0) + clauseText.length,
          },
          riskLevel: assessRisk(clauseText),
        });
      }
    }

    return {
      success: true,
      result: {
        filePath,
        requestedClauses: clauseTypes,
        foundClauses: detected.length,
        clauses: detected,
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Clause detection failed: ${error.message}`,
    };
  }
}

/**
 * Compare two versions of a contract
 */
export async function compareVersions(args: VersionComparisonArgs): Promise<ToolResult> {
  try {
    const { originalPath, revisedPath, outputPath } = args;

    console.log('[ContractReview] Comparing versions:', { originalPath, revisedPath });

    // Read both files
    const [originalResult, revisedResult] = await Promise.all([
      executeFileOperation('read', originalPath),
      executeFileOperation('read', revisedPath),
    ]);

    if (!originalResult.success || !revisedResult.success) {
      return {
        success: false,
        result: null,
        error: 'Failed to read one or both contract files',
      };
    }

    const originalText = typeof originalResult.result?.content === 'string'
      ? originalResult.result.content
      : JSON.stringify(originalResult.result.content);

    const revisedText = typeof revisedResult.result?.content === 'string'
      ? revisedResult.result.content
      : JSON.stringify(revisedResult.result.content);

    // Simple diff - in production, use a proper diff library
    const changes = computeDiff(originalText, revisedText);

    // Generate redline if output path specified
    if (outputPath) {
      const redlineText = generateRedlineText(originalText, revisedText, changes);
      await executeFileOperation('write', outputPath, redlineText);
    }

    return {
      success: true,
      result: {
        originalPath,
        revisedPath,
        outputPath,
        changes: {
          additions: changes.filter(c => c.type === 'addition').length,
          deletions: changes.filter(c => c.type === 'deletion').length,
          modifications: changes.filter(c => c.type === 'modification').length,
        },
        details: changes.slice(0, 50), // Limit to first 50 changes
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Version comparison failed: ${error.message}`,
    };
  }
}

/**
 * Generate redline document
 */
export async function generateRedline(args: VersionComparisonArgs): Promise<ToolResult> {
  try {
    const { originalPath, revisedPath, outputPath } = args;

    const compareResult = await compareVersions(args);

    if (!compareResult.success) {
      return compareResult;
    }



    if (!outputPath) {
      return {
        success: false,
        result: null,
        error: 'Output path required for redline generation',
      };
    }

    // In production, generate proper Word/PDF redline
    // For now, generate HTML redline
    const redlineHtml = generateHtmlRedline(
      compareResult.result.originalPath,
      compareResult.result.revisedPath,
      compareResult.result.details
    );

    const htmlPath = outputPath.replace(/\.(docx?|pdf)$/i, '.html');
    await executeFileOperation('write', htmlPath, redlineHtml);

    return {
      success: true,
      result: {
        ...compareResult.result,
        redlinePath: htmlPath,
        format: 'html',
      },
    };

  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: `Redline generation failed: ${error.message}`,
    };
  }
}

// ========== Helper Functions ==========

/**
 * Assess risk level of a clause
 */
function assessRisk(text: string): 'low' | 'medium' | 'high' | 'critical' {
  const lowerText = text.toLowerCase();

  // Check for critical risk keywords
  for (const keyword of RISK_KEYWORDS.critical) {
    if (lowerText.includes(keyword)) return 'critical';
  }

  // Check for high risk keywords
  for (const keyword of RISK_KEYWORDS.high) {
    if (lowerText.includes(keyword)) return 'high';
  }

  // Check for medium risk keywords
  for (const keyword of RISK_KEYWORDS.medium) {
    if (lowerText.includes(keyword)) return 'medium';
  }

  return 'low';
}

/**
 * Identify issues in a clause
 */
function identifyIssues(text: string, clauseType: string): string[] {
  const issues: string[] = [];
  const lowerText = text.toLowerCase();

  // Clause-specific issue detection
  switch (clauseType) {
    case 'indemnification':
      if (lowerText.includes('unlimited')) issues.push('Unlimited indemnification obligation');
      if (lowerText.includes('third party') && !lowerText.includes('solely')) {
        issues.push('Broad third-party indemnification');
      }
      break;
    case 'termination':
      if (lowerText.includes('immediate')) issues.push('Immediate termination without cure period');
      if (lowerText.includes('without notice')) issues.push('Termination without notice');
      break;
    case 'limitationOfLiability':
      if (lowerText.includes('unlimited liability')) issues.push('No liability cap');
      if (lowerText.includes('consequential damages')) issues.push('Consequential damages exclusion');
      break;
    case 'autoRenewal':
      issues.push('Automatic renewal may require manual cancellation');
      break;
  }

  return issues;
}

/**
 * Generate suggestions for clause improvement
 */
function generateSuggestions(clauseType: string, riskLevel: string): string[] {
  const suggestions: string[] = [];

  if (riskLevel === 'critical' || riskLevel === 'high') {
    switch (clauseType) {
      case 'indemnification':
        suggestions.push('Add mutual indemnification');
        suggestions.push('Limit to direct damages only');
        suggestions.push('Add cap on indemnification amount');
        break;
      case 'termination':
        suggestions.push('Add 30-day cure period');
        suggestions.push('Require written notice');
        suggestions.push('Specify termination for convenience rights');
        break;
      case 'limitationOfLiability':
        suggestions.push('Negotiate higher liability cap');
        suggestions.push('Carve out gross negligence and willful misconduct');
        break;
      case 'autoRenewal':
        suggestions.push('Add opt-out provision');
        suggestions.push('Require renewal notice');
        break;
    }
  }

  return suggestions;
}

/**
 * Format clause title
 */
function formatClauseTitle(type: string): string {
  return type.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
}

/**
 * Generate contract summary
 */
function generateContractSummary(clauses: DetectedClause[], contractType: string): string {
  const criticalCount = clauses.filter(c => c.riskLevel === 'critical').length;
  const highCount = clauses.filter(c => c.riskLevel === 'high').length;

  let summary = `This ${contractType} agreement contains ${clauses.length} identified clauses. `;

  if (criticalCount > 0) {
    summary += `⚠️ ${criticalCount} critical risk clause${criticalCount > 1 ? 's' : ''} detected. `;
  }

  if (highCount > 0) {
    summary += `⚡ ${highCount} high-risk clause${highCount > 1 ? 's' : ''} require attention. `;
  }

  if (criticalCount === 0 && highCount === 0) {
    summary += '✅ No critical or high-risk clauses identified.';
  }

  return summary;
}

/**
 * Generate recommendations
 */
function generateRecommendations(clauses: DetectedClause[]): string[] {
  const recommendations: string[] = [];

  const criticalClauses = clauses.filter(c => c.riskLevel === 'critical');
  const highClauses = clauses.filter(c => c.riskLevel === 'high');

  if (criticalClauses.length > 0) {
    recommendations.push('URGENT: Review and negotiate critical risk clauses before signing');
  }

  if (highClauses.some(c => c.type === 'indemnification')) {
    recommendations.push('Negotiate indemnification clause to limit exposure');
  }

  if (highClauses.some(c => c.type === 'termination')) {
    recommendations.push('Add cure period and notice requirements to termination clause');
  }

  if (highClauses.some(c => c.type === 'autoRenewal')) {
    recommendations.push('Add clear opt-out mechanism for automatic renewal');
  }

  if (recommendations.length === 0) {
    recommendations.push('Contract appears standard. Proceed with normal review process.');
  }

  return recommendations;
}

/**
 * Compute simple diff between two texts
 */
function computeDiff(original: string, revised: string): Array<{
  type: 'addition' | 'deletion' | 'modification';
  original?: string;
  revised?: string;
  position: number;
}> {
  const changes: Array<{
    type: 'addition' | 'deletion' | 'modification';
    original?: string;
    revised?: string;
    position: number;
  }> = [];

  // Simple line-by-line comparison
  const originalLines = original.split('\n');
  const revisedLines = revised.split('\n');

  const maxLen = Math.max(originalLines.length, revisedLines.length);

  for (let i = 0; i < maxLen; i++) {
    const origLine = originalLines[i];
    const revLine = revisedLines[i];

    if (origLine === undefined) {
      changes.push({
        type: 'addition',
        revised: revLine,
        position: i,
      });
    } else if (revLine === undefined) {
      changes.push({
        type: 'deletion',
        original: origLine,
        position: i,
      });
    } else if (origLine.trim() !== revLine.trim()) {
      changes.push({
        type: 'modification',
        original: origLine,
        revised: revLine,
        position: i,
      });
    }
  }

  return changes;
}

/**
 * Generate redline text
 */
function generateRedlineText(original: string, revised: string, changes: any[]): string {
  let result = revised;

  // Apply changes with markup
  for (const change of changes) {
    if (change.type === 'addition') {
      result = result.replace(change.revised, `[++${change.revised}++]`);
    } else if (change.type === 'deletion') {
      result = result.replace(change.original || '', `[--${change.original}--]`);
    }
  }

  return result;
}

/**
 * Generate HTML redline
 */
function generateHtmlRedline(originalPath: string, revisedPath: string, changes: any[]): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <title>Contract Redline</title>
  <style>
    .addition { background-color: #d4edda; color: #155724; }
    .deletion { background-color: #f8d7da; color: #721c24; text-decoration: line-through; }
    .modification { background-color: #fff3cd; color: #856404; }
    .change-summary { margin: 20px 0; padding: 15px; background: #f8f9fa; border-radius: 5px; }
  </style>
</head>
<body>
  <h1>Contract Redline Comparison</h1>
  <div class="change-summary">
    <h3>Summary of Changes</h3>
    <ul>
      <li>Additions: ${changes.filter(c => c.type === 'addition').length}</li>
      <li>Deletions: ${changes.filter(c => c.type === 'deletion').length}</li>
      <li>Modifications: ${changes.filter(c => c.type === 'modification').length}</li>
    </ul>
  </div>
  <p>Original: ${originalPath}</p>
  <p>Revised: ${revisedPath}</p>
  <hr>
  <p><em>Full redline document would be generated here with proper Word/PDF formatting.</em></p>
</body>
</html>
  `;
}
