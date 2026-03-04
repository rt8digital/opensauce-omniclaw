/**
 * Unified Document Parser
 * Auto-detects format and extracts text, tables, and metadata
 */

import type {
    ParsedDocument,
    DocumentType,
    DocumentMetadata,
    ParsedTable,
    DocumentChunk,
    SpreadsheetData,
    DocumentParseOptions,
} from './types.ts';

import { executeFileOperation, executeFileSystemAccess } from '../tools.ts';
import type { ToolResult } from '../tools.ts';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

/**
 * Detect document type from extension
 */
function detectDocumentType(filePath: string): DocumentType {
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    const typeMap: Record<string, DocumentType> = {
        pdf: 'pdf',
        docx: 'docx',
        doc: 'docx',
        xlsx: 'xlsx',
        xls: 'xlsx',
        csv: 'csv',
        tsv: 'csv',
        txt: 'txt',
        rtf: 'rtf',
        json: 'json',
        md: 'md',
        markdown: 'md',
        html: 'html',
        htm: 'html',
    };
    return typeMap[ext] || 'unknown';
}

/**
 * Read file content - returns raw buffer for binary, text for text files
 */
async function readFileContent(filePath: string): Promise<{ content: string; buffer?: ArrayBuffer }> {
    if (isElectron) {
        const electronAPI = (window as any).electronAPI;
        // Try binary read first for PDF/DOCX/XLSX
        try {
            const result = await electronAPI.fsReadFile(filePath, 'binary');
            if (result.success && result.buffer) {
                return { content: result.content || '', buffer: result.buffer };
            }
            // Fallback to text read
            const textResult = await electronAPI.fsReadFile(filePath);
            return { content: textResult.content || '' };
        } catch {
            const textResult = await electronAPI.fsReadFile(filePath);
            return { content: textResult.content || '' };
        }
    }

    // Web fallback
    const result = await executeFileOperation('read', filePath);
    return { content: result.result?.content || '' };
}

/**
 * Parse PDF document
 */
async function parsePDF(filePath: string, options: DocumentParseOptions = {}): Promise<ParsedDocument> {
    try {
        // In Electron, use backend PDF parsing
        if (isElectron) {
            const electronAPI = (window as any).electronAPI;
            const result = await electronAPI.documentParse(filePath, 'pdf', options);
            if (result.success) {
                return result.document;
            }
        }

        // Fallback: read as text (won't work for binary PDFs but handles text-based)
        const { content } = await readFileContent(filePath);
        const text = content || 'PDF parsing requires the Electron desktop app with pdf-parse.';

        return createParsedDocument(filePath, 'pdf', text);
    } catch (error: any) {
        return createParsedDocument(filePath, 'pdf', `PDF parse error: ${error.message}`);
    }
}

/**
 * Parse DOCX document
 */
async function parseDOCX(filePath: string, options: DocumentParseOptions = {}): Promise<ParsedDocument> {
    try {
        if (isElectron) {
            const electronAPI = (window as any).electronAPI;
            const result = await electronAPI.documentParse(filePath, 'docx', options);
            if (result.success) {
                return result.document;
            }
        }

        const { content } = await readFileContent(filePath);
        return createParsedDocument(filePath, 'docx', content || 'DOCX parsing requires the Electron desktop app.');
    } catch (error: any) {
        return createParsedDocument(filePath, 'docx', `DOCX parse error: ${error.message}`);
    }
}

/**
 * Parse XLSX/XLS spreadsheet
 */
async function parseXLSX(filePath: string, options: DocumentParseOptions = {}): Promise<ParsedDocument> {
    try {
        if (isElectron) {
            const electronAPI = (window as any).electronAPI;
            const result = await electronAPI.documentParse(filePath, 'xlsx', options);
            if (result.success) {
                return result.document;
            }
        }

        const { content } = await readFileContent(filePath);
        return createParsedDocument(filePath, 'xlsx', content || 'XLSX parsing requires the Electron desktop app.');
    } catch (error: any) {
        return createParsedDocument(filePath, 'xlsx', `XLSX parse error: ${error.message}`);
    }
}

/**
 * Parse CSV/TSV file
 */
async function parseCSV(filePath: string, options: DocumentParseOptions = {}): Promise<ParsedDocument> {
    try {
        const { content } = await readFileContent(filePath);

        if (!content) {
            return createParsedDocument(filePath, 'csv', 'Empty CSV file');
        }

        // Simple CSV parsing
        const lines = content.split('\n').filter(l => l.trim());
        if (lines.length === 0) {
            return createParsedDocument(filePath, 'csv', 'Empty CSV file');
        }

        const delimiter = content.includes('\t') ? '\t' : ',';
        const headers = lines[0].split(delimiter).map(h => h.trim().replace(/^"|"$/g, ''));
        const rows = lines.slice(1).map(line => {
            const values = line.split(delimiter).map(v => v.trim().replace(/^"|"$/g, ''));
            const row: Record<string, any> = {};
            headers.forEach((h, i) => { row[h] = values[i] || ''; });
            return row;
        });

        const table: ParsedTable = { name: 'Sheet1', headers, rows };
        const textRepresentation = `CSV Data (${rows.length} rows, ${headers.length} columns)\n\nHeaders: ${headers.join(', ')}\n\nFirst 20 rows:\n${rows.slice(0, 20).map(r => Object.values(r).join(' | ')).join('\n')}`;

        const doc = createParsedDocument(filePath, 'csv', textRepresentation);
        doc.tables = [table];
        doc.metadata.sheetNames = ['Sheet1'];
        return doc;
    } catch (error: any) {
        return createParsedDocument(filePath, 'csv', `CSV parse error: ${error.message}`);
    }
}

/**
 * Parse plain text formats (TXT, MD, JSON, HTML, RTF)
 */
async function parseText(filePath: string, type: DocumentType): Promise<ParsedDocument> {
    try {
        const { content } = await readFileContent(filePath);
        let text = content || '';

        // For HTML, strip tags
        if (type === 'html' && typeof DOMParser !== 'undefined') {
            try {
                const parser = new DOMParser();
                const doc = parser.parseFromString(text, 'text/html');
                doc.querySelectorAll('script, style').forEach(el => el.remove());
                text = doc.body?.textContent?.replace(/\s+/g, ' ').trim() || text;
            } catch { /* keep raw */ }
        }

        // For JSON, pretty-print
        if (type === 'json') {
            try {
                const parsed = JSON.parse(text);
                text = JSON.stringify(parsed, null, 2);
            } catch { /* keep raw */ }
        }

        return createParsedDocument(filePath, type, text);
    } catch (error: any) {
        return createParsedDocument(filePath, type, `Parse error: ${error.message}`);
    }
}

/**
 * Create a ParsedDocument from text
 */
function createParsedDocument(filePath: string, type: DocumentType, text: string): ParsedDocument {
    const words = text.split(/\s+/).filter(w => w.length > 0);
    return {
        filePath,
        fileType: type,
        text,
        metadata: {
            wordCount: words.length,
            characterCount: text.length,
        },
        tables: [],
        parsedAt: Date.now(),
    };
}

/**
 * Split document into chunks for RAG
 */
export function chunkDocument(doc: ParsedDocument, chunkSize: number = 1000, overlap: number = 200): DocumentChunk[] {
    const chunks: DocumentChunk[] = [];
    const text = doc.text;

    if (text.length <= chunkSize) {
        chunks.push({
            id: `${doc.filePath}-chunk-0`,
            text,
            startOffset: 0,
            endOffset: text.length,
        });
        return chunks;
    }

    let start = 0;
    let chunkIndex = 0;

    while (start < text.length) {
        let end = Math.min(start + chunkSize, text.length);

        // Try to break on sentence boundary
        if (end < text.length) {
            const lastPeriod = text.lastIndexOf('. ', end);
            if (lastPeriod > start + chunkSize / 2) {
                end = lastPeriod + 1;
            }
        }

        chunks.push({
            id: `${doc.filePath}-chunk-${chunkIndex}`,
            text: text.slice(start, end),
            startOffset: start,
            endOffset: end,
        });

        start = end - overlap;
        chunkIndex++;
        if (start >= text.length) break;
    }

    return chunks;
}

/**
 * Main document parse function
 */
export async function parseDocument(filePath: string, options: DocumentParseOptions = {}): Promise<ParsedDocument> {
    const type = detectDocumentType(filePath);

    switch (type) {
        case 'pdf':
            return parsePDF(filePath, options);
        case 'docx':
            return parseDOCX(filePath, options);
        case 'xlsx':
            return parseXLSX(filePath, options);
        case 'csv':
            return parseCSV(filePath, options);
        case 'txt':
        case 'md':
        case 'json':
        case 'html':
        case 'rtf':
            return parseText(filePath, type);
        default:
            // Try as plain text
            return parseText(filePath, 'txt');
    }
}

/**
 * Search within a parsed document
 */
export function searchDocument(doc: ParsedDocument, query: string, maxResults: number = 10): DocumentChunk[] {
    const chunks = chunkDocument(doc, 500, 50);
    const queryLower = query.toLowerCase();

    return chunks
        .filter(chunk => chunk.text.toLowerCase().includes(queryLower))
        .slice(0, maxResults)
        .map(chunk => {
            // Highlight the match context
            const idx = chunk.text.toLowerCase().indexOf(queryLower);
            const contextStart = Math.max(0, idx - 100);
            const contextEnd = Math.min(chunk.text.length, idx + query.length + 100);
            return {
                ...chunk,
                text: chunk.text.slice(contextStart, contextEnd),
            };
        });
}

/**
 * Tool executor for document parsing
 */
export async function executeDocumentParse(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    try {
        switch (action) {
            case 'parse': {
                const doc = await parseDocument(params.filePath, params.options || {});
                // Truncate text for tool result to avoid token overflow
                const maxLen = params.maxTextLength || 8000;
                const truncatedText = doc.text.length > maxLen
                    ? doc.text.slice(0, maxLen) + `\n\n... [Truncated: ${doc.text.length - maxLen} more characters]`
                    : doc.text;

                return {
                    success: true,
                    result: {
                        filePath: doc.filePath,
                        fileType: doc.fileType,
                        text: truncatedText,
                        metadata: doc.metadata,
                        tables: doc.tables.slice(0, 5),
                        pageCount: doc.pageCount,
                    },
                };
            }

            case 'extractTables': {
                const doc = await parseDocument(params.filePath, { extractTables: true });
                return {
                    success: true,
                    result: {
                        filePath: doc.filePath,
                        tableCount: doc.tables.length,
                        tables: doc.tables.map(t => ({
                            name: t.name,
                            headers: t.headers,
                            rowCount: t.rows.length,
                            rows: t.rows.slice(0, params.maxRows || 50),
                        })),
                    },
                };
            }

            case 'search': {
                const doc = await parseDocument(params.filePath);
                const results = searchDocument(doc, params.query, params.maxResults || 10);
                return {
                    success: true,
                    result: {
                        query: params.query,
                        matchCount: results.length,
                        matches: results,
                    },
                };
            }

            case 'chunk': {
                const doc = await parseDocument(params.filePath);
                const chunks = chunkDocument(doc, params.chunkSize || 1000);
                return {
                    success: true,
                    result: {
                        filePath: doc.filePath,
                        chunkCount: chunks.length,
                        chunks: chunks.slice(0, params.maxChunks || 20).map(c => ({
                            id: c.id,
                            text: c.text.slice(0, 500),
                            startOffset: c.startOffset,
                            endOffset: c.endOffset,
                        })),
                    },
                };
            }

            case 'metadata': {
                const doc = await parseDocument(params.filePath);
                return {
                    success: true,
                    result: {
                        filePath: doc.filePath,
                        fileType: doc.fileType,
                        metadata: doc.metadata,
                        pageCount: doc.pageCount,
                    },
                };
            }

            default:
                return { success: false, result: null, error: `Unknown document action: ${action}` };
        }
    } catch (error: any) {
        return { success: false, result: null, error: `Document processing failed: ${error.message}` };
    }
}
