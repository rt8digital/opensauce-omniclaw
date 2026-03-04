/**
 * Computer Controller Service
 * Interfaces with Electron IPC for system-level control
 */

import {
    ComputerPosition,
    MouseClickParams,
    KeyboardTypeParams,
    ComputerToolResult
} from './types.ts';

const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;

export class ComputerController {
    /**
     * Move mouse to position
     */
    async mouseMove(x: number, y: number): Promise<ComputerToolResult> {
        if (!isElectron) return this.electronRequired();

        try {
            const result = await (window as any).electronAPI.computerMouseMove(x, y);
            return { success: result.success, result: null, error: result.error };
        } catch (e: any) {
            return { success: false, result: null, error: e.message };
        }
    }

    /**
     * Click mouse
     */
    async mouseClick(params: Partial<MouseClickParams> = {}): Promise<ComputerToolResult> {
        if (!isElectron) return this.electronRequired();

        try {
            const result = await (window as any).electronAPI.computerMouseClick(params);
            return { success: result.success, result: null, error: result.error };
        } catch (e: any) {
            return { success: false, result: null, error: e.message };
        }
    }

    /**
     * Type text on keyboard
     */
    async keyboardType(params: KeyboardTypeParams): Promise<ComputerToolResult> {
        if (!isElectron) return this.electronRequired();

        try {
            const result = await (window as any).electronAPI.computerKeyboardType(params);
            return { success: result.success, result: null, error: result.error };
        } catch (e: any) {
            return { success: false, result: null, error: e.message };
        }
    }

    /**
     * Capture screen
     */
    async screenCapture(): Promise<ComputerToolResult> {
        if (!isElectron) return this.electronRequired();

        try {
            const result = await (window as any).electronAPI.computerScreenCapture();
            return { success: result.success, result: { screenshot: result.data }, error: result.error };
        } catch (e: any) {
            return { success: false, result: null, error: e.message };
        }
    }

    private electronRequired(): ComputerToolResult {
        return {
            success: false,
            result: null,
            error: 'Computer control requires the Electron desktop app.'
        };
    }
}

export const computerController = new ComputerController();
