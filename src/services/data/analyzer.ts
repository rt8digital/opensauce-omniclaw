/**
 * Data Analysis & Spreadsheet Service
 * Provides data analysis, spreadsheet operations, and visualization capabilities
 */

import type { ToolResult } from '../tools.ts';

export interface DataAnalysisResult {
    summary: string;
    statistics: Record<string, any>;
    columns: string[];
    rowCount: number;
    sampleData: any[];
    charts?: ChartConfig[];
}

export interface ChartConfig {
    type: 'bar' | 'line' | 'pie' | 'scatter' | 'doughnut' | 'radar';
    title: string;
    labels: string[];
    datasets: {
        label: string;
        data: number[];
        backgroundColor?: string | string[];
        borderColor?: string | string[];
    }[];
}

export interface SpreadsheetOperation {
    action: 'read' | 'write' | 'analyze' | 'filter' | 'sort' | 'aggregate' | 'createChart';
    sheetData?: any[][];
    headers?: string[];
    params?: Record<string, any>;
}

/**
 * Analyze tabular data
 */
export function analyzeData(
    headers: string[],
    rows: any[][],
    options: { includeStats?: boolean; maxSampleRows?: number } = {}
): DataAnalysisResult {
    const { includeStats = true, maxSampleRows = 10 } = options;

    const statistics: Record<string, any> = {};

    if (includeStats) {
        for (let colIdx = 0; colIdx < headers.length; colIdx++) {
            const header = headers[colIdx];
            const values = rows.map(r => r[colIdx]).filter(v => v !== undefined && v !== null && v !== '');
            const numericValues = values.filter(v => !isNaN(Number(v))).map(Number);

            if (numericValues.length > values.length * 0.5) {
                // Numeric column
                statistics[header] = {
                    type: 'numeric',
                    count: numericValues.length,
                    sum: numericValues.reduce((a, b) => a + b, 0),
                    mean: numericValues.reduce((a, b) => a + b, 0) / numericValues.length,
                    min: Math.min(...numericValues),
                    max: Math.max(...numericValues),
                    median: getMedian(numericValues),
                    stdDev: getStdDev(numericValues),
                    missing: rows.length - values.length,
                };
            } else {
                // Categorical column
                const valueCounts: Record<string, number> = {};
                values.forEach(v => {
                    const key = String(v);
                    valueCounts[key] = (valueCounts[key] || 0) + 1;
                });

                const topValues = Object.entries(valueCounts)
                    .sort(([, a], [, b]) => b - a)
                    .slice(0, 10);

                statistics[header] = {
                    type: 'categorical',
                    count: values.length,
                    uniqueValues: Object.keys(valueCounts).length,
                    topValues: Object.fromEntries(topValues),
                    missing: rows.length - values.length,
                };
            }
        }
    }

    // Summary
    const numericCols = Object.entries(statistics).filter(([, s]) => s.type === 'numeric');
    const categoricalCols = Object.entries(statistics).filter(([, s]) => s.type === 'categorical');

    let summary = `Dataset: ${rows.length} rows × ${headers.length} columns\n`;
    summary += `Numeric columns: ${numericCols.length} | Categorical columns: ${categoricalCols.length}\n`;

    if (numericCols.length > 0) {
        summary += '\nNumeric Summary:\n';
        for (const [name, stats] of numericCols) {
            summary += `  ${name}: mean=${stats.mean.toFixed(2)}, min=${stats.min}, max=${stats.max}, std=${stats.stdDev.toFixed(2)}\n`;
        }
    }

    if (categoricalCols.length > 0) {
        summary += '\nCategorical Summary:\n';
        for (const [name, stats] of categoricalCols) {
            summary += `  ${name}: ${stats.uniqueValues} unique values\n`;
        }
    }

    return {
        summary,
        statistics,
        columns: headers,
        rowCount: rows.length,
        sampleData: rows.slice(0, maxSampleRows).map(row => {
            const obj: Record<string, any> = {};
            headers.forEach((h, i) => { obj[h] = row[i]; });
            return obj;
        }),
    };
}

/**
 * Filter data rows
 */
export function filterData(
    headers: string[],
    rows: any[][],
    column: string,
    operator: 'eq' | 'neq' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'startsWith',
    value: any
): any[][] {
    const colIdx = headers.indexOf(column);
    if (colIdx === -1) return rows;

    return rows.filter(row => {
        const cellValue = row[colIdx];
        const numValue = Number(cellValue);
        const numCompare = Number(value);

        switch (operator) {
            case 'eq': return String(cellValue) === String(value);
            case 'neq': return String(cellValue) !== String(value);
            case 'gt': return !isNaN(numValue) && numValue > numCompare;
            case 'lt': return !isNaN(numValue) && numValue < numCompare;
            case 'gte': return !isNaN(numValue) && numValue >= numCompare;
            case 'lte': return !isNaN(numValue) && numValue <= numCompare;
            case 'contains': return String(cellValue).toLowerCase().includes(String(value).toLowerCase());
            case 'startsWith': return String(cellValue).toLowerCase().startsWith(String(value).toLowerCase());
            default: return true;
        }
    });
}

/**
 * Sort data rows
 */
export function sortData(
    headers: string[],
    rows: any[][],
    column: string,
    direction: 'asc' | 'desc' = 'asc'
): any[][] {
    const colIdx = headers.indexOf(column);
    if (colIdx === -1) return rows;

    return [...rows].sort((a, b) => {
        const va = a[colIdx];
        const vb = b[colIdx];
        const na = Number(va);
        const nb = Number(vb);

        if (!isNaN(na) && !isNaN(nb)) {
            return direction === 'asc' ? na - nb : nb - na;
        }

        const sa = String(va || '');
        const sb = String(vb || '');
        return direction === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
}

/**
 * Aggregate data (group by + aggregate functions)
 */
export function aggregateData(
    headers: string[],
    rows: any[][],
    groupBy: string,
    aggregateColumn: string,
    aggregateFunc: 'sum' | 'avg' | 'count' | 'min' | 'max'
): { groupValue: string; result: number }[] {
    const groupIdx = headers.indexOf(groupBy);
    const aggIdx = headers.indexOf(aggregateColumn);
    if (groupIdx === -1) return [];

    const groups = new Map<string, number[]>();

    for (const row of rows) {
        const key = String(row[groupIdx] || 'Unknown');
        if (!groups.has(key)) groups.set(key, []);
        if (aggIdx !== -1) {
            const val = Number(row[aggIdx]);
            if (!isNaN(val)) groups.get(key)!.push(val);
        } else {
            groups.get(key)!.push(1);
        }
    }

    return Array.from(groups.entries()).map(([groupValue, values]) => {
        let result: number;
        switch (aggregateFunc) {
            case 'sum': result = values.reduce((a, b) => a + b, 0); break;
            case 'avg': result = values.reduce((a, b) => a + b, 0) / values.length; break;
            case 'count': result = values.length; break;
            case 'min': result = Math.min(...values); break;
            case 'max': result = Math.max(...values); break;
            default: result = values.length;
        }
        return { groupValue, result: Math.round(result * 100) / 100 };
    }).sort((a, b) => b.result - a.result);
}

/**
 * Generate chart configuration from data
 */
export function generateChart(
    headers: string[],
    rows: any[][],
    chartType: ChartConfig['type'],
    labelColumn: string,
    dataColumns: string[],
    title: string = 'Chart'
): ChartConfig {
    const labelIdx = headers.indexOf(labelColumn);
    const labels = labelIdx >= 0 ? rows.map(r => String(r[labelIdx])).slice(0, 50) : rows.map((_, i) => String(i + 1));

    const colors = [
        'rgba(99, 102, 241, 0.8)', 'rgba(236, 72, 153, 0.8)', 'rgba(34, 197, 94, 0.8)',
        'rgba(245, 158, 11, 0.8)', 'rgba(6, 182, 212, 0.8)', 'rgba(168, 85, 247, 0.8)',
        'rgba(239, 68, 68, 0.8)', 'rgba(20, 184, 166, 0.8)',
    ];

    const datasets = dataColumns.map((col, i) => {
        const colIdx = headers.indexOf(col);
        return {
            label: col,
            data: colIdx >= 0 ? rows.map(r => Number(r[colIdx]) || 0).slice(0, 50) : [],
            backgroundColor: chartType === 'pie' || chartType === 'doughnut'
                ? colors.slice(0, labels.length)
                : colors[i % colors.length],
            borderColor: colors[i % colors.length],
        };
    });

    return { type: chartType, title, labels: labels.slice(0, 50), datasets };
}

// Utility functions
function getMedian(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getStdDev(values: number[]): number {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const squareDiffs = values.map(v => Math.pow(v - mean, 2));
    return Math.sqrt(squareDiffs.reduce((a, b) => a + b, 0) / values.length);
}

/**
 * Tool executor for data analysis
 */
export async function executeDataAnalysis(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    try {
        const headers: string[] = params.headers || [];
        const rows: any[][] = params.rows || [];

        switch (action) {
            case 'analyze': {
                const result = analyzeData(headers, rows);
                return { success: true, result };
            }

            case 'filter': {
                const filtered = filterData(headers, rows, params.column, params.operator, params.value);
                return {
                    success: true,
                    result: {
                        filteredRows: filtered.length,
                        originalRows: rows.length,
                        data: filtered.slice(0, params.maxRows || 50).map(row => {
                            const obj: Record<string, any> = {};
                            headers.forEach((h, i) => { obj[h] = row[i]; });
                            return obj;
                        }),
                    },
                };
            }

            case 'sort': {
                const sorted = sortData(headers, rows, params.column, params.direction);
                return {
                    success: true,
                    result: {
                        rowCount: sorted.length,
                        data: sorted.slice(0, params.maxRows || 50).map(row => {
                            const obj: Record<string, any> = {};
                            headers.forEach((h, i) => { obj[h] = row[i]; });
                            return obj;
                        }),
                    },
                };
            }

            case 'aggregate': {
                const aggregated = aggregateData(headers, rows, params.groupBy, params.aggregateColumn, params.aggregateFunc);
                return { success: true, result: { groups: aggregated } };
            }

            case 'createChart': {
                const chart = generateChart(
                    headers, rows,
                    params.chartType || 'bar',
                    params.labelColumn || headers[0],
                    params.dataColumns || [headers[1]],
                    params.title
                );
                return { success: true, result: { chart } };
            }

            default:
                return { success: false, result: null, error: `Unknown data action: ${action}` };
        }
    } catch (error: any) {
        return { success: false, result: null, error: `Data analysis failed: ${error.message}` };
    }
}
