/**
 * UniversalCanvasViewer - A flexible canvas that transforms between document, spreadsheet, code, and slide views
 */

import React, { useState, useCallback, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import {
    FileText,
    Table,
    Code,
    Presentation,
    Columns,
    ChevronLeft,
    ChevronRight,
    Download,
    Copy,
    Edit3,
    Save
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
    UniversalCanvasDocument,
    ViewMode,
    ContentBlock,
    CodeBlock,
    TableBlock,
    VIEW_CONFIGS
} from '../services/canvas/universal-types';
import { MarkdownParser } from '../services/canvas/markdown-parser';

// Utility for Tailwind classes
function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

// ==================== VIEW TOOLBAR ====================

interface ViewToolbarProps {
    currentView: ViewMode;
    onViewChange: (view: ViewMode) => void;
    document: UniversalCanvasDocument;
    onDownload?: () => void;
    onCopy?: () => void;
}

function ViewToolbar({ currentView, onViewChange, document, onDownload, onCopy }: ViewToolbarProps) {
    const icons: Record<ViewMode, React.ReactNode> = {
        document: <FileText className="w-4 h-4" />,
        spreadsheet: <Table className="w-4 h-4" />,
        code: <Code className="w-4 h-4" />,
        slides: <Presentation className="w-4 h-4" />,
        split: <Columns className="w-4 h-4" />,
    };

    return (
        <div className="flex items-center justify-between px-4 py-3 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400 mr-4">
                    {document.title || 'Untitled'}
                </span>

                <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg p-1">
                    {VIEW_CONFIGS.map((config) => (
                        <button
                            key={config.mode}
                            onClick={() => onViewChange(config.mode)}
                            className={cn(
                                "flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                                currentView === config.mode
                                    ? "bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-sm"
                                    : "text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"
                            )}
                            title={config.description}
                        >
                            {icons[config.mode]}
                            <span className="hidden sm:inline">{config.label}</span>
                        </button>
                    ))}
                </div>
            </div>

            <div className="flex items-center gap-2">
                {onCopy && (
                    <button
                        onClick={onCopy}
                        className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors text-neutral-500"
                        title="Copy markdown"
                    >
                        <Copy className="w-4 h-4" />
                    </button>
                )}
                {onDownload && (
                    <button
                        onClick={onDownload}
                        className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors text-neutral-500"
                        title="Download"
                    >
                        <Download className="w-4 h-4" />
                    </button>
                )}
            </div>
        </div>
    );
}

// ==================== DOCUMENT VIEW ====================

interface DocumentViewProps {
    document: UniversalCanvasDocument;
    onBlockUpdate?: (blockId: string, newRaw: string) => void;
}

function DocumentView({ document, onBlockUpdate }: DocumentViewProps) {
    const renderBlock = (block: ContentBlock, index: number) => {
        switch (block.type) {
            case 'heading':
                const headingClass = cn(
                    "font-bold text-neutral-900 dark:text-neutral-100 mt-6 mb-4",
                    block.level === 1 && "text-3xl",
                    block.level === 2 && "text-2xl",
                    block.level === 3 && "text-xl",
                    block.level >= 4 && "text-lg"
                );
                const content = block.content;
                if (block.level === 1) return <h1 key={block.id} className={headingClass}>{content}</h1>;
                if (block.level === 2) return <h2 key={block.id} className={headingClass}>{content}</h2>;
                if (block.level === 3) return <h3 key={block.id} className={headingClass}>{content}</h3>;
                if (block.level === 4) return <h4 key={block.id} className={headingClass}>{content}</h4>;
                if (block.level === 5) return <h5 key={block.id} className={headingClass}>{content}</h5>;
                return <h6 key={block.id} className={headingClass}>{content}</h6>;

            case 'code':
                const codeBlock = block as CodeBlock;
                return (
                    <div key={block.id} className="my-4 rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700">
                        <div className="flex items-center justify-between px-4 py-2 bg-neutral-100 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-mono text-neutral-500">{codeBlock.language}</span>
                                {codeBlock.filename && (
                                    <span className="text-xs text-neutral-400">{codeBlock.filename}</span>
                                )}
                            </div>
                        </div>
                        <pre className="p-4 overflow-x-auto bg-neutral-900 text-neutral-100 text-sm">
                            <code>{codeBlock.code}</code>
                        </pre>
                    </div>
                );

            case 'table':
                const tableBlock = block as TableBlock;
                return (
                    <div key={block.id} className="my-4 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-neutral-100 dark:bg-neutral-800">
                                    {tableBlock.headers.map((header, i) => (
                                        <th
                                            key={i}
                                            className="p-3 border-b border-neutral-200 dark:border-neutral-700 font-semibold text-sm"
                                            style={{ textAlign: tableBlock.align?.[i] || 'left' }}
                                        >
                                            {header}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {tableBlock.rows.map((row, rowIdx) => (
                                    <tr
                                        key={rowIdx}
                                        className="border-b border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                                    >
                                        {row.map((cell, cellIdx) => (
                                            <td
                                                key={cellIdx}
                                                className="p-3 text-sm"
                                                style={{ textAlign: tableBlock.align?.[cellIdx] || 'left' }}
                                            >
                                                {cell}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                );

            case 'list':
                const ListTag = block.ordered ? 'ol' : 'ul';
                return (
                    <ListTag
                        key={block.id}
                        className={cn(
                            "my-4 ml-6",
                            block.ordered ? "list-decimal" : "list-disc"
                        )}
                    >
                        {block.items.map((item, i) => (
                            <li key={i} className="text-neutral-700 dark:text-neutral-300 mb-1">
                                {item}
                            </li>
                        ))}
                    </ListTag>
                );

            case 'image':
                return (
                    <figure key={block.id} className="my-6">
                        <img
                            src={block.src}
                            alt={block.alt}
                            className="rounded-xl max-w-full h-auto"
                        />
                        {block.title && (
                            <figcaption className="text-center text-sm text-neutral-500 mt-2">
                                {block.title}
                            </figcaption>
                        )}
                    </figure>
                );

            case 'markdown':
                const mdBlock = block as import('../services/canvas/universal-types').MarkdownBlock;
                return (
                    <div key={block.id} className="prose dark:prose-invert max-w-none my-4">
                        <ReactMarkdown>{mdBlock.content}</ReactMarkdown>
                    </div>
                );
            default:
                return (
                    <div key={block.id} className="prose dark:prose-invert max-w-none my-4">
                        <ReactMarkdown>{block.raw}</ReactMarkdown>
                    </div>
                );
        }
    };

    return (
        <div className="max-w-4xl mx-auto p-8">
            {document.blocks.map((block, index) => renderBlock(block, index))}
        </div>
    );
}

// ==================== SPREADSHEET VIEW ====================

interface SpreadsheetViewProps {
    document: UniversalCanvasDocument;
    onTableUpdate?: (blockId: string, newRows: any[][]) => void;
}

function SpreadsheetView({ document, onTableUpdate }: SpreadsheetViewProps) {
    const tables = useMemo(() => {
        return document.blocks.filter((b): b is TableBlock => b.type === 'table');
    }, [document.blocks]);

    const [editingCell, setEditingCell] = useState<{ tableId: string; row: number; col: number } | null>(null);

    if (tables.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-96 text-neutral-400">
                <Table className="w-16 h-16 mb-4 opacity-20" />
                <p>No tables found in this document</p>
            </div>
        );
    }

    return (
        <div className="p-8 space-y-8">
            {tables.map((table, tableIndex) => (
                <div key={table.id} className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden">
                    <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-700">
                        <h3 className="font-semibold text-neutral-700 dark:text-neutral-300">Table {tableIndex + 1}</h3>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="bg-neutral-100 dark:bg-neutral-700">
                                    {table.headers.map((header, i) => (
                                        <th
                                            key={i}
                                            className="p-3 text-left font-semibold text-sm border-b border-neutral-200 dark:border-neutral-600"
                                        >
                                            {header}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {table.rows.map((row, rowIdx) => (
                                    <tr
                                        key={rowIdx}
                                        className="border-b border-neutral-100 dark:border-neutral-700 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                                    >
                                        {row.map((cell, colIdx) => (
                                            <td
                                                key={colIdx}
                                                className="p-3 text-sm border-r border-neutral-100 dark:border-neutral-700 last:border-r-0"
                                            >
                                                {cell}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="px-4 py-2 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700 text-xs text-neutral-500">
                        {table.rows.length} rows × {table.headers.length} columns
                    </div>
                </div>
            ))}
        </div>
    );
}

// ==================== CODE VIEW ====================

interface CodeViewProps {
    document: UniversalCanvasDocument;
}

function CodeView({ document }: CodeViewProps) {
    const codeBlocks = useMemo(() => {
        return document.blocks.filter((b): b is CodeBlock => b.type === 'code');
    }, [document.blocks]);

    const [selectedBlock, setSelectedBlock] = useState<string | null>(null);

    if (codeBlocks.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-96 text-neutral-400">
                <Code className="w-16 h-16 mb-4 opacity-20" />
                <p>No code blocks found in this document</p>
            </div>
        );
    }

    const activeBlock = selectedBlock
        ? codeBlocks.find(b => b.id === selectedBlock)
        : codeBlocks[0];

    return (
        <div className="flex h-full">
            {/* Sidebar with code block list */}
            <div className="w-64 border-r border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 overflow-y-auto">
                <div className="p-4 border-b border-neutral-200 dark:border-neutral-700">
                    <h3 className="font-semibold text-sm text-neutral-700 dark:text-neutral-300">Code Files</h3>
                </div>
                {codeBlocks.map((block, index) => (
                    <button
                        key={block.id}
                        onClick={() => setSelectedBlock(block.id)}
                        className={cn(
                            "w-full text-left px-4 py-3 border-b border-neutral-200 dark:border-neutral-700 transition-colors",
                            activeBlock?.id === block.id
                                ? "bg-blue-50 dark:bg-blue-900/20 border-l-4 border-l-blue-500"
                                : "hover:bg-neutral-100 dark:hover:bg-neutral-800 border-l-4 border-l-transparent"
                        )}
                    >
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-neutral-500">{block.language}</span>
                        </div>
                        <p className="text-sm font-medium mt-1 truncate">
                            {block.filename || `Snippet ${index + 1}`}
                        </p>
                    </button>
                ))}
            </div>

            {/* Code display */}
            <div className="flex-1 overflow-auto bg-neutral-900">
                {activeBlock && (
                    <div className="min-h-full">
                        <div className="flex items-center justify-between px-4 py-2 bg-neutral-800 border-b border-neutral-700">
                            <span className="text-xs text-neutral-400">
                                {activeBlock.filename || `${activeBlock.language} snippet`}
                            </span>
                            <button
                                onClick={() => navigator.clipboard.writeText(activeBlock.code)}
                                className="text-xs text-blue-400 hover:text-blue-300"
                            >
                                Copy
                            </button>
                        </div>
                        <pre className="p-4 text-sm text-neutral-100 overflow-x-auto">
                            <code>{activeBlock.code}</code>
                        </pre>
                    </div>
                )}
            </div>
        </div>
    );
}

// ==================== SLIDES VIEW ====================

interface SlidesViewProps {
    document: UniversalCanvasDocument;
}

function SlidesView({ document }: SlidesViewProps) {
    const slides = useMemo(() => {
        return MarkdownParser.getSlides(document);
    }, [document]);

    const [currentSlide, setCurrentSlide] = useState(0);

    if (slides.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-96 text-neutral-400">
                <Presentation className="w-16 h-16 mb-4 opacity-20" />
                <p>No slides found in this document</p>
            </div>
        );
    }

    const slide = slides[currentSlide];
    const progress = ((currentSlide + 1) / slides.length) * 100;

    return (
        <div className="flex flex-col h-full bg-neutral-900">
            {/* Progress bar */}
            <div className="h-1 bg-neutral-800">
                <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${progress}%` }}
                />
            </div>

            {/* Slide content */}
            <div className="flex-1 flex items-center justify-center p-12">
                <div className="max-w-4xl w-full text-center">
                    <h2 className="text-4xl md:text-5xl font-bold text-white mb-6">
                        {slide.title}
                    </h2>
                    <div className="text-xl text-neutral-400 space-y-4">
                        {slide.blocks.filter(b => b.type !== 'heading').map((block, idx) => (
                            <div key={idx}>
                                {block.type === 'markdown' && <p>{block.content}</p>}
                                {block.type === 'list' && (
                                    <ul className="text-left inline-block">
                                        {block.items.map((item, i) => (
                                            <li key={i} className="mb-2">{item}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between px-8 py-4 bg-neutral-800">
                <button
                    onClick={() => setCurrentSlide(Math.max(0, currentSlide - 1))}
                    disabled={currentSlide === 0}
                    className="flex items-center gap-2 px-4 py-2 text-white disabled:opacity-30 hover:bg-neutral-700 rounded-lg transition-colors"
                >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                </button>

                <span className="text-neutral-400 font-mono">
                    {currentSlide + 1} / {slides.length}
                </span>

                <button
                    onClick={() => setCurrentSlide(Math.min(slides.length - 1, currentSlide + 1))}
                    disabled={currentSlide >= slides.length - 1}
                    className="flex items-center gap-2 px-4 py-2 text-white disabled:opacity-30 hover:bg-neutral-700 rounded-lg transition-colors"
                >
                    Next
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}

// ==================== SPLIT VIEW ====================

interface SplitViewProps {
    document: UniversalCanvasDocument;
    onSourceChange?: (newSource: string) => void;
}

function SplitView({ document, onSourceChange }: SplitViewProps) {
    const [localSource, setLocalSource] = useState(document.source);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setLocalSource(e.target.value);
    };

    const handleSave = () => {
        onSourceChange?.(localSource);
    };

    return (
        <div className="flex h-full">
            {/* Editor */}
            <div className="w-1/2 flex flex-col border-r border-neutral-200 dark:border-neutral-700">
                <div className="flex items-center justify-between px-4 py-2 bg-neutral-100 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
                    <span className="text-xs font-medium text-neutral-500">Markdown Source</span>
                    <button
                        onClick={handleSave}
                        className="flex items-center gap-1 px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600"
                    >
                        <Save className="w-3 h-3" />
                        Update
                    </button>
                </div>
                <textarea
                    value={localSource}
                    onChange={handleChange}
                    className="flex-1 p-4 font-mono text-sm bg-neutral-50 dark:bg-neutral-900 resize-none focus:outline-none"
                    spellCheck={false}
                />
            </div>

            {/* Preview */}
            <div className="w-1/2 overflow-auto">
                <DocumentView document={document} />
            </div>
        </div>
    );
}

// ==================== MAIN COMPONENT ====================

interface UniversalCanvasViewerProps {
    content: string;
    title?: string;
    onDownload?: () => void;
    onChange?: (newDocument: UniversalCanvasDocument) => void;
}

export default function UniversalCanvasViewer({
    content,
    title,
    onDownload,
    onChange
}: UniversalCanvasViewerProps) {
    const [document, setDocument] = useState<UniversalCanvasDocument>(() =>
        MarkdownParser.parse(content, title)
    );

    const handleViewChange = useCallback((newView: ViewMode) => {
        const updated = { ...document, currentView: newView };
        setDocument(updated);
        onChange?.(updated);
    }, [document, onChange]);

    const handleCopy = useCallback(() => {
        navigator.clipboard.writeText(document.source);
    }, [document.source]);

    const handleSourceChange = useCallback((newSource: string) => {
        const updated = MarkdownParser.parse(newSource, document.title);
        setDocument(updated);
        onChange?.(updated);
    }, [document.title, onChange]);

    const renderView = () => {
        switch (document.currentView) {
            case 'document':
                return <DocumentView document={document} />;
            case 'spreadsheet':
                return <SpreadsheetView document={document} />;
            case 'code':
                return <CodeView document={document} />;
            case 'slides':
                return <SlidesView document={document} />;
            case 'split':
                return <SplitView document={document} onSourceChange={handleSourceChange} />;
            default:
                return <DocumentView document={document} />;
        }
    };

    return (
        <div className="flex flex-col h-full bg-white dark:bg-neutral-950">
            <ViewToolbar
                currentView={document.currentView}
                onViewChange={handleViewChange}
                document={document}
                onDownload={onDownload}
                onCopy={handleCopy}
            />
            <div className="flex-1 overflow-auto">
                {renderView()}
            </div>
        </div>
    );
}
