/**
 * Python Script Executor Skill
 * Executes Python automation scripts for WhatsApp, browser control, and custom tasks
 */

import type { ToolResult } from '../tools';
import { executeShellCommand } from '../shell/executor.ts';
// Node.js-only modules - these will only be used in main process
let path: any;
let fs: any;
let PYTHON_SKILLS_DIR = '';

// Initialize Node.js modules only if running in Node/Electron main process
const isNode = typeof process !== 'undefined' && process?.versions?.node && typeof process.cwd === 'function';
if (isNode) {
    const _path = await import('path');
    const _fs = await import('fs/promises');
    path = _path;
    fs = _fs;

    // Get Python skills directory
    PYTHON_SKILLS_DIR = path.join(process.cwd(), 'skills-python');
} else {
    PYTHON_SKILLS_DIR = 'skills-python';
}

/**
 * Find Python executable
 */
async function findPythonPath(): Promise<string> {
    const pythonPaths = [
        'python',
        'python3',
        ...(isNode && path ? [
            path.join(process.cwd(), '.venv', 'Scripts', 'python.exe'),
            path.join(process.cwd(), 'venv', 'Scripts', 'python.exe'),
        ] : []),
        'C:\\Users\\Ilyas Shamoon\\AppData\\Local\\Programs\\Python\\Python3.11\\python.exe',
        'C:\\Users\\Ilyas Shamoon\\AppData\\Local\\Programs\\Python\\Python3.10\\python.exe',
        'C:\\Python39\\python.exe',
    ];

    for (const pythonPath of pythonPaths) {
        try {
            const result = await executeShellCommand('exec', {
                command: (typeof process !== 'undefined' && process.platform === 'win32') ? 'where' : 'which',
                args: [pythonPath],
                timeout: 5000,
            });

            if (result.success) {
                return pythonPath;
            }
        } catch {
            // Continue to next path
        }
    }

    // Default to 'python' and hope it's in PATH
    return 'python';
}

/**
 * Check if required Python packages are installed
 */
async function checkPythonDependencies(packages: string[]): Promise<{ installed: boolean; missing: string[] }> {
    const pythonPath = await findPythonPath();

    try {
        const checkCode = `
import sys
missing = []
packages = ${JSON.stringify(packages)}
for pkg in packages:
    try:
        __import__(pkg.replace('-', '_'))
    except ImportError:
        missing.append(pkg)

import json
print(json.dumps({'missing': missing, 'installed': len(missing) == 0}))
`;

        const result = await executeShellCommand('exec', {
            command: pythonPath,
            args: ['-c', checkCode],
            timeout: 10000,
        });

        if (result.success && result.result?.stdout) {
            const output = JSON.parse(result.result.stdout);
            return {
                installed: output.installed,
                missing: output.missing || [],
            };
        }
    } catch (error) {
        console.error('[PythonSkill] Dependency check failed:', error);
    }

    return { installed: false, missing: packages };
}

/**
 * Execute a Python script from the skills directory
 */
export async function executePythonScript(
    scriptName: string,
    args: string[] = [],
    options?: {
        timeout?: number;
        workingDir?: string;
        env?: Record<string, string>;
    }
): Promise<ToolResult> {
    try {
        const pythonPath = await findPythonPath();
        const scriptPath = path.join(PYTHON_SKILLS_DIR, scriptName);

        // Check if script exists
        try {
            await fs.access(scriptPath);
        } catch {
            return {
                success: false,
                result: null,
                error: `Python script not found: ${scriptName}. Expected at: ${scriptPath}`,
            };
        }

        // Build command
        const fullArgs = [scriptPath, ...args];

        const result = await executeShellCommand('exec', {
            command: pythonPath,
            args: fullArgs,
            cwd: options?.workingDir || PYTHON_SKILLS_DIR,
            env: options?.env,
            timeoutMs: options?.timeout || 60000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Script execution failed',
            };
        }

        // Try to parse JSON output
        const output = result.result?.stdout || '';
        try {
            const jsonMatch = output.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                return {
                    success: parsed.success !== false,
                    result: parsed,
                    error: parsed.error,
                };
            }
        } catch {
            // Not JSON output, return raw output
        }

        return {
            success: true,
            result: {
                stdout: output,
                stderr: result.result?.stderr,
                exitCode: 0,
            },
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to execute Python script',
        };
    }
}

/**
 * Verify Python setup and dependencies
 */
export async function verifyPythonSetup(): Promise<ToolResult> {
    try {
        const pythonPath = await findPythonPath();

        // Get Python version
        const versionResult = await executeShellCommand('exec', {
            command: pythonPath,
            args: ['--version'],
            timeout: 5000,
        });

        // Check required packages
        const requiredPackages = ['pyautogui', 'pillow', 'keyboard', 'pygetwindow'];
        const deps = await checkPythonDependencies(requiredPackages);

        return {
            success: true,
            result: {
                pythonPath,
                version: versionResult.result?.stdout?.trim() || 'unknown',
                dependencies: deps,
                skillsDirectory: PYTHON_SKILLS_DIR,
            },
        };
    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: `Python setup verification failed: ${error.message}`,
        };
    }
}

/**
 * Install required Python packages
 */
export async function installPythonPackages(packages: string[] = []): Promise<ToolResult> {
    try {
        const pythonPath = await findPythonPath();
        const packagesToInstall = packages.length > 0 ? packages : [
            'pyautogui',
            'pillow',
            'keyboard',
            'pygetwindow',
            'selenium',
        ];

        const installCommand = `${pythonPath} -m pip install ${packagesToInstall.join(' ')}`;

        const result = await executeShellCommand('exec', {
            command: installCommand,
            timeoutMs: 120000, // 2 minutes for installation
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Installation failed',
            };
        }

        return {
            success: true,
            result: {
                message: 'Packages installed successfully',
                packages: packagesToInstall,
                output: result.result?.stdout,
            },
        };
    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to install packages',
        };
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// WhatsApp Automation Tools
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Send WhatsApp message to contact
 */
export async function whatsappSendMessage(
    contact: string,
    message: string
): Promise<ToolResult> {
    return executePythonScript('whatsapp-automation.py', ['send', contact, message]);
}

/**
 * Respond to last message in current chat
 */
export async function whatsappRespond(message: string): Promise<ToolResult> {
    return executePythonScript('whatsapp-automation.py', ['respond', message]);
}

/**
 * Get WhatsApp status/info
 */
export async function whatsappGetStatus(): Promise<ToolResult> {
    return executePythonScript('whatsapp-automation.py', ['status']);
}

// ─────────────────────────────────────────────────────────────────────────────
// Browser Automation Tools
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Launch browser with optional URL
 */
export async function browserLaunch(
    url?: string,
    browser?: string
): Promise<ToolResult> {
    const args = ['launch'];
    if (url) args.push(url);
    return executePythonScript('browser-automation.py', args);
}

/**
 * Navigate browser to URL
 */
export async function browserNavigate(url: string): Promise<ToolResult> {
    return executePythonScript('browser-automation.py', ['navigate', url]);
}

/**
 * Type text in browser
 */
export async function browserType(text: string, submit?: boolean): Promise<ToolResult> {
    const args = ['type', text];
    if (submit) args.push('true');
    return executePythonScript('browser-automation.py', args);
}

/**
 * Take browser screenshot
 */
export async function browserScreenshot(savePath?: string): Promise<ToolResult> {
    const args = ['screenshot'];
    if (savePath) args.push(savePath);
    return executePythonScript('browser-automation.py', args);
}

/**
 * Execute browser automation step
 */
export async function browserExecuteStep(
    stepType: string,
    params: Record<string, any>
): Promise<ToolResult> {
    const stepData = JSON.stringify({ type: stepType, ...params });
    return executePythonScript('browser-automation.py', ['step', stepData]);
}

/**
 * Close browser
 */
export async function browserClose(): Promise<ToolResult> {
    return executePythonScript('browser-automation.py', ['close']);
}
