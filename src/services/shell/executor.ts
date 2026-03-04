/**
 * Shell Executor — OmniClaw native command execution
 * Provides OpenClaw-style `exec` capabilities via Electron IPC
 */

import type { ToolResult } from '../tools';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

export interface ShellExecOptions {
    command: string;
    args?: string[];
    cwd?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
    shell?: boolean;
    /** If true, stream output in real time via events */
    stream?: boolean;
}

export interface ShellExecResult {
    stdout: string;
    stderr: string;
    exitCode: number | null;
    signal: string | null;
    timedOut: boolean;
    durationMs: number;
}

/**
 * Execute a shell command and return the result.
 * This is the core "exec" tool, equivalent to OpenClaw's exec.
 */
export async function executeShellCommand(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    if (!isElectron) {
        return {
            success: false,
            result: null,
            error: 'Shell execution requires the OmniClaw Desktop application.',
        };
    }

    const electronAPI = (window as any).electronAPI;

    try {
        switch (action) {
            case 'exec': {
                const result = await electronAPI.shellExec({
                    command: params.command,
                    args: params.args,
                    cwd: params.cwd,
                    env: params.env,
                    timeoutMs: params.timeoutMs ?? params.timeout ?? 30000,
                    shell: params.shell ?? true,
                });

                if (!result.success) {
                    return { success: false, result: null, error: result.error };
                }

                const output = result.result;
                // Return structured result
                return {
                    success: output.exitCode === 0 || output.exitCode === null,
                    result: {
                        stdout: output.stdout,
                        stderr: output.stderr,
                        exitCode: output.exitCode,
                        signal: output.signal,
                        timedOut: output.timedOut,
                        durationMs: output.durationMs,
                        // Convenience: combined output for the AI
                        output: (output.stdout + (output.stderr ? '\n[stderr]: ' + output.stderr : '')).trim(),
                    },
                };
            }

            case 'which': {
                // Check if a binary exists on the system
                const bin = params.binary || params.command;
                const whichCmd = process.platform === 'win32' ? 'where' : 'which';
                const result = await electronAPI.shellExec({
                    command: `${whichCmd} ${bin}`,
                    timeoutMs: 5000,
                    shell: true,
                });

                return {
                    success: true,
                    result: {
                        binary: bin,
                        exists: result.result?.exitCode === 0,
                        path: result.result?.stdout?.trim() || null,
                    },
                };
            }

            case 'env': {
                // Get environment variables
                const result = await electronAPI.shellExec({
                    command: process.platform === 'win32' ? 'set' : 'env',
                    timeoutMs: 5000,
                    shell: true,
                });

                return {
                    success: true,
                    result: {
                        env: result.result?.stdout || '',
                    },
                };
            }

            case 'info': {
                // Get system info
                const commands = process.platform === 'win32'
                    ? 'echo %OS% %PROCESSOR_ARCHITECTURE% & hostname & whoami'
                    : 'uname -a && hostname && whoami';

                const result = await electronAPI.shellExec({
                    command: commands,
                    timeoutMs: 5000,
                    shell: true,
                });

                return {
                    success: true,
                    result: {
                        platform: process.platform,
                        info: result.result?.stdout?.trim() || 'Unknown',
                    },
                };
            }

            default:
                return {
                    success: false,
                    result: null,
                    error: `Unknown shell action: ${action}. Available: exec, which, env, info`,
                };
        }
    } catch (error: any) {
        return { success: false, result: null, error: error.message };
    }
}
