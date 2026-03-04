/**
 * Knowledge Base & Memory Service
 * Provides long-term memory across sessions and document-based RAG
 */

import type { ToolResult } from '../tools.ts';

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

export interface MemoryEntry {
    id: string;
    type: 'fact' | 'task' | 'preference' | 'conversation' | 'document';
    content: string;
    metadata: Record<string, any>;
    embedding?: number[];
    createdAt: number;
    updatedAt: number;
    accessedAt: number;
    accessCount: number;
    importance: number; // 0-1
    sessionId?: string;
    tags: string[];
}

export interface MemorySearchResult {
    entry: MemoryEntry;
    score: number;
}

// ────────────────────────────────────────────────────────────────────
// In-Memory Knowledge Store (upgradeable to SQLite/vectors later)
// ────────────────────────────────────────────────────────────────────

export class KnowledgeBase {
    private memories: Map<string, MemoryEntry> = new Map();
    private storageKey = 'omniclaw_knowledge_base';

    constructor() {
        this.loadFromStorage();
    }

    /**
     * Store a new memory
     */
    store(
        content: string,
        type: MemoryEntry['type'] = 'fact',
        metadata: Record<string, any> = {},
        tags: string[] = [],
        importance: number = 0.5
    ): MemoryEntry {
        const id = `mem_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const entry: MemoryEntry = {
            id,
            type,
            content,
            metadata,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            accessedAt: Date.now(),
            accessCount: 0,
            importance,
            tags,
        };

        this.memories.set(id, entry);
        this.saveToStorage();
        return entry;
    }

    /**
     * Search memories by text similarity (simple TF-IDF-like)
     */
    search(query: string, maxResults: number = 10, type?: MemoryEntry['type']): MemorySearchResult[] {
        const queryTerms = this.tokenize(query.toLowerCase());
        const results: MemorySearchResult[] = [];

        for (const entry of this.memories.values()) {
            if (type && entry.type !== type) continue;

            const contentTerms = this.tokenize(entry.content.toLowerCase());
            const tagTerms = entry.tags.map(t => t.toLowerCase());

            // Calculate simple similarity score
            let matchCount = 0;
            let exactPhraseBonus = 0;

            for (const qt of queryTerms) {
                if (contentTerms.includes(qt)) matchCount++;
                if (tagTerms.includes(qt)) matchCount += 2;
            }

            // Exact phrase bonus
            if (entry.content.toLowerCase().includes(query.toLowerCase())) {
                exactPhraseBonus = 5;
            }

            const score = (matchCount / Math.max(queryTerms.length, 1)) + exactPhraseBonus;

            if (score > 0) {
                // Boost by importance and recency
                const recencyBoost = 1 / (1 + (Date.now() - entry.accessedAt) / (24 * 60 * 60 * 1000));
                const finalScore = score * (1 + entry.importance) * (1 + recencyBoost * 0.3);

                results.push({ entry, score: finalScore });
            }
        }

        return results
            .sort((a, b) => b.score - a.score)
            .slice(0, maxResults);
    }

    /**
     * Get relevant memories for a conversation context
     */
    getRelevantContext(query: string, sessionId?: string, maxEntries: number = 5): string {
        const results = this.search(query, maxEntries);

        if (results.length === 0) return '';

        let context = '## Relevant Knowledge\n\n';
        for (const { entry, score } of results) {
            context += `- **[${entry.type}]** ${entry.content}`;
            if (entry.tags.length > 0) {
                context += ` *(tags: ${entry.tags.join(', ')})*`;
            }
            context += '\n';

            // Update access stats
            entry.accessedAt = Date.now();
            entry.accessCount++;
        }

        this.saveToStorage();
        return context;
    }

    /**
     * Store a conversation summary for long-term memory
     */
    storeConversationSummary(sessionId: string, summary: string, topics: string[]): MemoryEntry {
        return this.store(
            summary,
            'conversation',
            { sessionId },
            topics,
            0.6
        );
    }

    /**
     * Store a user preference
     */
    storePreference(key: string, value: string): MemoryEntry {
        // Check if preference already exists
        const existing = this.search(key, 1, 'preference');
        if (existing.length > 0 && existing[0].score > 3) {
            // Update existing
            const entry = existing[0].entry;
            entry.content = `${key}: ${value}`;
            entry.updatedAt = Date.now();
            this.saveToStorage();
            return entry;
        }

        return this.store(`${key}: ${value}`, 'preference', { key, value }, [key], 0.8);
    }

    /**
     * Delete a memory
     */
    delete(id: string): boolean {
        const result = this.memories.delete(id);
        if (result) this.saveToStorage();
        return result;
    }

    /**
     * List all memories
     */
    list(type?: MemoryEntry['type'], limit: number = 50): MemoryEntry[] {
        let entries = Array.from(this.memories.values());
        if (type) entries = entries.filter(e => e.type === type);
        return entries
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, limit);
    }

    /**
     * Get memory statistics
     */
    getStats(): Record<string, any> {
        const entries = Array.from(this.memories.values());
        const byType: Record<string, number> = {};
        for (const e of entries) {
            byType[e.type] = (byType[e.type] || 0) + 1;
        }
        return {
            totalMemories: entries.length,
            byType,
            oldestMemory: entries.length > 0 ? new Date(Math.min(...entries.map(e => e.createdAt))).toISOString() : null,
            newestMemory: entries.length > 0 ? new Date(Math.max(...entries.map(e => e.createdAt))).toISOString() : null,
        };
    }

    /**
     * Clear all memories
     */
    clear(): void {
        this.memories.clear();
        this.saveToStorage();
    }

    // Simple tokenizer
    private tokenize(text: string): string[] {
        return text
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter(w => w.length > 2);
    }

    private saveToStorage(): void {
        try {
            const data = Object.fromEntries(this.memories);
            localStorage.setItem(this.storageKey, JSON.stringify(data));
        } catch { /* localStorage might not be available */ }
    }

    private loadFromStorage(): void {
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (raw) {
                const data = JSON.parse(raw);
                for (const [id, entry] of Object.entries(data)) {
                    this.memories.set(id, entry as MemoryEntry);
                }
                console.log(`[Knowledge] Loaded ${this.memories.size} memories`);
            }
        } catch { /* ignore */ }
    }
}

// Singleton
export const knowledgeBase = new KnowledgeBase();

/**
 * Tool executor for knowledge/memory operations
 */
export async function executeMemoryTool(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    try {
        switch (action) {
            case 'store':
                const entry = knowledgeBase.store(params.content, params.type || 'fact', params.metadata || {}, params.tags || [], params.importance || 0.5);
                return { success: true, result: { id: entry.id, message: 'Memory stored successfully' } };

            case 'search':
                const results = knowledgeBase.search(params.query, params.maxResults || 10, params.type);
                return {
                    success: true,
                    result: {
                        query: params.query,
                        matchCount: results.length,
                        matches: results.map(r => ({
                            id: r.entry.id,
                            type: r.entry.type,
                            content: r.entry.content,
                            tags: r.entry.tags,
                            score: Math.round(r.score * 100) / 100,
                            createdAt: new Date(r.entry.createdAt).toISOString(),
                        })),
                    },
                };

            case 'storePreference':
                const pref = knowledgeBase.storePreference(params.key, params.value);
                return { success: true, result: { id: pref.id, message: 'Preference stored' } };

            case 'delete':
                const deleted = knowledgeBase.delete(params.id);
                return { success: true, result: { deleted } };

            case 'list':
                const list = knowledgeBase.list(params.type, params.limit || 50);
                return {
                    success: true,
                    result: {
                        count: list.length,
                        memories: list.map(e => ({
                            id: e.id,
                            type: e.type,
                            content: e.content.slice(0, 200),
                            tags: e.tags,
                            importance: e.importance,
                            createdAt: new Date(e.createdAt).toISOString(),
                        })),
                    },
                };

            case 'stats':
                return { success: true, result: knowledgeBase.getStats() };

            case 'clear':
                knowledgeBase.clear();
                return { success: true, result: { message: 'All memories cleared' } };

            default:
                return { success: false, result: null, error: `Unknown memory action: ${action}` };
        }
    } catch (error: any) {
        return { success: false, result: null, error: `Memory operation failed: ${error.message}` };
    }
}
