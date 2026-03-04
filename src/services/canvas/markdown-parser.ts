/**
 * Markdown Parser for Universal Canvas
 * Parses markdown content into structured blocks that can be rendered in different views
 */

import {
    ContentBlock,
    MarkdownBlock,
    CodeBlock,
    TableBlock,
    ChartBlock,
    HeadingBlock,
    ListBlock,
    ImageBlock,
    UniversalCanvasDocument,
    ParsedTable,
    ViewMode,
} from './universal-types';

export class MarkdownParser {
    private static idCounter = 0;

    private static generateId(): string {
        return `block-${++this.idCounter}-${Date.now().toString(36)}`;
    }

    /**
     * Main entry point: Parse markdown into a UniversalCanvasDocument
     */
    static parse(content: string, title?: string): UniversalCanvasDocument {
        const blocks = this.parseBlocks(content);
        const now = Date.now();

        return {
            id: `doc-${now.toString(36)}`,
            title: title || this.extractTitle(content) || 'Untitled Document',
            source: content,
            blocks,
            currentView: 'document',
            metadata: {
                createdAt: now,
                updatedAt: now,
                wordCount: this.countWords(content),
                codeBlockCount: blocks.filter(b => b.type === 'code').length,
                tableCount: blocks.filter(b => b.type === 'table').length,
            },
        };
    }

    /**
     * Parse markdown content into structured blocks
     */
    static parseBlocks(content: string): ContentBlock[] {
        const blocks: ContentBlock[] = [];
        const lines = content.split('\n');
        let i = 0;

        while (i < lines.length) {
            const line = lines[i];

            // Skip empty lines at block boundaries
            if (line.trim() === '') {
                i++;
                continue;
            }

            // Try to match each block type in priority order
            let block: ContentBlock | null = null;
            let consumedLines = 1;

            // Code block (fenced)
            if ((block = this.tryParseCodeBlock(lines, i))) {
                consumedLines = this.countCodeBlockLines(lines, i);
            }
            // Table
            else if ((block = this.tryParseTable(lines, i))) {
                consumedLines = this.countTableLines(lines, i);
            }
            // Chart (JSON data block)
            else if ((block = this.tryParseChart(lines, i))) {
                consumedLines = this.countCodeBlockLines(lines, i);
            }
            // Heading
            else if ((block = this.tryParseHeading(line))) {
                consumedLines = 1;
            }
            // List
            else if ((block = this.tryParseList(lines, i))) {
                consumedLines = this.countListLines(lines, i);
            }
            // Image
            else if ((block = this.tryParseImage(line))) {
                consumedLines = 1;
            }
            // Default: Markdown paragraph/text
            else {
                const result = this.parseMarkdownBlock(lines, i);
                block = result.block;
                consumedLines = result.lines;
            }

            if (block) {
                blocks.push(block);
            }
            i += consumedLines;
        }

        return blocks;
    }

    /**
     * Try to parse a fenced code block
     */
    private static tryParseCodeBlock(lines: string[], start: number): CodeBlock | null {
        const line = lines[start];
        const match = line.match(/^```(\w+)?(?:\s+filename=(\S+))?\s*$/);

        if (!match) return null;

        const language = match[1] || 'text';
        const filename = match[2];
        let code = '';
        let i = start + 1;

        while (i < lines.length && !lines[i].match(/^```\s*$/)) {
            code += (code ? '\n' : '') + lines[i];
            i++;
        }

        const raw = lines.slice(start, i + 1).join('\n');

        return {
            id: this.generateId(),
            type: 'code',
            language,
            code,
            filename,
            raw,
        };
    }

    /**
     * Count lines in a code block
     */
    private static countCodeBlockLines(lines: string[], start: number): number {
        let i = start + 1;
        while (i < lines.length && !lines[i].match(/^```\s*$/)) {
            i++;
        }
        return i - start + 1;
    }

    /**
     * Try to parse a markdown table
     */
    private static tryParseTable(lines: string[], start: number): TableBlock | null {
        // Table must start with |...
        if (!lines[start].startsWith('|')) return null;

        const tableLines: string[] = [];
        let i = start;

        // Collect all table rows
        while (i < lines.length && lines[i].startsWith('|')) {
            tableLines.push(lines[i]);
            i++;
        }

        // Must have at least header and separator
        if (tableLines.length < 2) return null;

        // Check for separator row (contains ---)
        const separatorRow = tableLines[1];
        if (!separatorRow.match(/\|[-:\s]+\|/)) return null;

        const parsed = this.parseTableData(tableLines);
        if (!parsed) return null;

        const raw = tableLines.join('\n');

        // Extract alignment from separator
        const align = this.extractAlignment(separatorRow);

        return {
            id: this.generateId(),
            type: 'table',
            headers: parsed.headers,
            rows: parsed.rows,
            align,
            raw,
        };
    }

    /**
     * Parse table data from lines
     */
    private static parseTableData(lines: string[]): ParsedTable | null {
        const rows = lines.map(line =>
            line.split('|')
                .map(cell => cell.trim())
                .filter(cell => cell !== '')
        );

        if (rows.length < 2) return null;

        const headers = rows[0];
        const dataRows = rows.slice(2); // Skip header and separator

        return {
            headers,
            rows: dataRows,
        };
    }

    /**
     * Extract column alignment from separator row
     */
    private static extractAlignment(separatorRow: string): ('left' | 'center' | 'right')[] {
        return separatorRow.split('|')
            .map(cell => cell.trim())
            .filter(cell => cell !== '')
            .map(cell => {
                const left = cell.startsWith(':');
                const right = cell.endsWith(':');
                if (left && right) return 'center';
                if (right) return 'right';
                return 'left';
            });
    }

    /**
     * Count lines in a table
     */
    private static countTableLines(lines: string[], start: number): number {
        let i = start;
        while (i < lines.length && lines[i].startsWith('|')) {
            i++;
        }
        return i - start;
    }

    /**
     * Try to parse chart data (JSON in code block with chart type)
     */
    private static tryParseChart(lines: string[], start: number): ChartBlock | null {
        const line = lines[start];
        if (!line.match(/^```(json)?\s*$/)) return null;

        let jsonContent = '';
        let i = start + 1;

        while (i < lines.length && !lines[i].match(/^```\s*$/)) {
            jsonContent += lines[i];
            i++;
        }

        try {
            const data = JSON.parse(jsonContent);

            // Check if this looks like chart data
            if (data.labels && data.datasets) {
                const raw = lines.slice(start, i + 1).join('\n');

                return {
                    id: this.generateId(),
                    type: 'chart',
                    chartType: data.type || 'bar',
                    title: data.title,
                    labels: data.labels,
                    datasets: data.datasets,
                    raw,
                };
            }
        } catch {
            // Not valid JSON or not chart data
        }

        return null;
    }

    /**
     * Try to parse a heading
     */
    private static tryParseHeading(line: string): HeadingBlock | null {
        const match = line.match(/^(#{1,6})\s+(.+)$/);
        if (!match) return null;

        return {
            id: this.generateId(),
            type: 'heading',
            level: match[1].length,
            content: match[2].trim(),
            raw: line,
        };
    }

    /**
     * Try to parse a list (ordered or unordered)
     */
    private static tryParseList(lines: string[], start: number): ListBlock | null {
        const line = lines[start];

        // Unordered list
        const unorderedMatch = line.match(/^(\s*)[-*+]\s+(.+)$/);
        // Ordered list
        const orderedMatch = line.match(/^(\s*)\d+\.\s+(.+)$/);

        if (!unorderedMatch && !orderedMatch) return null;

        const ordered = !!orderedMatch;
        const items: string[] = [];
        let i = start;

        const pattern = ordered ? /^\s*\d+\.\s+(.+)$/ : /^\s*[-*+]\s+(.+)$/;

        while (i < lines.length) {
            const match = lines[i].match(pattern);
            if (match) {
                items.push(match[1].trim());
                i++;
            } else if (lines[i].trim() === '' || this.isBlockStart(lines[i])) {
                break;
            } else {
                // Continuation of previous item
                if (items.length > 0) {
                    items[items.length - 1] += '\n' + lines[i].trim();
                }
                i++;
            }
        }

        if (items.length === 0) return null;

        const raw = lines.slice(start, i).join('\n');

        return {
            id: this.generateId(),
            type: 'list',
            ordered,
            items,
            raw,
        };
    }

    /**
     * Count lines in a list
     */
    private static countListLines(lines: string[], start: number): number {
        const ordered = !!lines[start].match(/^\s*\d+\.\s+/);
        const pattern = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*+]\s+/;

        let i = start;
        while (i < lines.length) {
            if (lines[i].match(pattern) || (lines[i].trim() !== '' && !this.isBlockStart(lines[i]))) {
                i++;
            } else {
                break;
            }
        }
        return i - start;
    }

    /**
     * Try to parse an image
     */
    private static tryParseImage(line: string): ImageBlock | null {
        const match = line.match(/^!\[(.*?)\]\((.+?)(?:\s+"(.*?)")?\)$/);
        if (!match) return null;

        return {
            id: this.generateId(),
            type: 'image',
            alt: match[1],
            src: match[2],
            title: match[3],
            raw: line,
        };
    }

    /**
     * Parse a generic markdown block (paragraph, etc.)
     */
    private static parseMarkdownBlock(lines: string[], start: number): { block: MarkdownBlock; lines: number } {
        let content = '';
        let i = start;

        while (i < lines.length) {
            const line = lines[i];

            // Stop at empty line or block start
            if (line.trim() === '' || this.isBlockStart(line)) {
                break;
            }

            content += (content ? '\n' : '') + line;
            i++;
        }

        const raw = lines.slice(start, i).join('\n');

        return {
            block: {
                id: this.generateId(),
                type: 'markdown',
                content: content.trim(),
                raw,
            },
            lines: i - start,
        };
    }

    /**
     * Check if a line starts a new block type
     */
    private static isBlockStart(line: string): boolean {
        return (
            line.match(/^```/) !== null ||        // Code block
            line.match(/^(#{1,6})\s+/) !== null || // Heading
            line.match(/^\s*[-*+]\s+/) !== null || // Unordered list
            line.match(/^\s*\d+\.\s+/) !== null || // Ordered list
            line.startsWith('|') ||                // Table
            line.match(/^!\[/) !== null           // Image
        );
    }

    /**
     * Extract title from content (first H1 heading)
     */
    private static extractTitle(content: string): string | undefined {
        const match = content.match(/^#\s+(.+)$/m);
        return match?.[1];
    }

    /**
     * Count words in content
     */
    private static countWords(content: string): number {
        return content.split(/\s+/).filter(w => w.length > 0).length;
    }

    /**
     * Update the source markdown when a block changes
     */
    static updateBlockSource(doc: UniversalCanvasDocument, blockId: string, newRaw: string): UniversalCanvasDocument {
        const blockIndex = doc.blocks.findIndex(b => b.id === blockId);
        if (blockIndex === -1) return doc;

        const oldBlock = doc.blocks[blockIndex];
        const oldRaw = oldBlock.raw;

        // Update source
        const newSource = doc.source.replace(oldRaw, newRaw);

        // Re-parse the changed block
        const reParsed = this.parseBlocks(newRaw);
        const newBlock = reParsed[0] || { ...oldBlock, raw: newRaw };

        const newBlocks = [...doc.blocks];
        newBlocks[blockIndex] = { ...newBlock, id: blockId };

        return {
            ...doc,
            source: newSource,
            blocks: newBlocks,
            metadata: {
                ...doc.metadata,
                updatedAt: Date.now(),
            },
        };
    }

    /**
     * Convert document back to markdown
     */
    static toMarkdown(doc: UniversalCanvasDocument): string {
        return doc.blocks.map(block => block.raw).join('\n\n');
    }

    /**
     * Get all tables for spreadsheet view
     */
    static getTables(doc: UniversalCanvasDocument): TableBlock[] {
        return doc.blocks.filter((b): b is TableBlock => b.type === 'table');
    }

    /**
     * Get all code blocks for code view
     */
    static getCodeBlocks(doc: UniversalCanvasDocument): CodeBlock[] {
        return doc.blocks.filter((b): b is CodeBlock => b.type === 'code');
    }

    /**
     * Get slide boundaries (h1/h2 headings) for slides view
     */
    static getSlides(doc: UniversalCanvasDocument): { title: string; blocks: ContentBlock[] }[] {
        const slides: { title: string; blocks: ContentBlock[] }[] = [];
        let currentSlide: { title: string; blocks: ContentBlock[] } | null = null;

        for (const block of doc.blocks) {
            if (block.type === 'heading' && block.level <= 2) {
                if (currentSlide) {
                    slides.push(currentSlide);
                }
                currentSlide = { title: block.content, blocks: [block] };
            } else if (currentSlide) {
                currentSlide.blocks.push(block);
            }
        }

        if (currentSlide) {
            slides.push(currentSlide);
        }

        // If no slides found, treat entire document as one slide
        if (slides.length === 0 && doc.blocks.length > 0) {
            slides.push({ title: doc.title || 'Slide 1', blocks: doc.blocks });
        }

        return slides;
    }
}

export default MarkdownParser;
