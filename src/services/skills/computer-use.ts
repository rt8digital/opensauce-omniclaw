/**
 * Computer Use Skill
 * Provides computer control capabilities (mouse, keyboard, screenshots)
 * Wraps the Electron main process computer control IPC handlers
 */

import type { ToolResult } from '../tools';

export interface MouseMoveArgs {
    x: number;
    y: number;
}

export interface MouseClickArgs {
    button?: 'left' | 'right' | 'middle';
    double?: boolean;
}

export interface KeyboardTypeArgs {
    text: string;
}

export interface ScreenCaptureResult {
    screenshot?: string; // base64 encoded image
    width: number;
    height: number;
}

/**
 * Move mouse to specific coordinates
 */
export async function mouseMove(args: MouseMoveArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        const result = await window.electronAPI.computerMouseMove(args.x, args.y);
        return {
            success: result.success,
            result: result,
            error: result.error,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to move mouse',
        };
    }
}

/**
 * Click mouse button
 */
export async function mouseClick(args: MouseClickArgs = {}): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        const result = await window.electronAPI.computerMouseClick({
            button: args.button || 'left',
        });
        return {
            success: result.success,
            result: result,
            error: result.error,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to click mouse',
        };
    }
}

/**
 * Type text using keyboard
 */
export async function keyboardType(args: KeyboardTypeArgs): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        const result = await window.electronAPI.computerKeyboardType({
            text: args.text,
        });
        return {
            success: result.success,
            result: result,
            error: result.error,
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
 * Capture screenshot of primary display
 */
export async function screenCapture(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        const result = await window.electronAPI.computerScreenCapture();
        return {
            success: result.success,
            result: result,
            error: result.error,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to capture screen',
        };
    }
}

/**
 * Get current computer state (mouse position, active window, etc.)
 */
export async function getComputerState(): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        const result = await window.electronAPI.computerGetPCState();
        return {
            success: result.success,
            result: result,
            error: result.error,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to get computer state',
        };
    }
}

/**
 * Press a key combination (e.g., Ctrl+C, Alt+Tab)
 */
export async function keyCombination(keys: string[]): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        // Convert keys to SendKeys format and type
        const keyString = keys.map(k => {
            // Handle special keys
            const specialKeys: Record<string, string> = {
                'ctrl': '^',
                'alt': '%',
                'shift': '+',
                'win': '#',
                'enter': '{ENTER}',
                'tab': '{TAB}',
                'escape': '{ESC}',
                'space': ' ',
                'up': '{UP}',
                'down': '{DOWN}',
                'left': '{LEFT}',
                'right': '{RIGHT}',
            };
            return specialKeys[k.toLowerCase()] || k;
        }).join('');

        const result = await window.electronAPI.computerKeyboardType({
            text: keyString,
        });

        return {
            success: result.success,
            result: { keys: keyString },
            error: result.error,
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Failed to press key combination',
        };
    }
}

/**
 * Scroll the screen
 */
export async function scroll(direction: 'up' | 'down' | 'left' | 'right', amount: number = 3): Promise<ToolResult> {
    try {
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Computer control requires Electron environment',
            };
        }

        // Use keyboard arrow keys to scroll
        const keyMap = {
            up: '{UP}',
            down: '{DOWN}',
            left: '{LEFT}',
            right: '{RIGHT}',
        };

        // Repeat the key press
        const keyString = keyMap[direction].repeat(amount);

        const result = await window.electronAPI.computerKeyboardType({
            text: keyString,
        });

        return {
            success: result.success,
            result: { direction, amount },
            error: result.error,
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
 * Wait for a specified duration
 */
export async function wait(durationMs: number): Promise<ToolResult> {
    await new Promise(resolve => setTimeout(resolve, durationMs));
    return {
        success: true,
        result: { waited: durationMs },
    };
}
