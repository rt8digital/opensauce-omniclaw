/**
 * Doc Edit Tool — Markdown-aware document editing
 */

import type { ToolResult } from '../tools';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

export async function executeDocEdit(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    if (!isElectron) {
        return {
            success: false,
            result: null,
            error: 'Document editing requires the OmniClaw Desktop application.',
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
            case 'replaceSection': {
                const { heading, replacement } = params;
                if (!heading || replacement === undefined) {
                    return { success: false, result: null, error: 'Missing heading or replacement' };
                }

                const lines = content.split('\n');
                let startLine = -1;
                let endLine = -1;
                let headingLevel = 0;

                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (line.startsWith('#')) {
                        const match = line.match(/^(#+)\s+(.*)$/);
                        if (match && match[2].toLowerCase() === heading.toLowerCase()) {
                            startLine = i;
                            headingLevel = match[1].length;
                            break;
                        }
                    }
                }

                if (startLine === -1) {
                    return { success: false, result: null, error: `Heading "${heading}" not found.` };
                }

                for (let i = startLine + 1; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (line.startsWith('#')) {
                        const match = line.match(/^(#+)\s+.*$/);
                        if (match && match[1].length <= headingLevel) {
                            endLine = i;
                            break;
                        }
                    }
                }

                if (endLine === -1) endLine = lines.length;

                const newLines = [
                    ...lines.slice(0, startLine + 1),
                    replacement,
                    ...lines.slice(endLine)
                ];
                newContent = newLines.join('\n');
                break;
            }

            case 'insertAfter': {
                const { after, text } = params;
                if (!after || !text) {
                    return { success: false, result: null, error: 'Missing "after" pattern or "text" to insert' };
                }

                const idx = content.indexOf(after);
                if (idx === -1) {
                    return { success: false, result: null, error: `Pattern "${after}" not found.` };
                }

                const insertPos = idx + after.length;
                newContent = content.slice(0, insertPos) + '\n' + text + content.slice(insertPos);
                break;
            }

            case 'applyDiff': {
                // Simple block replacement for now, similar to fileEdit but optimized for docs
                const { search, replacement } = params;
                if (search === undefined || replacement === undefined) {
                    return { success: false, result: null, error: 'Missing search or replacement' };
                }

                if (!content.includes(search)) {
                    return { success: false, result: null, error: 'Search text not found.' };
                }

                newContent = content.replace(search, replacement);
                break;
            }

            default:
                return { success: false, result: null, error: `Unknown docEdit action: ${action}` };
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
