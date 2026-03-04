/**
 * Computer Control Types
 */

export interface ComputerPosition {
    x: number;
    y: number;
}

export interface MouseClickParams {
    button: 'left' | 'right' | 'middle';
    clickCount: number;
}

export interface KeyboardTypeParams {
    text: string;
    delay?: number;
}

export interface ScreenshotResult {
    data: string; // Base64
    width: number;
    height: number;
}

export interface ComputerCommand {
    action: 'mouseMove' | 'mouseClick' | 'keyboardType' | 'screenCapture';
    params: any;
}

export interface ComputerToolResult {
    success: boolean;
    result: any;
    error?: string;
}
