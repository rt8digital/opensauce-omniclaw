/**
 * SmartOutput - Unified content rendering component
 * Automatically detects and renders code, tables, charts, and slideshows
 */

import React, { useState, useCallback, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import {
    Code,
    Table,
    BarChart3,
    Presentation,
    FileText,
    Copy,
    Download,
    Maximize2,
    Minimize2,
    Layout,
    Terminal,
    ChevronDown,
    ChevronRight,
    Filter,
    Search,
    ArrowUpDown,
    X
} from 'lucide-react';
import { clsx } from 'clsx';

// Types for output detection and rendering
export type OutputType = 'code' | 'table' | 'chart' | 'slideshow' | 'document' | 'text';

export interface OutputAction {
    id: string;
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
    primary?: boolean;
}

export interface CodeOutput {
    type: 'code';
    language?: string;
    code: string;
    filename?: string;
}

export interface TableOutput {
    type: 'table';
    columns: string[];
    rows: any[][];
    title?: string;
}

export interface ChartOutput {
    type: 'chart';
    chartType: 'bar' | 'line' | 'pie' | 'scatter' | 'doughnut';
    title?: string;
    labels: string[];
    datasets: {
        label: string;
        data: number[];
        backgroundColor?: string | string[];
        borderColor?: string | string[];
    }[];
}

export interface SlideshowOutput {
    type: 'slideshow';
    slides: {
        title?: string;
        content?: string;
        html?: string;
    }[];
    title?: string;
}

export interface DocumentOutput {
    type: 'document';
    format: 'pdf' | 'docx' | 'html' | 'markdown' | 'json';
    content: string;
    title?: string;
}

export type SmartOutputData = CodeOutput | TableOutput | ChartOutput | SlideshowOutput | DocumentOutput;

// Output type detection
function detectOutputType(content: string): OutputType {
    // Check for code blocks
    if (content.includes('```')) return 'code';

    // Check for explicit format markers (AI can use these to request specific views)
    const upperContent = content.toUpperCase();
    
    // Explicit spreadsheet marker
    if (upperContent.includes('[SPREADSHEET]') || upperContent.includes('[TABLE VIEW]')) {
        const hasTableStructure = content.match(/^\|.*\|\s*\n\s*\|[\s:|-]*\|/m);
        if (hasTableStructure) return 'table';
    }

    // Explicit slideshow marker
    if (upperContent.includes('[SLIDESHOW]') || upperContent.includes('[SLIDE DECK]')) {
        const sections = content.split(/^---+$/m).filter(s => s.trim());
        if (sections.length > 1) return 'slideshow';
    }

    // Explicit chart marker - only detect as chart if explicitly marked
    if (upperContent.includes('[CHART]') || upperContent.includes('[GRAPH]')) {
        // Check for chart data pattern (JSON with labels/datasets)
        if (content.includes('"labels"') && content.includes('"datasets"')) return 'chart';
    }

    // Check for document patterns
    if (content.startsWith('{') || content.startsWith('[')) return 'json' as any;

    // Default to text (markdown) for all other content
    return 'text';
}

// Parse code block from markdown
function parseCodeBlock(content: string): CodeOutput | null {
    const codeBlockRegex = /```(\w+)?\s*(?:filename=(\S+))?\n([\s\S]*?)\n```/;
    const match = content.match(codeBlockRegex);

    if (match) {
        return {
            type: 'code',
            language: match[1] || 'text',
            code: match[3].trim(),
            filename: match[2],
        };
    }

    return null;
}

// Parse markdown table
function parseMarkdownTable(content: string): TableOutput | null {
    const lines = content.split('\n').filter(l => l.trim());
    if (lines.length < 2) return null;

    // Check for table pattern
    const tableLines = lines.filter(l => l.startsWith('|'));
    if (tableLines.length < 2) return null;

    const headers = tableLines[0]
        .split('|')
        .map(h => h.trim())
        .filter(h => h);

    const rows = tableLines.slice(2).map(line =>
        line.split('|').map(c => c.trim()).filter(c => c)
    );

    if (headers.length > 0 && rows.length > 0) {
        return {
            type: 'table',
            columns: headers,
            rows,
        };
    }

    return null;
}

// Parse chart data from JSON
function parseChartData(content: string): ChartOutput | null {
    try {
        const data = JSON.parse(content);
        if (data.labels && data.datasets) {
            return {
                type: 'chart',
                chartType: data.type || 'bar',
                title: data.title,
                labels: data.labels,
                datasets: data.datasets,
            };
        }
    } catch {
        // Not JSON
    }

    // Try to extract from text patterns
    const chartPatterns = [
        /chartType:\s*['"](\w+)['"]/,
        /type:\s*['"](\w+)\s*chart/i,
    ];

    for (const pattern of chartPatterns) {
        const match = content.match(pattern);
        if (match) {
            return {
                type: 'chart',
                chartType: match[1] as any,
                labels: [],
                datasets: [],
            };
        }
    }

    return null;
}

// Parse slideshow from markdown
function parseSlideshow(content: string): SlideshowOutput | null {
    const sections = content.split(/^---+$/m).filter(s => s.trim());

    if (sections.length > 1) {
        const slides = sections.map(section => {
            const lines = section.trim().split('\n');
            const titleLine = lines.find(l => l.startsWith('#'));
            return {
                title: titleLine ? titleLine.replace(/^#+\s*/, '') : undefined,
                content: lines.filter(l => !l.startsWith('#')).join('\n').trim(),
            };
        });

        return {
            type: 'slideshow',
            slides,
        };
    }

    return null;
}

// Language display names and colors
const LANGUAGE_CONFIG: Record<string, { name: string; color: string }> = {
    javascript: { name: 'JavaScript', color: 'bg-yellow-500' },
    js: { name: 'JavaScript', color: 'bg-yellow-500' },
    typescript: { name: 'TypeScript', color: 'bg-blue-500' },
    ts: { name: 'TypeScript', color: 'bg-blue-500' },
    python: { name: 'Python', color: 'bg-green-500' },
    py: { name: 'Python', color: 'bg-green-500' },
    html: { name: 'HTML', color: 'bg-orange-500' },
    css: { name: 'CSS', color: 'bg-purple-500' },
    json: { name: 'JSON', color: 'bg-gray-500' },
    markdown: { name: 'Markdown', color: 'bg-gray-700' },
    md: { name: 'Markdown', color: 'bg-gray-700' },
    bash: { name: 'Bash', color: 'bg-green-600' },
    sh: { name: 'Shell', color: 'bg-green-600' },
    shell: { name: 'Shell', color: 'bg-green-600' },
    sql: { name: 'SQL', color: 'bg-blue-600' },
    rust: { name: 'Rust', color: 'bg-orange-600' },
    go: { name: 'Go', color: 'bg-cyan-500' },
    java: { name: 'Java', color: 'bg-red-500' },
    cpp: { name: 'C++', color: 'bg-blue-700' },
    c: { name: 'C', color: 'bg-blue-700' },
    ruby: { name: 'Ruby', color: 'bg-red-600' },
    php: { name: 'PHP', color: 'bg-indigo-500' },
    yaml: { name: 'YAML', color: 'bg-pink-500' },
    yml: { name: 'YAML', color: 'bg-pink-500' },
    xml: { name: 'XML', color: 'bg-orange-600' },
    csv: { name: 'CSV', color: 'bg-green-500' },
};

// ==================== CODE BLOCK COMPONENT ====================

interface CodeBlockProps {
    code: string;
    language?: string;
    filename?: string;
    showLineNumbers?: boolean;
    onRun?: (code: string, language: string) => void;
    onViewInCanvas?: (code: string, filename?: string) => void;
}

function CodeBlock({ code, language = 'text', filename, showLineNumbers = true, onRun, onViewInCanvas }: CodeBlockProps) {
    const [copied, setCopied] = useState(false);
    const [isExpanded, setIsExpanded] = useState(true);
    const [showLineNumbersState, setShowLineNumbers] = useState(showLineNumbers);

    const lines = code.split('\n');
    const langConfig = LANGUAGE_CONFIG[language.toLowerCase()] || { name: language, color: 'bg-gray-500' };

    const handleCopy = useCallback(async () => {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }, [code]);

    const handleDownload = useCallback(() => {
        const ext = language === 'javascript' ? 'js' : language === 'typescript' ? 'ts' : language === 'python' ? 'py' : 'txt';
        const blob = new Blob([code], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `snippet.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
    }, [code, filename, language]);

    const isLongCode = lines.length > 15;

    return (
        <div className="code-block-container rounded-xl overflow-hidden border border-line bg-neutral-900 shadow-lg my-4">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2 bg-black/30 border-b border-white/10">
                <div className="flex items-center gap-3">
                    <span className={clsx('px-2 py-0.5 rounded text-[10px] font-bold text-white uppercase tracking-wider', langConfig.color)}>
                        {langConfig.name}
                    </span>
                    {filename && (
                        <span className="text-sm text-white/60 font-mono">{filename}</span>
                    )}
                </div>

                <div className="flex items-center gap-1">
                    <button
                        onClick={() => setShowLineNumbers(!showLineNumbersState)}
                        className="p-1.5 text-white/50 hover:text-white/80 hover:bg-white/10 rounded transition-colors"
                        title="Toggle line numbers"
                    >
                        <span className="text-xs">#</span>
                    </button>

                    <button
                        onClick={handleCopy}
                        className="p-1.5 text-white/50 hover:text-white/80 hover:bg-white/10 rounded transition-colors"
                        title="Copy code"
                    >
                        {copied ? <span className="text-xs text-green-400">✓</span> : <Copy className="w-4 h-4" />}
                    </button>

                    <button
                        onClick={handleDownload}
                        className="p-1.5 text-white/50 hover:text-white/80 hover:bg-white/10 rounded transition-colors"
                        title="Download"
                    >
                        <Download className="w-4 h-4" />
                    </button>

                    {isLongCode && (
                        <button
                            onClick={() => setIsExpanded(!isExpanded)}
                            className="p-1.5 text-white/50 hover:text-white/80 hover:bg-white/10 rounded transition-colors"
                            title={isExpanded ? 'Collapse' : 'Expand'}
                        >
                            {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                        </button>
                    )}

                    {(language === 'bash' || language === 'sh' || language === 'shell' || language === 'python' || language === 'javascript') && onRun && (
                        <button
                            onClick={() => onRun(code, language)}
                            className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-all text-xs font-bold ml-2 shadow-sm"
                            title="Execute code"
                        >
                            <Terminal className="w-3 h-3" />
                            Run
                        </button>
                    )}

                    {onViewInCanvas && (
                        <button
                            onClick={() => onViewInCanvas(code, filename)}
                            className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-all text-xs font-bold ml-1 shadow-sm"
                            title="Open in Canvas"
                        >
                            <Layout className="w-3 h-3" />
                            Canvas
                        </button>
                    )}
                </div>
            </div>

            {/* Code content */}
            <div
                className={clsx(
                    'overflow-x-auto custom-scrollbar',
                    isLongCode && !isExpanded ? 'max-h-64' : ''
                )}
            >
                <pre className="p-4 text-sm font-mono leading-relaxed">
                    {showLineNumbersState ? (
                        <div className="flex">
                            <div className="select-none text-white/30 text-right pr-4 mr-4 border-r border-white/10">
                                {lines.map((_, i) => (
                                    <div key={i} className="leading-relaxed">{i + 1}</div>
                                ))}
                            </div>
                            <code className="text-emerald-400 whitespace-pre">{code}</code>
                        </div>
                    ) : (
                        <code className="text-emerald-400 whitespace-pre">{code}</code>
                    )}
                </pre>

                {!isExpanded && isLongCode && (
                    <button
                        onClick={() => setIsExpanded(true)}
                        className="w-full py-2 bg-gradient-to-t from-neutral-900 to-transparent text-center text-white/60 hover:text-white text-sm"
                    >
                        Show all {lines.length} lines
                    </button>
                )}
            </div>
        </div>
    );
}

// ==================== SPREADSHEET TABLE COMPONENT ====================

interface SpreadsheetTableProps {
    columns: string[];
    rows: any[][];
    title?: string;
    maxDisplayRows?: number;
}

function SpreadsheetTable({ columns, rows, title, maxDisplayRows = 20 }: SpreadsheetTableProps) {
    const [sortColumn, setSortColumn] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [filterText, setFilterText] = useState('');
    const [currentPage, setCurrentPage] = useState(0);
    const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);

    // Filter rows
    const filteredRows = useMemo(() => {
        if (!filterText) return rows;
        return rows.filter(row =>
            row.some(cell => String(cell).toLowerCase().includes(filterText.toLowerCase()))
        );
    }, [rows, filterText]);

    // Sort rows
    const sortedRows = useMemo(() => {
        if (!sortColumn) return filteredRows;
        const colIndex = columns.indexOf(sortColumn);
        if (colIndex === -1) return filteredRows;

        return [...filteredRows].sort((a, b) => {
            const aVal = a[colIndex];
            const bVal = b[colIndex];

            // Try numeric comparison
            const aNum = Number(aVal);
            const bNum = Number(bVal);
            if (!isNaN(aNum) && !isNaN(bNum)) {
                return sortDirection === 'asc' ? aNum - bNum : bNum - aNum;
            }

            // String comparison
            return sortDirection === 'asc'
                ? String(aVal).localeCompare(String(bVal))
                : String(bVal).localeCompare(String(aVal));
        });
    }, [filteredRows, sortColumn, sortDirection, columns]);

    // Paginate
    const totalPages = Math.ceil(sortedRows.length / maxDisplayRows);
    const paginatedRows = sortedRows.slice(
        currentPage * maxDisplayRows,
        (currentPage + 1) * maxDisplayRows
    );

    const handleSort = (column: string) => {
        if (sortColumn === column) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortColumn(column);
            setSortDirection('asc');
        }
    };

    const handleExport = () => {
        const csvContent = [
            columns.join(','),
            ...sortedRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = title ? `${title.replace(/\s+/g, '_')}.csv` : 'data.csv';
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="spreadsheet-container rounded-xl overflow-hidden border border-line bg-white shadow-sm my-4">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
                <div className="flex items-center gap-2">
                    <Table className="w-4 h-4 text-gray-500" />
                    {title && <span className="font-medium text-gray-700">{title}</span>}
                    <span className="text-xs text-gray-400">
                        ({rows.length} rows, {columns.length} cols)
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    {/* Search */}
                    <div className="relative">
                        <Search className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Filter..."
                            value={filterText}
                            onChange={(e) => {
                                setFilterText(e.target.value);
                                setCurrentPage(0);
                            }}
                            className="pl-7 pr-3 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-32"
                        />
                    </div>

                    {/* Export */}
                    <button
                        onClick={handleExport}
                        className="flex items-center gap-1 px-3 py-1.5 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-200 rounded-lg transition-colors"
                    >
                        <Download className="w-4 h-4" />
                        <span>Export</span>
                    </button>
                </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left text-sm">
                    <thead className="bg-gray-100 sticky top-0 z-10">
                        <tr>
                            {columns.map((col, i) => (
                                <th
                                    key={i}
                                    onClick={() => handleSort(col)}
                                    className="px-4 py-3 font-semibold text-gray-600 border-b border-r border-gray-200 cursor-pointer hover:bg-gray-200 transition-colors select-none"
                                >
                                    <div className="flex items-center gap-1">
                                        <span>{col}</span>
                                        {sortColumn === col && (
                                            <ArrowUpDown className={clsx('w-3 h-3', sortDirection === 'desc' ? 'rotate-180' : '')} />
                                        )}
                                    </div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {paginatedRows.map((row, rowIndex) => (
                            <tr
                                key={rowIndex}
                                className={clsx(
                                    'border-b border-gray-100 hover:bg-blue-50/50 transition-colors',
                                    selectedCell?.row === rowIndex && 'bg-blue-100'
                                )}
                            >
                                {row.map((cell, cellIndex) => (
                                    <td
                                        key={cellIndex}
                                        onClick={() => setSelectedCell({ row: rowIndex, col: cellIndex })}
                                        className={clsx(
                                            'px-4 py-2 border-r border-gray-100 text-gray-700 max-w-xs truncate',
                                            selectedCell?.row === rowIndex && selectedCell?.col === cellIndex && 'bg-blue-50'
                                        )}
                                    >
                                        {cell}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="flex items-center justify-between px-4 py-2 bg-gray-50 border-t border-gray-200">
                    <span className="text-xs text-gray-500">
                        Showing {currentPage * maxDisplayRows + 1} - {Math.min((currentPage + 1) * maxDisplayRows, sortedRows.length)} of {sortedRows.length}
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
                            disabled={currentPage === 0}
                            className="px-2 py-1 text-xs border border-gray-200 rounded hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Prev
                        </button>
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            const page = i + Math.max(0, currentPage - 2);
                            if (page >= totalPages) return null;
                            return (
                                <button
                                    key={page}
                                    onClick={() => setCurrentPage(page)}
                                    className={clsx(
                                        'px-2 py-1 text-xs rounded',
                                        currentPage === page
                                            ? 'bg-blue-500 text-white'
                                            : 'border border-gray-200 hover:bg-gray-200'
                                    )}
                                >
                                    {page + 1}
                                </button>
                            );
                        })}
                        <button
                            onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                            disabled={currentPage >= totalPages - 1}
                            className="px-2 py-1 text-xs border border-gray-200 rounded hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ==================== INLINE CHART COMPONENT ====================

interface InlineChartProps {
    chartType: 'bar' | 'line' | 'pie' | 'scatter' | 'doughnut';
    title?: string;
    labels: string[];
    datasets: {
        label: string;
        data: number[];
        backgroundColor?: string | string[];
        borderColor?: string | string[];
    }[];
}

function InlineChart({ chartType, title, labels, datasets }: InlineChartProps) {
    const colors = [
        'rgba(99, 102, 241, 0.8)',
        'rgba(236, 72, 153, 0.8)',
        'rgba(34, 197, 94, 0.8)',
        'rgba(245, 158, 11, 0.8)',
        'rgba(6, 182, 212, 0.8)',
        'rgba(168, 85, 247, 0.8)',
    ];

    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [activeDataset, setActiveDataset] = useState(0);

    // Calculate dimensions for different chart types
    const maxValue = Math.max(...datasets.flatMap(d => d.data), 1);

    // Bar chart rendering
    const renderBarChart = () => (
        <div className="flex items-end justify-between gap-2 h-48 px-4 pt-8">
            {labels.map((label, i) => {
                const value = datasets[activeDataset]?.data[i] || 0;
                const height = (value / maxValue) * 100;
                const color = colors[i % colors.length];

                return (
                    <div
                        key={i}
                        className="flex-1 flex flex-col items-center gap-1"
                        onMouseEnter={() => setHoveredIndex(i)}
                        onMouseLeave={() => setHoveredIndex(null)}
                    >
                        {hoveredIndex === i && (
                            <div className="bg-gray-900 text-white text-xs px-2 py-1 rounded -mb-1 whitespace-nowrap z-10">
                                {value}
                            </div>
                        )}
                        <div
                            className="w-full rounded-t-md transition-all duration-300 hover:opacity-80"
                            style={{
                                height: `${height}%`,
                                backgroundColor: color,
                                minHeight: value > 0 ? '4px' : '0'
                            }}
                        />
                        <span className="text-[10px] text-gray-500 truncate max-w-full">{label}</span>
                    </div>
                );
            })}
        </div>
    );

    // Line chart rendering
    const renderLineChart = () => {
        const points = labels.map((_, i) => {
            const value = datasets[activeDataset]?.data[i] || 0;
            const x = (i / (labels.length - 1 || 1)) * 100;
            const y = 100 - (value / maxValue) * 100;
            return { x, y, value };
        });

        const pathD = points.map((p, i) =>
            `${i === 0 ? 'M' : 'L'} ${p.x}% ${p.y}%`
        ).join(' ');

        return (
            <div className="relative h-48 px-4 pt-8">
                <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                    {/* Grid lines */}
                    {[0, 25, 50, 75, 100].map(y => (
                        <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#e5e7eb" strokeWidth="0.5" />
                    ))}

                    {/* Area fill */}
                    <path
                        d={`${pathD} L 100% 100% L 0% 100% Z`}
                        fill={`${colors[0]}20`}
                    />

                    {/* Line */}
                    <path
                        d={pathD}
                        fill="none"
                        stroke={colors[0]}
                        strokeWidth="2"
                        vectorEffect="non-scaling-stroke"
                    />

                    {/* Points */}
                    {points.map((p, i) => (
                        <circle
                            key={i}
                            cx={`${p.x}%`}
                            cy={`${p.y}%`}
                            r="1.5"
                            fill={colors[0]}
                            stroke="white"
                            strokeWidth="0.5"
                        />
                    ))}
                </svg>

                {/* X-axis labels */}
                <div className="flex justify-between px-4 mt-1">
                    {labels.filter((_, i) => i % Math.ceil(labels.length / 5) === 0).map((label, i) => (
                        <span key={i} className="text-[10px] text-gray-500">{label}</span>
                    ))}
                </div>
            </div>
        );
    };

    // Pie/Doughnut chart rendering
    const renderPieChart = () => {
        const total = datasets[activeDataset]?.data.reduce((a, b) => a + b, 0) || 1;
        let cumulativePercent = 0;

        const slices = labels.map((label, i) => {
            const value = datasets[activeDataset]?.data[i] || 0;
            const percent = value / total;
            const startAngle = cumulativePercent * 360;
            const endAngle = (cumulativePercent + percent) * 360;
            cumulativePercent += percent;

            return { label, value, percent, startAngle, endAngle, color: colors[i % colors.length] };
        });

        return (
            <div className="flex items-center gap-6 p-4">
                {/* Pie chart */}
                <div className="relative w-40 h-40">
                    <svg viewBox="-1 -1 2 2" className="w-full h-full -rotate-90">
                        {slices.map((slice, i) => {
                            const startX = Math.cos(slice.startAngle * Math.PI / 180);
                            const startY = Math.sin(slice.startAngle * Math.PI / 180);
                            const endX = Math.cos(slice.endAngle * Math.PI / 180);
                            const endY = Math.sin(slice.endAngle * Math.PI / 180);
                            const largeArc = slice.percent > 0.5 ? 1 : 0;

                            const pathD = chartType === 'doughnut'
                                ? `M ${startX * 0.6} ${startY * 0.6} A 0.6 0.6 0 ${largeArc} 1 ${endX * 0.6} ${endY * 0.6} L 0 0`
                                : `M 0 0 L ${startX} ${startY} A 1 1 0 ${largeArc} 1 ${endX} ${endY} Z`;

                            return (
                                <path
                                    key={i}
                                    d={pathD}
                                    fill={slice.color}
                                    className="hover:opacity-80 transition-opacity cursor-pointer"
                                    onMouseEnter={() => setHoveredIndex(i)}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                />
                            );
                        })}
                        {chartType === 'doughnut' && <circle cx="0" cy="0" r="0.35" fill="white" />}
                    </svg>

                    {hoveredIndex !== null && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="bg-gray-900 text-white text-xs px-2 py-1 rounded">
                                {slices[hoveredIndex].value}
                            </div>
                        </div>
                    )}
                </div>

                {/* Legend */}
                <div className="flex flex-col gap-1">
                    {slices.map((slice, i) => (
                        <div
                            key={i}
                            className={clsx(
                                'flex items-center gap-2 text-xs cursor-pointer',
                                hoveredIndex === i ? 'font-semibold' : 'text-gray-600'
                            )}
                            onMouseEnter={() => setHoveredIndex(i)}
                            onMouseLeave={() => setHoveredIndex(null)}
                        >
                            <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: slice.color }} />
                            <span className="truncate max-w-24">{slice.label}</span>
                            <span className="text-gray-400">({Math.round(slice.percent * 100)}%)</span>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    const renderChart = () => {
        switch (chartType) {
            case 'line':
                return renderLineChart();
            case 'pie':
            case 'doughnut':
                return renderPieChart();
            default:
                return renderBarChart();
        }
    };

    return (
        <div className="chart-container rounded-xl overflow-hidden border border-line bg-white shadow-sm my-4">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
                <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-gray-500" />
                    <span className="font-medium text-gray-700">{title || 'Chart'}</span>
                </div>

                {/* Dataset toggle */}
                {datasets.length > 1 && (
                    <div className="flex items-center gap-1">
                        {datasets.map((ds, i) => (
                            <button
                                key={i}
                                onClick={() => setActiveDataset(i)}
                                className={clsx(
                                    'px-2 py-1 text-xs rounded transition-colors',
                                    activeDataset === i
                                        ? 'bg-blue-500 text-white'
                                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                                )}
                            >
                                {ds.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Chart */}
            <div className="p-4">
                {renderChart()}
            </div>
        </div>
    );
}

// ==================== SLIDESHOW PREVIEW COMPONENT ====================

interface SlideshowPreviewProps {
    slides: { title?: string; content?: string; html?: string }[];
    title?: string;
}

function SlideshowPreview({ slides, title }: SlideshowPreviewProps) {
    const [currentSlide, setCurrentSlide] = useState(0);

    const slide = slides[currentSlide];
    const progress = ((currentSlide + 1) / slides.length) * 100;

    return (
        <div className="slideshow-container rounded-xl overflow-hidden border border-line bg-neutral-900 shadow-lg my-4">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2 bg-black/40 border-b border-white/10">
                <div className="flex items-center gap-2">
                    <Presentation className="w-4 h-4 text-white/60" />
                    <span className="text-sm text-white/80">{title || 'Slideshow'}</span>
                </div>
                <span className="text-xs text-white/40 font-mono">
                    {currentSlide + 1} / {slides.length}
                </span>
            </div>

            {/* Progress bar */}
            <div className="h-1 bg-white/10">
                <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${progress}%` }}
                />
            </div>

            {/* Slide content */}
            <div className="aspect-video flex items-center justify-center p-8 text-center">
                {slide.html ? (
                    <div
                        className="max-w-3xl text-white"
                        dangerouslySetInnerHTML={{ __html: slide.html }}
                    />
                ) : (
                    <div className="max-w-3xl">
                        {slide.title && (
                            <h2 className="text-4xl font-bold text-white mb-4">{slide.title}</h2>
                        )}
                        {slide.content && (
                            <p className="text-xl text-white/60 whitespace-pre-wrap">{slide.content}</p>
                        )}
                    </div>
                )}
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between px-4 py-3 bg-black/40 border-t border-white/10">
                <button
                    onClick={() => setCurrentSlide(Math.max(0, currentSlide - 1))}
                    disabled={currentSlide === 0}
                    className="px-4 py-2 text-sm text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    ← Previous
                </button>

                {/* Thumbnail strip */}
                <div className="flex items-center gap-1">
                    {slides.map((_, i) => (
                        <button
                            key={i}
                            onClick={() => setCurrentSlide(i)}
                            className={clsx(
                                'w-2 h-2 rounded-full transition-all',
                                i === currentSlide
                                    ? 'bg-blue-500 w-6'
                                    : 'bg-white/30 hover:bg-white/50'
                            )}
                        />
                    ))}
                </div>

                <button
                    onClick={() => setCurrentSlide(Math.min(slides.length - 1, currentSlide + 1))}
                    disabled={currentSlide >= slides.length - 1}
                    className="px-4 py-2 text-sm text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    Next →
                </button>
            </div>
        </div>
    );
}

// ==================== SMART OUTPUT MAIN COMPONENT ====================

interface SmartOutputProps {
    content: string;
    forceType?: OutputType;
    onAction?: (action: OutputAction) => void;
    onRunCode?: (code: string, language: string) => void;
    onViewInCanvas?: (content: any, type: string) => void;
}

export default function SmartOutput({ content, forceType, onAction, onRunCode, onViewInCanvas }: SmartOutputProps) {
    const outputType = forceType || detectOutputType(content);

    // Try to parse content based on detected type with error handling
    const parsedOutput = useMemo(() => {
        try {
            if (outputType === 'code') {
                return parseCodeBlock(content);
            }
            if (outputType === 'table') {
                return parseMarkdownTable(content);
            }
            if (outputType === 'chart') {
                return parseChartData(content);
            }
            if (outputType === 'slideshow') {
                return parseSlideshow(content);
            }
        } catch (error) {
            console.warn('SmartOutput parsing error:', error);
            // Fall through to text rendering on error
        }
        return null;
    }, [content, outputType]);

    // Render based on parsed type
    if (parsedOutput) {
        switch (parsedOutput.type) {
            case 'code':
                return (
                    <CodeBlock
                        code={parsedOutput.code}
                        language={parsedOutput.language}
                        filename={parsedOutput.filename}
                        onRun={onRunCode}
                        onViewInCanvas={(code, filename) => onViewInCanvas?.({ type: 'code', content: code, title: filename }, 'code')}
                    />
                );

            case 'table':
                return (
                    <SpreadsheetTable
                        columns={parsedOutput.columns}
                        rows={parsedOutput.rows}
                    />
                );

            case 'chart':
                return (
                    <InlineChart
                        chartType={parsedOutput.chartType}
                        title={parsedOutput.title}
                        labels={parsedOutput.labels}
                        datasets={parsedOutput.datasets}
                    />
                );

            case 'slideshow':
                return (
                    <SlideshowPreview
                        slides={parsedOutput.slides}
                        title={parsedOutput.title}
                    />
                );
        }
    }

    // Fallback: render with ReactMarkdown to preserve markdown formatting
    return (
        <div className="prose prose-sm max-w-none break-words overflow-x-auto no-scrollbar">
            <ReactMarkdown>
                {content}
            </ReactMarkdown>
        </div>
    );
}

// Export individual components for direct use
export { CodeBlock, SpreadsheetTable, InlineChart, SlideshowPreview };
