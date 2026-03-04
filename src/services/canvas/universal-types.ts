/**
 * Universal Canvas Types
 * A flexible canvas system that can transform between document, spreadsheet, code, and slide views
 */

export type ViewMode = 'document' | 'spreadsheet' | 'code' | 'slides' | 'split';

export type ContentBlockType =
    | 'markdown'
    | 'code'
    | 'table'
    | 'chart'
    | 'heading'
    | 'list'
    | 'image';

export interface BaseContentBlock {
    id: string;
    type: ContentBlockType;
    raw: string; // Original markdown text
}

export interface MarkdownBlock extends BaseContentBlock {
    type: 'markdown';
    content: string;
}

export interface CodeBlock extends BaseContentBlock {
    type: 'code';
    language: string;
    code: string;
    filename?: string;
}

export interface TableBlock extends BaseContentBlock {
    type: 'table';
    headers: string[];
    rows: (string | number)[][];
    align?: ('left' | 'center' | 'right')[];
}

export interface ChartBlock extends BaseContentBlock {
    type: 'chart';
    chartType: 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter';
    title?: string;
    labels: string[];
    datasets: {
        label: string;
        data: number[];
        backgroundColor?: string | string[];
        borderColor?: string | string[];
    }[];
}

export interface HeadingBlock extends BaseContentBlock {
    type: 'heading';
    level: number;
    content: string;
}

export interface ListBlock extends BaseContentBlock {
    type: 'list';
    ordered: boolean;
    items: string[];
}

export interface ImageBlock extends BaseContentBlock {
    type: 'image';
    alt: string;
    src: string;
    title?: string;
}

export type ContentBlock =
    | MarkdownBlock
    | CodeBlock
    | TableBlock
    | ChartBlock
    | HeadingBlock
    | ListBlock
    | ImageBlock;

export interface UniversalCanvasDocument {
    id: string;
    title?: string;
    source: string; // Original markdown content
    blocks: ContentBlock[];
    currentView: ViewMode;
    metadata: {
        createdAt: number;
        updatedAt: number;
        wordCount?: number;
        codeBlockCount?: number;
        tableCount?: number;
    };
}

export interface ViewConfig {
    mode: ViewMode;
    label: string;
    icon: string;
    description: string;
}

export const VIEW_CONFIGS: ViewConfig[] = [
    { mode: 'document', label: 'Document', icon: '📄', description: 'Read as formatted document' },
    { mode: 'spreadsheet', label: 'Spreadsheet', icon: '📊', description: 'View tables as spreadsheets' },
    { mode: 'code', label: 'Code', icon: '💻', description: 'Focus on code blocks' },
    { mode: 'slides', label: 'Slides', icon: '🎬', description: 'Presentation mode' },
    { mode: 'split', label: 'Split', icon: '⚡', description: 'Side-by-side edit and preview' },
];

export interface ParsedTable {
    headers: string[];
    rows: string[][];
}

export interface BlockPosition {
    blockId: string;
    start: number;
    end: number;
}
