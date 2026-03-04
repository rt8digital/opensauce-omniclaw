/**
 * Process Manager — OmniClaw background process supervisor
 * Equivalent to OpenClaw's `process` tool for managing long-running processes
 */

import type { ToolResult } from '../tools';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

/**
 * Manage background processes — spawn, poll, log, write, kill, list
 * This is the equivalent of OpenClaw's process supervisor tool.
 */
export async function executeProcessManager(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    if (!isElectron) {
        return {
            success: false,
            result: null,
            error: 'Process management requires the OmniClaw Desktop application.',
        };
    }

    const electronAPI = (window as any).electronAPI;

    try {
        switch (action) {
            case 'spawn': {
                // Start a background process and return its processId
                const result = await electronAPI.processSpawn({
                    command: params.command,
                    cwd: params.cwd || params.workdir,
                    env: params.env,
                    timeoutMs: params.timeoutMs || params.timeout,
                    noOutputTimeoutMs: params.noOutputTimeoutMs,
                    label: params.label,
                });

                if (!result.success) {
                    return { success: false, result: null, error: result.error };
                }

                return {
                    success: true,
                    result: {
                        processId: result.processId,
                        pid: result.pid,
                        message: `Background process started: ${params.command.slice(0, 80)}`,
                    },
                };
            }

            case 'poll': {
                // Check if a process is still running
                const result = await electronAPI.processPoll(params.processId);
                if (!result.success) {
                    return { success: false, result: null, error: result.error };
                }

                return {
                    success: true,
                    result: {
                        processId: params.processId,
                        state: result.state,
                        running: result.state === 'running',
                        exitCode: result.exitCode,
                        durationMs: result.durationMs,
                    },
                };
            }

            case 'log': {
                // Get process output with optional offset/limit
                const result = await electronAPI.processLog(
                    params.processId,
                    params.offset || 0,
                    params.limit || 2000
                );

                if (!result.success) {
                    return { success: false, result: null, error: result.error };
                }

                return {
                    success: true,
                    result: {
                        processId: params.processId,
                        output: result.output,
                        totalLength: result.totalLength,
                        state: result.state,
                    },
                };
            }

            case 'write': {
                // Send raw data to process stdin (no newline)
                const result = await electronAPI.processWrite(
                    params.processId,
                    params.data || params.input
                );

                return {
                    success: result.success,
                    result: { processId: params.processId, sent: true },
                    error: result.error,
                };
            }

            case 'submit': {
                // Send data + newline to process stdin (like typing and pressing Enter)
                const data = (params.data || params.input || '') + '\n';
                const result = await electronAPI.processWrite(params.processId, data);

                return {
                    success: result.success,
                    result: { processId: params.processId, submitted: true },
                    error: result.error,
                };
            }

            case 'kill': {
                const result = await electronAPI.processKill(
                    params.processId,
                    params.signal || 'SIGTERM'
                );

                return {
                    success: result.success,
                    result: { processId: params.processId, killed: true },
                    error: result.error,
                };
            }

            case 'list': {
                const result = await electronAPI.processList();
                if (!result.success) {
                    return { success: false, result: null, error: result.error };
                }

                return {
                    success: true,
                    result: {
                        processes: result.processes,
                        count: result.processes.length,
                    },
                };
            }

            default:
                return {
                    success: false,
                    result: null,
                    error: `Unknown process action: ${action}. Available: spawn, poll, log, write, submit, kill, list`,
                };
        }
    } catch (error: any) {
        return { success: false, result: null, error: error.message };
    }
}
