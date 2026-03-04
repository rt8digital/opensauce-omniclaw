/**
 * Task Scheduler — OmniClaw cron-like task scheduling
 * Equivalent to OpenClaw's `cron` tool for recurring automation
 */

import type { ToolResult } from '../tools';

export interface ScheduledTask {
    id: string;
    name: string;
    command: string;
    cwd?: string;
    schedule: string; // cron expression or simple interval
    enabled: boolean;
    createdAt: number;
    lastRunAt?: number;
    lastResult?: string;
    nextRunAt?: number;
    runCount: number;
}

// In-memory task store (persists via localStorage in Electron)
const STORAGE_KEY = 'omniclaw_scheduled_tasks';
const tasks = new Map<string, ScheduledTask>();
const timers = new Map<string, ReturnType<typeof setInterval>>();

// Load tasks from storage on init
function loadTasks(): void {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
            const parsed = JSON.parse(stored) as ScheduledTask[];
            for (const task of parsed) {
                tasks.set(task.id, task);
            }
        }
    } catch {
        // Ignore parse errors
    }
}

function saveTasks(): void {
    try {
        const allTasks = Array.from(tasks.values());
        localStorage.setItem(STORAGE_KEY, JSON.stringify(allTasks));
    } catch {
        // Ignore storage errors
    }
}

function generateId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Parse a simple schedule string into milliseconds
 * Supports: "30s", "5m", "1h", "24h", "1d", "7d"
 */
function parseInterval(schedule: string): number | null {
    const match = schedule.match(/^(\d+)(s|m|h|d)$/);
    if (!match) return null;

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
        case 's': return value * 1000;
        case 'm': return value * 60 * 1000;
        case 'h': return value * 60 * 60 * 1000;
        case 'd': return value * 24 * 60 * 60 * 1000;
        default: return null;
    }
}

/**
 * Start running a scheduled task
 */
function startTask(task: ScheduledTask): void {
    const intervalMs = parseInterval(task.schedule);
    if (!intervalMs) return;

    // Clear existing timer
    const existing = timers.get(task.id);
    if (existing) clearInterval(existing);

    task.nextRunAt = Date.now() + intervalMs;
    saveTasks();

    const timer = setInterval(async () => {
        if (!task.enabled) return;

        const electronAPI = (window as any).electronAPI;
        if (!electronAPI?.shellExec) return;

        try {
            task.lastRunAt = Date.now();
            task.runCount++;

            const result = await electronAPI.shellExec({
                command: task.command,
                cwd: task.cwd,
                timeoutMs: 120000,
                shell: true,
            });

            task.lastResult = result.result?.exitCode === 0
                ? `OK: ${(result.result?.stdout || '').slice(0, 200)}`
                : `FAIL (exit ${result.result?.exitCode}): ${(result.result?.stderr || '').slice(0, 200)}`;

            task.nextRunAt = Date.now() + intervalMs;
            saveTasks();
        } catch (error: any) {
            task.lastResult = `ERROR: ${error.message}`;
            saveTasks();
        }
    }, intervalMs);

    timers.set(task.id, timer);
}

/**
 * Stop a scheduled task
 */
function stopTask(taskId: string): void {
    const timer = timers.get(taskId);
    if (timer) {
        clearInterval(timer);
        timers.delete(taskId);
    }
}

// Initialize on load
if (typeof window !== 'undefined') {
    loadTasks();
    // Restart enabled tasks
    for (const task of tasks.values()) {
        if (task.enabled) {
            startTask(task);
        }
    }
}

/**
 * Scheduler tool executor
 */
export async function executeScheduler(
    action: string,
    params: Record<string, any>
): Promise<ToolResult> {
    try {
        switch (action) {
            case 'add': {
                if (!params.command) return { success: false, result: null, error: 'Missing command' };
                if (!params.schedule) return { success: false, result: null, error: 'Missing schedule (e.g., "5m", "1h", "24h")' };

                const intervalMs = parseInterval(params.schedule);
                if (!intervalMs) {
                    return {
                        success: false,
                        result: null,
                        error: `Invalid schedule: ${params.schedule}. Use: 30s, 5m, 1h, 24h, 7d`,
                    };
                }

                const task: ScheduledTask = {
                    id: generateId(),
                    name: params.name || params.command.slice(0, 50),
                    command: params.command,
                    cwd: params.cwd,
                    schedule: params.schedule,
                    enabled: true,
                    createdAt: Date.now(),
                    runCount: 0,
                };

                tasks.set(task.id, task);
                saveTasks();
                startTask(task);

                return {
                    success: true,
                    result: {
                        id: task.id,
                        name: task.name,
                        schedule: task.schedule,
                        nextRunAt: task.nextRunAt,
                        message: `Task scheduled: "${task.name}" every ${task.schedule}`,
                    },
                };
            }

            case 'list': {
                const allTasks = Array.from(tasks.values()).map(t => ({
                    id: t.id,
                    name: t.name,
                    command: t.command.slice(0, 80),
                    schedule: t.schedule,
                    enabled: t.enabled,
                    runCount: t.runCount,
                    lastRunAt: t.lastRunAt ? new Date(t.lastRunAt).toISOString() : null,
                    lastResult: t.lastResult?.slice(0, 100),
                    nextRunAt: t.nextRunAt ? new Date(t.nextRunAt).toISOString() : null,
                }));

                return {
                    success: true,
                    result: { tasks: allTasks, count: allTasks.length },
                };
            }

            case 'remove':
            case 'delete': {
                if (!params.id) return { success: false, result: null, error: 'Missing task id' };

                stopTask(params.id);
                const deleted = tasks.delete(params.id);
                saveTasks();

                return {
                    success: deleted,
                    result: deleted ? { id: params.id, removed: true } : null,
                    error: deleted ? undefined : `Task not found: ${params.id}`,
                };
            }

            case 'enable': {
                if (!params.id) return { success: false, result: null, error: 'Missing task id' };

                const task = tasks.get(params.id);
                if (!task) return { success: false, result: null, error: `Task not found: ${params.id}` };

                task.enabled = true;
                saveTasks();
                startTask(task);

                return { success: true, result: { id: params.id, enabled: true } };
            }

            case 'disable': {
                if (!params.id) return { success: false, result: null, error: 'Missing task id' };

                const task = tasks.get(params.id);
                if (!task) return { success: false, result: null, error: `Task not found: ${params.id}` };

                task.enabled = false;
                stopTask(params.id);
                saveTasks();

                return { success: true, result: { id: params.id, enabled: false } };
            }

            case 'run': {
                // Run a task immediately (one-shot)
                if (!params.id) return { success: false, result: null, error: 'Missing task id' };

                const task = tasks.get(params.id);
                if (!task) return { success: false, result: null, error: `Task not found: ${params.id}` };

                const electronAPI = (window as any).electronAPI;
                if (!electronAPI?.shellExec) {
                    return { success: false, result: null, error: 'Shell execution not available' };
                }

                task.lastRunAt = Date.now();
                task.runCount++;

                const result = await electronAPI.shellExec({
                    command: task.command,
                    cwd: task.cwd,
                    timeoutMs: 120000,
                    shell: true,
                });

                task.lastResult = result.result?.exitCode === 0
                    ? `OK: ${(result.result?.stdout || '').slice(0, 500)}`
                    : `FAIL (exit ${result.result?.exitCode}): ${(result.result?.stderr || '').slice(0, 500)}`;
                saveTasks();

                return {
                    success: result.result?.exitCode === 0,
                    result: {
                        id: task.id,
                        stdout: result.result?.stdout,
                        stderr: result.result?.stderr,
                        exitCode: result.result?.exitCode,
                    },
                    error: result.result?.exitCode !== 0 ? result.result?.stderr : undefined,
                };
            }

            default:
                return {
                    success: false,
                    result: null,
                    error: `Unknown scheduler action: ${action}. Available: add, list, remove, enable, disable, run`,
                };
        }
    } catch (error: any) {
        return { success: false, result: null, error: error.message };
    }
}
