/**
 * Document Processing Types
 */

export interface ParsedDocument {
    /** Original file path */
    filePath: string;
    /** Detected file type */
    fileType: DocumentType;
    /** Extracted plain text */
    text: string;
    /** Document metadata */
    metadata: DocumentMetadata;
    /** Extracted tables (if any) */
    tables: ParsedTable[];
    /** Page count (for PDFs) */
    pageCount?: number;
    /** Extracted images (base64) */
    images?: string[];
    /** Raw HTML (from DOCX) */
    html?: string;
    /** Parsing timestamp */
    parsedAt: number;
}

export type DocumentType = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'rtf' | 'json' | 'md' | 'html' | 'unknown';

export interface DocumentMetadata {
    title?: string;
    author?: string;
    createdDate?: string;
    modifiedDate?: string;
    pageCount?: number;
    wordCount: number;
    characterCount: number;
    language?: string;
    fileSize?: number;
    sheetNames?: string[];
}

export interface ParsedTable {
    name?: string;
    headers: string[];
    rows: Record<string, any>[];
    sheetIndex?: number;
}

export interface DocumentChunk {
    id: string;
    text: string;
    pageNumber?: number;
    sectionTitle?: string;
    startOffset: number;
    endOffset: number;
    metadata?: Record<string, any>;
}

export interface SpreadsheetData {
    sheets: SpreadsheetSheet[];
    metadata: DocumentMetadata;
}

export interface SpreadsheetSheet {
    name: string;
    headers: string[];
    rows: any[][];
    rowCount: number;
    columnCount: number;
}

export interface DocumentParseOptions {
    /** Extract tables from documents */
    extractTables?: boolean;
    /** Specific pages to parse (PDF) */
    pages?: number[];
    /** Specific sheet name (XLSX) */
    sheetName?: string;
    /** Max text length to return */
    maxTextLength?: number;
    /** Whether to run OCR on images */
    ocr?: boolean;
    /** Chunk size for splitting */
    chunkSize?: number;
}
