/**
 * Skill Dependency Validator
 * Validates npm packages and environment variables required by skills
 */

import type { SkillManifest, SkillDependencies } from './types.ts';

export interface DependencyValidationResult {
    valid: boolean;
    npm: Array<{
        package: string;
        installed: boolean;
        version?: string;
        requiredVersion?: string;
        error?: string;
    }>;
    env: Array<{
        variable: string;
        present: boolean;
        value?: string;
    }>;
    errors: string[];
    warnings: string[];
}

export interface ValidationOptions {
    checkNpm: boolean;
    checkEnv: boolean;
    strictVersions: boolean;
    autoInstall: boolean;
}

const DEFAULT_OPTIONS: ValidationOptions = {
    checkNpm: true,
    checkEnv: true,
    strictVersions: false,
    autoInstall: false,
};

/**
 * Skill Dependency Validator
 */
export class SkillDependencyValidator {
    private cachedNpmList: Map<string, { version: string; path: string }> | null = null;
    private options: ValidationOptions;

    constructor(options: Partial<ValidationOptions> = {}) {
        this.options = { ...DEFAULT_OPTIONS, ...options };
    }

    /**
     * Validate all dependencies for a skill
     */
    async validate(manifest: SkillManifest): Promise<DependencyValidationResult> {
        const result: DependencyValidationResult = {
            valid: true,
            npm: [],
            env: [],
            errors: [],
            warnings: [],
        };

        if (!manifest.dependencies) {
            return result;
        }

        // Validate npm dependencies
        if (this.options.checkNpm && manifest.dependencies.npm) {
            const npmResult = await this.validateNpmDependencies(manifest.dependencies.npm);
            result.npm = npmResult.checks;
            result.errors.push(...npmResult.errors);
            result.warnings.push(...npmResult.warnings);
        }

        // Validate environment variables
        if (this.options.checkEnv && manifest.dependencies.env) {
            const envResult = this.validateEnvVariables(manifest.dependencies.env);
            result.env = envResult.checks;
            result.errors.push(...envResult.errors);
            result.warnings.push(...envResult.warnings);
        }

        result.valid = result.errors.length === 0;
        return result;
    }

    /**
     * Validate npm package dependencies
     */
    private async validateNpmDependencies(
        packages: string[]
    ): Promise<{
        checks: DependencyValidationResult['npm'];
        errors: string[];
        warnings: string[];
    }> {
        const checks: DependencyValidationResult['npm'] = [];
        const errors: string[] = [];
        const warnings: string[] = [];

        // Get installed packages cache
        const installedPackages = await this.getInstalledPackages();

        for (const pkgSpec of packages) {
            const { name, version: requiredVersion } = this.parsePackageSpec(pkgSpec);

            const installed = installedPackages.get(name);

            if (!installed) {
                checks.push({
                    package: name,
                    installed: false,
                    requiredVersion,
                    error: `Package "${name}" is not installed`,
                });
                errors.push(`Missing npm package: ${name}`);
            } else {
                const versionMatch = this.checkVersion(installed.version, requiredVersion);

                checks.push({
                    package: name,
                    installed: true,
                    version: installed.version,
                    requiredVersion,
                });

                if (requiredVersion && !versionMatch) {
                    const msg = `Package "${name}" version ${installed.version} does not satisfy required ${requiredVersion}`;
                    if (this.options.strictVersions) {
                        errors.push(msg);
                    } else {
                        warnings.push(msg);
                    }
                }
            }
        }

        return { checks, errors, warnings };
    }

    /**
     * Validate environment variables
     */
    private validateEnvVariables(
        variables: string[]
    ): {
        checks: DependencyValidationResult['env'];
        errors: string[];
        warnings: string[];
    } {
        const checks: DependencyValidationResult['env'] = [];
        const errors: string[] = [];
        const warnings: string[] = [];

        for (const varSpec of variables) {
            // Support format: "VAR_NAME" or "VAR_NAME:description"
            const [varName, description] = varSpec.split(':').map((s) => s.trim());
            const value = this.getEnvVariable(varName);

            if (value === undefined || value === '') {
                checks.push({
                    variable: varName,
                    present: false,
                });
                errors.push(
                    `Missing environment variable: ${varName}` +
                    (description ? ` (${description})` : '')
                );
            } else {
                checks.push({
                    variable: varName,
                    present: true,
                    value: this.maskSecret(value),
                });
            }
        }

        return { checks, errors, warnings };
    }

    /**
     * Get list of installed npm packages
     */
    private async getInstalledPackages(): Promise<Map<string, { version: string; path: string }>> {
        if (this.cachedNpmList) {
            return this.cachedNpmList;
        }

        const packages = new Map<string, { version: string; path: string }>();

        try {
            // In Electron main process, use child_process
            // Use indirect import to avoid Vite bundling issues
            if (typeof process !== 'undefined' && process.versions?.electron && typeof window === 'undefined') {
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const { execSync } = require('child_process');
                const output = execSync('npm list --json --depth=0', {
                    encoding: 'utf-8',
                    cwd: process.cwd(),
                });
                const npmList = JSON.parse(output);

                if (npmList.dependencies) {
                    for (const [name, info] of Object.entries(npmList.dependencies)) {
                        const dep = info as any;
                        packages.set(name, {
                            version: dep.version,
                            path: dep.path || '',
                        });
                    }
                }
            }
            // In renderer, check via Electron IPC
            else if (typeof window !== 'undefined' && window.electronAPI) {
                const result = await window.electronAPI.getNpmPackages?.();
                if (result?.success && result.packages) {
                    for (const [name, info] of Object.entries(result.packages)) {
                        const pkg = info as any;
                        packages.set(name, {
                            version: pkg.version,
                            path: pkg.path || '',
                        });
                    }
                }
            }
        } catch (error: any) {
            console.warn('[SkillDependencyValidator] Failed to get npm list:', error.message);
        }

        this.cachedNpmList = packages;
        return packages;
    }

    /**
     * Parse package specification (e.g., "lodash@^4.17.0" or "react@18.x")
     */
    private parsePackageSpec(spec: string): { name: string; version?: string } {
        // Handle scoped packages (@org/package)
        if (spec.startsWith('@')) {
            const match = spec.match(/^(@[^@]+\/[^@]+)(?:@(.+))?$/);
            if (match) {
                return { name: match[1], version: match[2] };
            }
        }

        // Handle regular packages
        const atIndex = spec.lastIndexOf('@');
        if (atIndex > 0) {
            return {
                name: spec.slice(0, atIndex),
                version: spec.slice(atIndex + 1),
            };
        }

        return { name: spec };
    }

    /**
     * Check if installed version satisfies required version
     */
    private checkVersion(installed: string, required?: string): boolean {
        if (!required) return true;

        // Handle basic semver ranges
        if (required.startsWith('^')) {
            const requiredMajor = parseInt(required.slice(1).split('.')[0], 10);
            const installedMajor = parseInt(installed.split('.')[0], 10);
            return installedMajor === requiredMajor;
        }

        if (required.startsWith('~')) {
            const requiredParts = required.slice(1).split('.').slice(0, 2);
            const installedParts = installed.split('.').slice(0, 2);
            return requiredParts.join('.') === installedParts.join('.');
        }

        if (required.endsWith('.x') || required.endsWith('.X')) {
            const requiredMajor = required.split('.')[0];
            const installedMajor = installed.split('.')[0];
            return requiredMajor === installedMajor;
        }

        if (required.startsWith('>=')) {
            return this.compareVersions(installed, required.slice(2)) >= 0;
        }

        if (required.startsWith('>')) {
            return this.compareVersions(installed, required.slice(1)) > 0;
        }

        // Exact version
        return installed === required;
    }

    /**
     * Compare two version strings
     */
    private compareVersions(v1: string, v2: string): number {
        const parts1 = v1.split('.').map(Number);
        const parts2 = v2.split('.').map(Number);

        for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
            const p1 = parts1[i] || 0;
            const p2 = parts2[i] || 0;
            if (p1 > p2) return 1;
            if (p1 < p2) return -1;
        }

        return 0;
    }

    /**
     * Get environment variable (works in both Node and browser)
     */
    private getEnvVariable(name: string): string | undefined {
        // In Node/Electron main
        if (typeof process !== 'undefined' && process.env) {
            return process.env[name];
        }
        // In browser/Electron renderer - not available
        return undefined;
    }

    /**
     * Mask secret values for logging
     */
    private maskSecret(value: string): string {
        if (value.length <= 8) return '***';
        return value.slice(0, 4) + '...' + value.slice(-4);
    }

    /**
     * Clear cached npm list
     */
    clearCache(): void {
        this.cachedNpmList = null;
    }

    /**
     * Generate installation command for missing dependencies
     */
    generateInstallCommand(result: DependencyValidationResult): string {
        const missing = result.npm
            .filter((n) => !n.installed)
            .map((n) => (n.requiredVersion ? `${n.package}@${n.requiredVersion}` : n.package));

        if (missing.length === 0) return '';

        return `npm install ${missing.join(' ')}`;
    }

    /**
     * Format validation result as user-friendly message
     */
    formatResult(result: DependencyValidationResult): string {
        const lines: string[] = [];

        if (result.valid) {
            lines.push('✅ All dependencies satisfied');
        } else {
            lines.push('❌ Dependency validation failed');
        }

        if (result.errors.length > 0) {
            lines.push('\nErrors:');
            result.errors.forEach((e) => lines.push(`  • ${e}`));
        }

        if (result.warnings.length > 0) {
            lines.push('\nWarnings:');
            result.warnings.forEach((w) => lines.push(`  • ${w}`));
        }

        const installCmd = this.generateInstallCommand(result);
        if (installCmd) {
            lines.push(`\nTo fix, run:\n  ${installCmd}`);
        }

        return lines.join('\n');
    }
}

// Singleton instance
export const skillDependencyValidator = new SkillDependencyValidator();

/**
 * Quick validation function
 */
export async function validateSkillDependencies(
    manifest: SkillManifest,
    options?: Partial<ValidationOptions>
): Promise<DependencyValidationResult> {
    const validator = new SkillDependencyValidator(options);
    return validator.validate(manifest);
}
