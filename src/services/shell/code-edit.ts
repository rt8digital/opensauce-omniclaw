/**
 * Code Edit Tool — Robust diff-based code editing
 */

import type { ToolResult } from '../tools';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

export async function executeCodeEdit(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    if (!isElectron) {
        return {
            success: false,
            result: null,
            error: 'Code editing requires the OmniClaw Desktop application.',
        };
    }

    const electronAPI = (window as any).electronAPI;

    try {
        const readResult = await electronAPI.fsReadFile(params.path);
        if (!readResult.success) {
            return { success: false, result: null, error: `Cannot read file: ${readResult.error}` };
        }

        const content: string = readResult.content;
        let newContent: string = content;

        switch (action) {
            case 'applyDiff': {
                const { diff } = params;
                if (!diff) return { success: false, result: null, error: 'Missing diff' };

                try {
                    newContent = applyUnifiedDiff(content, diff);
                } catch (err: any) {
                    return { success: false, result: null, error: `Failed to apply diff: ${err.message}` };
                }
                break;
            }

            case 'multiReplace': {
                const { replacements } = params;
                if (!Array.isArray(replacements)) {
                    return { success: false, result: null, error: 'Replacements must be an array' };
                }

                for (const r of replacements) {
                    if (r.search === undefined || r.replacement === undefined) continue;
                    if (!newContent.includes(r.search)) {
                        return { success: false, result: null, error: `Search string not found: ${r.search}` };
                    }
                    newContent = newContent.replace(r.search, r.replacement);
                }
                break;
            }

            default:
                return { success: false, result: null, error: `Unknown codeEdit action: ${action}` };
        }

        const writeResult = await electronAPI.fsWriteFile(params.path, newContent);
        if (!writeResult.success) {
            return { success: false, result: null, error: `Failed to write: ${writeResult.error}` };
        }

        return {
            success: true,
            result: {
                path: params.path,
                action,
                changed: content !== newContent
            }
        };

    } catch (error: any) {
        return { success: false, result: null, error: error.message };
    }
}

/**
 * Basic Unified Diff application logic
 * Supports a simplified version of unified diffs
 */
function applyUnifiedDiff(content: string, diff: string): string {
    const lines = content.split('\n');
    const diffLines = diff.split('\n');
    const resultLines: string[] = [];

    let currentLine = 0;
    let i = 0;

    // Fast-forward headers
    while (i < diffLines.length && (diffLines[i].startsWith('---') || diffLines[i].startsWith('+++'))) {
        i++;
    }

    while (i < diffLines.length) {
        const line = diffLines[i];

        if (line.startsWith('@@')) {
            // Hunk header: @@ -start,len +start,len @@
            const match = line.match(/@@ -(\d+),?(\d+)? \+(\d+),?(\d+)? @@/);
            if (!match) {
                i++;
                continue;
            }

            const oldStart = parseInt(match[1]) - 1;

            // Context before hunk
            while (currentLine < oldStart && currentLine < lines.length) {
                resultLines.push(lines[currentLine]);
                currentLine++;
            }

            i++;
            while (i < diffLines.length && !diffLines[i].startsWith('@@')) {
                const hunkLine = diffLines[i];
                if (hunkLine.startsWith('+')) {
                    resultLines.push(hunkLine.slice(1));
                } else if (hunkLine.startsWith('-')) {
                    currentLine++;
                } else if (hunkLine.startsWith(' ')) {
                    resultLines.push(hunkLine.slice(1));
                    currentLine++;
                } else if (hunkLine === '') {
                    // Empty lines in hunk are usually context or added/removed empty lines
                    // In a many diff formats, an empty line means context line with 1 space prefix
                    // but sometimes it's just a blank line. We'll treat it as a blank context line.
                    resultLines.push('');
                    currentLine++;
                } else {
                    // Unexpected line format
                    break;
                }
                i++;
            }
        } else {
            i++;
        }
    }

    // Context after all hunks
    while (currentLine < lines.length) {
        resultLines.push(lines[currentLine]);
        currentLine++;
    }

    return resultLines.join('\n');
}
