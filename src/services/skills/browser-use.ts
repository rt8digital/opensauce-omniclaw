/**
 * Browser Use Skill
 * Provides browser automation and control capabilities
 * Wraps the Electron main process browser control IPC handlers
 */

import type { ToolResult } from '../tools';

export interface BrowserLaunchArgs {
    url?: string;
    width?: number;
    height?: number;
    headless?: boolean;
}

export interface BrowserNavigateArgs {
    url: string;
}

export interface BrowserClickArgs {
    elementId: string;
}

export interface BrowserTypeArgs {
    elementId: string;
    text: string;
    submit?: boolean;
}

export interface BrowserScrollArgs {
    direction: 'up' | 'down';
}

export interface BrowserScriptArgs {
    script: string;
}

/**
 * Launch AI browser window
 */
export async function browserLaunch(args: BrowserLaunchArgs = {}): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        const result = await window.electronAPI.browserLaunch({
            url: args.url,
            width: args.width || 1280,
            height: args.height || 800,
            headless: args.headless || false,
        });

        return {
            success: true,
            result: result,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to launch browser',
        };
    }
}

/**
 * Close AI browser
 */
export async function browserClose(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        await window.electronAPI.browserClose();
        return {
            success: true,
            result: { closed: true },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to close browser',
        };
    }
}

/**
 * Navigate to URL
 */
export async function browserNavigate(args: BrowserNavigateArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        await window.electronAPI.browserNavigate(args.url);
        return {
            success: true,
            result: { url: args.url },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to navigate',
        };
    }
}

/**
 * Get browser state
 */
export async function browserGetState(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        const state = await window.electronAPI.browserGetState();
        return {
            success: true,
            result: state,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to get browser state',
        };
    }
}

/**
 * Click element by ID
 */
export async function browserClick(args: BrowserClickArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        await window.electronAPI.browserClick(args.elementId);
        return {
            success: true,
            result: { elementId: args.elementId },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to click element',
        };
    }
}

/**
 * Type text into element
 */
export async function browserType(args: BrowserTypeArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        await window.electronAPI.browserType(args.elementId, args.text, args.submit || false);
        return {
            success: true,
            result: { elementId: args.elementId, text: args.text },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to type text',
        };
    }
}

/**
 * Scroll page
 */
export async function browserScroll(args: BrowserScrollArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        await window.electronAPI.browserScroll(args.direction);
        return {
            success: true,
            result: { direction: args.direction },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to scroll',
        };
    }
}

/**
 * Run JavaScript in browser
 */
export async function browserRunScript(args: BrowserScriptArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        const result = await window.electronAPI.browserRunScript(args.script);
        return {
            success: true,
            result: result,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to run script',
        };
    }
}

/**
 * Extract page content
 */
export async function browserExtract(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        const content = await window.electronAPI.browserExtract();
        return {
            success: true,
            result: { content },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to extract content',
        };
    }
}

/**
 * Take browser screenshot
 */
export async function browserScreenshot(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Browser control requires Electron environment',
            };
        }

        const screenshot = await window.electronAPI.browserScreenshot();
        return {
            success: true,
            result: { screenshot },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to take screenshot',
        };
    }
}
