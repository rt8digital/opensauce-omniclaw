/**
 * Prompt Enhancer — Enriches user prompts with context before sending to AI
 * 
 * This module adds a "pre-processing" layer that improves AI output quality by:
 * 1. Classifying user intent to suggest relevant tools
 * 2. Injecting temporal context (current date/time)
 * 3. Pulling relevant memories from the knowledge base
 * 4. Summarizing conversation history for long sessions
 * 5. Adding operator profile context
 */

import { knowledgeBase } from './knowledge/index.ts';
import type { OperatorProfile } from '../types.ts';
import { getToolInventorySummary } from './tool-definitions.ts';

// ────────────────────────────────────────────────────────────────────
// Intent Classification
// ────────────────────────────────────────────────────────────────────

export type Intent =
    | 'research'
    | 'coding'
    | 'analysis'
    | 'automation'
    | 'writing'
    | 'browsing'
    | 'file_management'
    | 'communication'
    | 'general';

interface IntentSignal {
    intent: Intent;
    keywords: string[];
    toolHints: string[];
}

const INTENT_SIGNALS: IntentSignal[] = [
    {
        intent: 'research',
        keywords: ['research', 'find out', 'look up', 'investigate', 'analyze market', 'compare', 'what is', 'who is', 'learn about', 'study', 'explore', 'survey', 'report on'],
        toolHints: ['deepResearch', 'googleSearch', 'aiBrowser', 'memory'],
    },
    {
        intent: 'coding',
        keywords: ['code', 'program', 'function', 'bug', 'fix', 'refactor', 'implement', 'build', 'develop', 'compile', 'debug', 'script', 'api', 'endpoint', 'class', 'module', 'npm', 'pip', 'git'],
        toolHints: ['shellExec', 'fileEdit', 'fileSystemAccess', 'codeInterpreter', 'processManager'],
    },
    {
        intent: 'analysis',
        keywords: ['analyze', 'data', 'chart', 'graph', 'spreadsheet', 'csv', 'excel', 'statistics', 'trend', 'metrics', 'dashboard', 'visualize', 'aggregate', 'filter', 'sort'],
        toolHints: ['dataAnalysis', 'documentParse', 'codeInterpreter'],
    },
    {
        intent: 'automation',
        keywords: ['automate', 'schedule', 'cron', 'recurring', 'bot', 'workflow', 'pipeline', 'deploy', 'run every', 'batch', 'process'],
        toolHints: ['scheduler', 'processManager', 'shellExec'],
    },
    {
        intent: 'writing',
        keywords: ['write', 'draft', 'compose', 'email', 'letter', 'document', 'blog', 'article', 'summary', 'summarize', 'presentation', 'slides', 'proposal', 'report'],
        toolHints: ['fileSystemAccess', 'memory'],
    },
    {
        intent: 'browsing',
        keywords: ['browse', 'open', 'navigate', 'website', 'url', 'page', 'click', 'fill', 'form', 'login', 'scrape', 'extract from'],
        toolHints: ['aiBrowser', 'googleSearch'],
    },
    {
        intent: 'file_management',
        keywords: ['file', 'folder', 'directory', 'create file', 'delete file', 'rename', 'move', 'copy', 'read file', 'write file', 'save', 'download', 'upload', 'pdf', 'docx'],
        toolHints: ['fileSystemAccess', 'fileOperation', 'fileEdit', 'documentParse'],
    },
    {
        intent: 'communication',
        keywords: ['send', 'message', 'whatsapp', 'slack', 'discord', 'telegram', 'notify', 'alert', 'respond'],
        toolHints: ['memory'],
    },
];

function classifyIntent(prompt: string): { primary: Intent; confidence: number; toolHints: string[] } {
    const lower = prompt.toLowerCase();
    const scores = new Map<Intent, number>();
    const toolHintsMap = new Map<Intent, string[]>();

    for (const signal of INTENT_SIGNALS) {
        let score = 0;
        for (const keyword of signal.keywords) {
            if (lower.includes(keyword)) {
                // Longer keyword matches are more specific → higher weight
                score += keyword.split(' ').length;
            }
        }
        if (score > 0) {
            scores.set(signal.intent, score);
            toolHintsMap.set(signal.intent, signal.toolHints);
        }
    }

    if (scores.size === 0) {
        return { primary: 'general', confidence: 0.3, toolHints: [] };
    }

    // Pick the highest-scoring intent
    let bestIntent: Intent = 'general';
    let bestScore = 0;
    for (const [intent, score] of scores) {
        if (score > bestScore) {
            bestScore = score;
            bestIntent = intent;
        }
    }

    // Confidence is relative to keyword coverage
    const maxPossible = INTENT_SIGNALS.find(s => s.intent === bestIntent)?.keywords.length || 1;
    const confidence = Math.min(0.95, 0.4 + (bestScore / maxPossible) * 0.55);

    return {
        primary: bestIntent,
        confidence,
        toolHints: toolHintsMap.get(bestIntent) || [],
    };
}

// ────────────────────────────────────────────────────────────────────
// Conversation Summarization
// ────────────────────────────────────────────────────────────────────

interface ConversationMessage {
    role: string;
    content: string;
}

/**
 * Summarize older conversation messages to save tokens.
 * Keeps the most recent `keepRecent` messages verbatim and compresses older ones.
 */
export function summarizeConversation(
    messages: ConversationMessage[],
    keepRecent: number = 6
): { summary: string; recentMessages: ConversationMessage[] } {
    if (messages.length <= keepRecent) {
        return { summary: '', recentMessages: messages };
    }

    const olderMessages = messages.slice(0, messages.length - keepRecent);
    const recentMessages = messages.slice(messages.length - keepRecent);

    // Build a compact summary of older exchanges
    const summaryParts: string[] = [];
    for (let i = 0; i < olderMessages.length; i += 2) {
        const userMsg = olderMessages[i];
        const assistantMsg = olderMessages[i + 1];

        if (userMsg?.role === 'user') {
            // Extract first meaningful sentence or first 80 chars
            const userSnippet = userMsg.content.slice(0, 80).replace(/\n/g, ' ').trim();
            if (assistantMsg?.role === 'assistant') {
                const assistantSnippet = assistantMsg.content.slice(0, 100).replace(/\n/g, ' ').trim();
                summaryParts.push(`- User asked: "${userSnippet}${userMsg.content.length > 80 ? '…' : ''}" → Assistant: "${assistantSnippet}${assistantMsg.content.length > 100 ? '…' : ''}"`);
            } else {
                summaryParts.push(`- User: "${userSnippet}${userMsg.content.length > 80 ? '…' : ''}"`);
            }
        }
    }

    const summary = summaryParts.length > 0
        ? `## Earlier Conversation Context\n${summaryParts.join('\n')}`
        : '';

    console.log(`[PromptEnhancer] Summarized ${olderMessages.length} older messages into ${summary.length} chars`);

    return { summary, recentMessages };
}

// ────────────────────────────────────────────────────────────────────
// Tool Result Formatting
// ────────────────────────────────────────────────────────────────────

/**
 * Format a tool result for injection into conversation history.
 * Extracts key fields and discards verbose metadata to save tokens.
 */
export function formatToolResult(toolName: string, result: any, success: boolean, error?: string): string {
    if (!success) {
        return `Tool "${toolName}" failed: ${error || 'Unknown error'}`;
    }

    // Special handling for known tool types
    try {
        if (typeof result === 'string') {
            return truncateResult(`Tool "${toolName}": ${result}`, 8000);
        }

        switch (toolName) {
            case 'googleSearch':
                return formatSearchResult(result);
            case 'fileSystemAccess':
            case 'fileOperation':
            case 'fileEdit':
                return formatFileResult(toolName, result);
            case 'shellExec':
                return formatShellResult(result);
            case 'aiBrowser':
                return formatBrowserResult(result);
            case 'deepResearch':
                return truncateResult(`Tool "${toolName}": ${JSON.stringify(result)}`, 10000);
            default:
                return truncateResult(`Tool "${toolName}": ${JSON.stringify(result)}`, 8000);
        }
    } catch {
        return truncateResult(`Tool "${toolName}": ${JSON.stringify(result)}`, 8000);
    }
}

function formatSearchResult(result: any): string {
    if (!result?.results?.length) return 'Tool "googleSearch": No results found.';
    const items = result.results.slice(0, 5).map((r: any, i: number) =>
        `${i + 1}. **${r.title}** — ${r.snippet} (${r.url})`
    ).join('\n');
    return `Tool "googleSearch" (${result.results.length} results):\n${items}`;
}

function formatFileResult(toolName: string, result: any): string {
    if (result?.content && result.content.length > 6000) {
        return `Tool "${toolName}": [File content: ${result.content.length} chars]\n${result.content.slice(0, 6000)}\n...[truncated]`;
    }
    return `Tool "${toolName}": ${JSON.stringify(result)}`;
}

function formatShellResult(result: any): string {
    const output = result?.output || result?.stdout || '';
    const stderr = result?.stderr || '';
    const exitCode = result?.exitCode ?? result?.code ?? '';
    let formatted = `Tool "shellExec"`;
    if (exitCode !== '') formatted += ` (exit: ${exitCode})`;
    formatted += `:`;
    if (output) formatted += `\n${truncateResult(output, 6000)}`;
    if (stderr) formatted += `\nSTDERR: ${truncateResult(stderr, 2000)}`;
    return formatted;
}

function formatBrowserResult(result: any): string {
    // Strip very large DOM snapshots
    const clean = { ...result };
    if (clean.snapshot && typeof clean.snapshot === 'string' && clean.snapshot.length > 4000) {
        clean.snapshot = clean.snapshot.slice(0, 4000) + '...[truncated]';
    }
    if (clean.content && typeof clean.content === 'string' && clean.content.length > 5000) {
        clean.content = clean.content.slice(0, 5000) + '...[truncated]';
    }
    return `Tool "aiBrowser": ${JSON.stringify(clean)}`;
}

function truncateResult(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen) + `\n...[truncated, ${text.length - maxLen} more chars]`;
}

// ────────────────────────────────────────────────────────────────────
// Main Enhancement Function
// ────────────────────────────────────────────────────────────────────

export interface EnhancedContext {
    /** Enhanced system instruction with injected context */
    systemInstruction: string;
    /** Processed conversation history (older messages summarized) */
    processedHistory: ConversationMessage[];
    /** Classified intent for logging/debugging */
    intent: { primary: Intent; confidence: number; toolHints: string[] };
}

export interface EnhanceOptions {
    baseSystemInstruction: string;
    prompt: string;
    history: ConversationMessage[];
    sessionId?: string;
    operatorProfile?: OperatorProfile;
}

/**
 * Main entry point — enhances the prompt context before sending to the AI.
 */
export function enhancePrompt(options: EnhanceOptions): EnhancedContext {
    const { baseSystemInstruction, prompt, history, sessionId, operatorProfile } = options;

    // 1. Classify intent
    const intent = classifyIntent(prompt);
    console.log(`[PromptEnhancer] Intent: ${intent.primary} (confidence: ${(intent.confidence * 100).toFixed(0)}%), tools: [${intent.toolHints.join(', ')}]`);

    // 2. Build enhanced system instruction
    let enhanced = baseSystemInstruction;

    // 2.5 Inject tool inventory
    const inventory = getToolInventorySummary(true); // Always include electron for now
    enhanced = enhanced.replace('{{TOOL_INVENTORY}}', inventory);

    // 3. Add temporal context
    const now = new Date();
    enhanced += `\n\n## Current Context\n`;
    enhanced += `- **Date/Time**: ${now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} ${now.toLocaleTimeString('en-US')}\n`;
    enhanced += `- **Timezone**: ${Intl.DateTimeFormat().resolvedOptions().timeZone}\n`;

    // 4. Add intent-based tool hints
    if (intent.toolHints.length > 0 && intent.confidence > 0.4) {
        enhanced += `\n## Task Analysis\n`;
        enhanced += `This request appears to be a **${intent.primary}** task. Consider prioritizing these tools: ${intent.toolHints.map(t => `\`${t}\``).join(', ')}.\n`;
    }

    // 5. Add operator context
    if (operatorProfile && Object.keys(operatorProfile).length > 0) {
        enhanced += `\n## Operator Context\nYou are assisting the following operator. Prioritize using this context:\n`;
        if (operatorProfile.name) enhanced += `- Name: ${operatorProfile.name}\n`;
        if (operatorProfile.companyName) enhanced += `- Company: ${operatorProfile.companyName}\n`;
        if (operatorProfile.phone) enhanced += `- Phone: ${operatorProfile.phone}\n`;
        if (operatorProfile.address) enhanced += `- Address: ${operatorProfile.address}\n`;
        if (operatorProfile.registrationNumber) enhanced += `- Registration/Tax No: ${operatorProfile.registrationNumber}\n`;
        if (operatorProfile.socialMedia) enhanced += `- Links/Social: ${operatorProfile.socialMedia}\n`;
        if (operatorProfile.about) enhanced += `- About: ${operatorProfile.about}\n`;
        if (operatorProfile.additionalInfo) enhanced += `- Preferences: ${operatorProfile.additionalInfo}\n`;
    }

    // 6. Add memory context
    try {
        const relevantContext = knowledgeBase.getRelevantContext(prompt, sessionId, 5);
        if (relevantContext) {
            enhanced += `\n\n${relevantContext}`;
        }
    } catch { /* knowledge base might not be available */ }

    // 7. Summarize conversation history
    const { summary, recentMessages } = summarizeConversation(history, 6);
    if (summary) {
        enhanced += `\n\n${summary}`;
    }

    console.log(`[PromptEnhancer] System instruction: ${baseSystemInstruction.length} → ${enhanced.length} chars (+${enhanced.length - baseSystemInstruction.length} context)`);

    return {
        systemInstruction: enhanced,
        processedHistory: recentMessages,
        intent,
    };
}
