/**
 * Skill Error Boundary & Circuit Breaker
 * Provides resilience for skill execution failures
 */

import type { LoadedSkill, SkillToolResult } from './types.ts';

export interface CircuitBreakerConfig {
    failureThreshold: number;      // Number of failures before opening circuit
    resetTimeoutMs: number;        // Time before attempting to close circuit
    halfOpenMaxCalls: number;      // Max calls in half-open state
}

export interface SkillExecutionError {
    type: 'dependency_missing' | 'runtime_error' | 'timeout' | 'rate_limited' | 'circuit_open';
    message: string;
    stack?: string;
    recoverable: boolean;
    retryable: boolean;
}

interface SkillHealth {
    skillName: string;
    state: 'closed' | 'open' | 'half-open';
    failures: number;
    successes: number;
    lastFailureAt: number;
    lastSuccessAt: number;
    nextRetryAt: number;
    consecutiveFailures: number;
}

const DEFAULT_CONFIG: CircuitBreakerConfig = {
    failureThreshold: 5,
    resetTimeoutMs: 30000, // 30 seconds
    halfOpenMaxCalls: 3,
};

/**
 * Skill Error Boundary with Circuit Breaker Pattern
 */
export class SkillErrorBoundary {
    private health = new Map<string, SkillHealth>();
    private config: CircuitBreakerConfig;
    private executionLog: Array<{
        skillName: string;
        toolName: string;
        timestamp: number;
        success: boolean;
        error?: string;
    }> = [];

    constructor(config: Partial<CircuitBreakerConfig> = {}) {
        this.config = { ...DEFAULT_CONFIG, ...config };
    }

    /**
     * Execute a skill tool with error boundary protection
     */
    async execute<T>(
        skill: LoadedSkill,
        toolName: string,
        handler: () => Promise<T>,
        timeoutMs: number = 30000
    ): Promise<SkillToolResult> {
        const skillName = skill.manifest.name;

        // Check circuit state
        const circuitCheck = this.checkCircuit(skillName);
        if (!circuitCheck.allowed) {
            return {
                success: false,
                result: null,
                error: circuitCheck.reason,
            };
        }

        try {
            // Execute with timeout
            const result = await this.executeWithTimeout(handler, timeoutMs);

            // Record success
            this.recordSuccess(skillName);
            this.logExecution(skillName, toolName, true);

            return {
                success: true,
                result,
            };
        } catch (error: any) {
            // Analyze error
            const executionError = this.analyzeError(error);

            // Record failure
            this.recordFailure(skillName, executionError);
            this.logExecution(skillName, toolName, false, executionError.message);

            // Emit error event for monitoring
            this.emitErrorEvent(skillName, toolName, executionError);

            return {
                success: false,
                result: null,
                error: this.formatErrorMessage(executionError),
            };
        }
    }

    /**
     * Check if circuit allows execution
     */
    private checkCircuit(skillName: string): { allowed: boolean; reason?: string } {
        const health = this.getHealth(skillName);

        switch (health.state) {
            case 'open':
                if (Date.now() >= health.nextRetryAt) {
                    // Transition to half-open
                    health.state = 'half-open';
                    health.failures = 0;
                    health.successes = 0;
                    console.log(`[SkillErrorBoundary] Circuit half-open for ${skillName}`);
                    return { allowed: true };
                }
                return {
                    allowed: false,
                    reason: `Circuit breaker open for "${skillName}". Retry after ${new Date(health.nextRetryAt).toISOString()}`,
                };

            case 'half-open':
                if (health.successes + health.failures >= this.config.halfOpenMaxCalls) {
                    return {
                        allowed: false,
                        reason: `Circuit breaker testing in progress for "${skillName}"`,
                    };
                }
                return { allowed: true };

            case 'closed':
            default:
                return { allowed: true };
        }
    }

    /**
     * Execute handler with timeout
     */
    private executeWithTimeout<T>(
        handler: () => Promise<T>,
        timeoutMs: number
    ): Promise<T> {
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error(`Skill execution timeout after ${timeoutMs}ms`));
            }, timeoutMs);

            handler()
                .then((result) => {
                    clearTimeout(timeout);
                    resolve(result);
                })
                .catch((error) => {
                    clearTimeout(timeout);
                    reject(error);
                });
        });
    }

    /**
     * Analyze error type
     */
    private analyzeError(error: any): SkillExecutionError {
        const message = error?.message || String(error);
        const stack = error?.stack;

        // Dependency errors
        if (message.includes('MODULE_NOT_FOUND') ||
            message.includes('Cannot find module') ||
            message.includes('required module')) {
            return {
                type: 'dependency_missing',
                message: `Missing dependency: ${message}`,
                stack,
                recoverable: false,
                retryable: false,
            };
        }

        // Timeout errors
        if (message.includes('timeout') || message.includes('ETIMEDOUT')) {
            return {
                type: 'timeout',
                message: `Execution timeout: ${message}`,
                stack,
                recoverable: true,
                retryable: true,
            };
        }

        // Rate limit errors
        if (message.includes('rate limit') ||
            message.includes('429') ||
            message.includes('Too Many Requests')) {
            return {
                type: 'rate_limited',
                message: `Rate limited: ${message}`,
                stack,
                recoverable: true,
                retryable: true,
            };
        }

        // Default runtime error
        return {
            type: 'runtime_error',
            message: `Runtime error: ${message}`,
            stack,
            recoverable: false,
            retryable: true,
        };
    }

    /**
     * Record successful execution
     */
    private recordSuccess(skillName: string): void {
        const health = this.getHealth(skillName);
        health.lastSuccessAt = Date.now();
        health.successes++;
        health.consecutiveFailures = 0;

        // Close circuit if in half-open and enough successes
        if (health.state === 'half-open' && health.successes >= this.config.halfOpenMaxCalls) {
            health.state = 'closed';
            health.failures = 0;
            console.log(`[SkillErrorBoundary] Circuit closed for ${skillName}`);
        }
    }

    /**
     * Record failed execution
     */
    private recordFailure(skillName: string, error: SkillExecutionError): void {
        const health = this.getHealth(skillName);
        health.lastFailureAt = Date.now();
        health.failures++;
        health.consecutiveFailures++;

        // Open circuit if threshold reached and error is retryable
        if (error.retryable && health.consecutiveFailures >= this.config.failureThreshold) {
            health.state = 'open';
            health.nextRetryAt = Date.now() + this.config.resetTimeoutMs;
            console.error(
                `[SkillErrorBoundary] Circuit opened for ${skillName} ` +
                `(${health.consecutiveFailures} consecutive failures). ` +
                `Retry after ${this.config.resetTimeoutMs}ms`
            );
        }
    }

    /**
     * Get or create health record
     */
    private getHealth(skillName: string): SkillHealth {
        if (!this.health.has(skillName)) {
            this.health.set(skillName, {
                skillName,
                state: 'closed',
                failures: 0,
                successes: 0,
                lastFailureAt: 0,
                lastSuccessAt: 0,
                nextRetryAt: 0,
                consecutiveFailures: 0,
            });
        }
        return this.health.get(skillName)!;
    }

    /**
     * Format error message for user
     */
    private formatErrorMessage(error: SkillExecutionError): string {
        const emoji = {
            dependency_missing: '📦',
            runtime_error: '💥',
            timeout: '⏱️',
            rate_limited: '🚦',
            circuit_open: '🔌',
        };

        return `${emoji[error.type]} ${error.message}`;
    }

    /**
     * Log execution for analytics
     */
    private logExecution(
        skillName: string,
        toolName: string,
        success: boolean,
        error?: string
    ): void {
        this.executionLog.push({
            skillName,
            toolName,
            timestamp: Date.now(),
            success,
            error,
        });

        // Keep only last 1000 entries
        if (this.executionLog.length > 1000) {
            this.executionLog = this.executionLog.slice(-1000);
        }
    }

    /**
     * Emit error event for external monitoring
     */
    private emitErrorEvent(
        skillName: string,
        toolName: string,
        error: SkillExecutionError
    ): void {
        // Dispatch custom event for AgentUI to catch
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('skill:error', {
                detail: {
                    skillName,
                    toolName,
                    error,
                    timestamp: Date.now(),
                },
            }));
        }
    }

    /**
     * Get health status for all skills
     */
    getHealthStatus(): Array<{
        skillName: string;
        state: string;
        consecutiveFailures: number;
        lastSuccess: string | null;
        lastFailure: string | null;
    }> {
        return Array.from(this.health.values()).map((h) => ({
            skillName: h.skillName,
            state: h.state,
            consecutiveFailures: h.consecutiveFailures,
            lastSuccess: h.lastSuccessAt ? new Date(h.lastSuccessAt).toISOString() : null,
            lastFailure: h.lastFailureAt ? new Date(h.lastFailureAt).toISOString() : null,
        }));
    }

    /**
     * Get execution statistics
     */
    getStats(skillName?: string): {
        total: number;
        successful: number;
        failed: number;
        successRate: number;
    } {
        const logs = skillName
            ? this.executionLog.filter((l) => l.skillName === skillName)
            : this.executionLog;

        const total = logs.length;
        const successful = logs.filter((l) => l.success).length;
        const failed = total - successful;

        return {
            total,
            successful,
            failed,
            successRate: total > 0 ? Math.round((successful / total) * 100) : 0,
        };
    }

    /**
     * Manually reset circuit for a skill
     */
    resetCircuit(skillName: string): void {
        const health = this.health.get(skillName);
        if (health) {
            health.state = 'closed';
            health.failures = 0;
            health.consecutiveFailures = 0;
            console.log(`[SkillErrorBoundary] Circuit manually reset for ${skillName}`);
        }
    }

    /**
     * Clear all health data
     */
    clear(): void {
        this.health.clear();
        this.executionLog = [];
    }
}

// Singleton instance
export const skillErrorBoundary = new SkillErrorBoundary();
