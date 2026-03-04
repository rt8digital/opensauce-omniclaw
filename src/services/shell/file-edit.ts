/**
 * File Edit Tool — Precise search-and-replace file editing
 * Equivalent to OpenClaw's `edit` tool for surgical file modifications
 */

import type { ToolResult } from '../tools';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

/**
 * Perform precise file editing operations (search & replace, insert, etc.)
 */
export async function executeFileEdit(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    if (!isElectron) {
        return {
            success: false,
            result: null,
            error: 'File editing requires the OmniClaw Desktop application.',
        };
    }

    const electronAPI = (window as any).electronAPI;

    try {
        switch (action) {
            case 'replace': {
                // Search and replace in a file
                if (!params.path) return { success: false, result: null, error: 'Missing path' };
                if (params.search === undefined) return { success: false, result: null, error: 'Missing search string' };
                if (params.replacement === undefined) return { success: false, result: null, error: 'Missing replacement string' };

                const readResult = await electronAPI.fsReadFile(params.path);
                if (!readResult.success) {
                    return { success: false, result: null, error: `Cannot read file: ${readResult.error}` };
                }

                const content: string = readResult.content;
                const search: string = params.search;
                const replacement: string = params.replacement;

                // Find occurrence(s)
                const occurrences = content.split(search).length - 1;
                if (occurrences === 0) {
                    return {
                        success: false,
                        result: null,
                        error: `Search string not found in ${params.path}. Check that the text matches exactly (including whitespace).`,
                    };
                }

                // Replace (first occurrence only by default, all if replaceAll is true)
                let newContent: string;
                if (params.replaceAll) {
                    newContent = content.split(search).join(replacement);
                } else {
                    const idx = content.indexOf(search);
                    newContent = content.slice(0, idx) + replacement + content.slice(idx + search.length);
                }

                // Write back
                const writeResult = await electronAPI.fsWriteFile(params.path, newContent);
                if (!writeResult.success) {
                    return { success: false, result: null, error: `Failed to write: ${writeResult.error}` };
                }

                // Generate a simple diff
                const diff = generateSimpleDiff(search, replacement, params.path);

                return {
                    success: true,
                    result: {
                        path: params.path,
                        occurrencesFound: occurrences,
                        replaced: params.replaceAll ? occurrences : 1,
                        diff,
                    },
                };
            }

            case 'insert': {
                // Insert text at a specific line number
                if (!params.path) return { success: false, result: null, error: 'Missing path' };
                if (params.line === undefined) return { success: false, result: null, error: 'Missing line number' };
                if (!params.text) return { success: false, result: null, error: 'Missing text to insert' };

                const readResult = await electronAPI.fsReadFile(params.path);
                if (!readResult.success) {
                    return { success: false, result: null, error: `Cannot read file: ${readResult.error}` };
                }

                const lines = readResult.content.split('\n');
                const lineNum = Math.max(0, Math.min(params.line - 1, lines.length));
                const insertLines = params.text.split('\n');

                lines.splice(lineNum, 0, ...insertLines);

                const writeResult = await electronAPI.fsWriteFile(params.path, lines.join('\n'));
                if (!writeResult.success) {
                    return { success: false, result: null, error: `Failed to write: ${writeResult.error}` };
                }

                return {
                    success: true,
                    result: {
                        path: params.path,
                        insertedAt: params.line,
                        linesInserted: insertLines.length,
                    },
                };
            }

            case 'deleteLine':
            case 'delete_lines': {
                // Delete lines from a file
                if (!params.path) return { success: false, result: null, error: 'Missing path' };
                if (params.startLine === undefined) return { success: false, result: null, error: 'Missing startLine' };

                const readResult = await electronAPI.fsReadFile(params.path);
                if (!readResult.success) {
                    return { success: false, result: null, error: `Cannot read file: ${readResult.error}` };
                }

                const lines = readResult.content.split('\n');
                const start = Math.max(0, params.startLine - 1);
                const end = params.endLine ? Math.min(params.endLine, lines.length) : start + 1;
                const count = end - start;

                const deletedLines = lines.splice(start, count);

                const writeResult = await electronAPI.fsWriteFile(params.path, lines.join('\n'));
                if (!writeResult.success) {
                    return { success: false, result: null, error: `Failed to write: ${writeResult.error}` };
                }

                return {
                    success: true,
                    result: {
                        path: params.path,
                        deletedFrom: params.startLine,
                        deletedTo: end,
                        linesDeleted: count,
                        deletedContent: deletedLines.join('\n'),
                    },
                };
            }

            case 'view': {
                // View specific lines of a file
                if (!params.path) return { success: false, result: null, error: 'Missing path' };

                const readResult = await electronAPI.fsReadFile(params.path);
                if (!readResult.success) {
                    return { success: false, result: null, error: `Cannot read file: ${readResult.error}` };
                }

                const lines = readResult.content.split('\n');
                const start = Math.max(0, (params.startLine || 1) - 1);
                const end = Math.min(lines.length, params.endLine || lines.length);

                const selectedLines = lines.slice(start, end);
                const numberedContent = selectedLines
                    .map((line: string, i: number) => `${start + i + 1}: ${line}`)
                    .join('\n');

                return {
                    success: true,
                    result: {
                        path: params.path,
                        totalLines: lines.length,
                        startLine: start + 1,
                        endLine: end,
                        content: numberedContent,
                    },
                };
            }

            case 'grep': {
                // Search for pattern in file(s)
                if (!params.pattern) return { success: false, result: null, error: 'Missing pattern' };
                if (!params.path) return { success: false, result: null, error: 'Missing path' };

                // Use system grep/findstr for efficiency
                const grepCmd = process.platform === 'win32'
                    ? `findstr /n /i "${params.pattern}" "${params.path}"`
                    : `grep -rn "${params.pattern}" "${params.path}" || true`;

                const result = await electronAPI.shellExec({
                    command: grepCmd,
                    timeoutMs: 10000,
                    shell: true,
                });

                const matches = (result.result?.stdout || '')
                    .split('\n')
                    .filter((l: string) => l.trim())
                    .slice(0, params.maxResults || 50);

                return {
                    success: true,
                    result: {
                        pattern: params.pattern,
                        path: params.path,
                        matches,
                        count: matches.length,
                    },
                };
            }

            default:
                return {
                    success: false,
                    result: null,
                    error: `Unknown file edit action: ${action}. Available: replace, insert, delete_lines, view, grep`,
                };
        }
    } catch (error: any) {
        return { success: false, result: null, error: error.message };
    }
}

/**
 * Generate a simple unified diff representation
 */
function generateSimpleDiff(oldText: string, newText: string, filePath: string): string {
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');

    let diff = `--- ${filePath}\n+++ ${filePath}\n`;
    for (const line of oldLines) {
        diff += `- ${line}\n`;
    }
    for (const line of newLines) {
        diff += `+ ${line}\n`;
    }
    return diff;
}
