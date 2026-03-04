/**
 * Omniclaw Browser Controller
 * Chrome DevTools Protocol (CDP) integration for browser automation
 */

import type {
  BrowserConfig,
  BrowserState,
  BrowserTab,
  BrowserSnapshot,
  SnapshotElement,
  BrowserCommand,
  BrowserToolResult,
  NavigateParams,
  ClickParams,
  TypeParams,
  WaitParams,
  ScreenshotParams,
  SnapshotParams,
  CDPRequest,
  CDPResponse,
} from './types.ts';

const DEFAULT_CONFIG: BrowserConfig = {
  enabled: true,
  headless: false,
  cdpPort: 18800,
  defaultProfile: 'openclaw',
  profiles: {
    openclaw: { cdpPort: 18800, color: '#FF4500' },
    work: { cdpPort: 18801, color: '#0066CC' },
  },
  remoteCdpTimeoutMs: 1500,
  evaluateEnabled: true,
};

export class BrowserController {
  private config: BrowserConfig;
  private state: BrowserState = {
    running: false,
    profile: null,
    currentUrl: '',
    tabs: [],
    lastActivity: Date.now(),
  };
  private ws: WebSocket | null = null;
  private cdpId = 0;
  private pendingRequests: Map<number, { resolve: (v: any) => void; reject: (e: any) => void }> = new Map();
  private elementRefs: Map<string, any> = new Map();

  constructor(config: Partial<BrowserConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Start the browser
   */
  async start(profile?: string): Promise<BrowserToolResult> {
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    if (!isElectron) {
      return { success: false, result: null, error: 'Browser automation requires Electron environment' };
    }

    console.log('[Browser] Starting AI browser');
    const result = await (window as any).electronAPI.browserLaunch({ headless: this.config.headless });

    if (result.success) {
      this.state.running = true;
      this.state.lastActivity = Date.now();
      return { success: true, result: { status: 'started' } };
    }
    return { success: false, result: null, error: result.error || 'Failed to start browser' };
  }

  /**
   * Stop the browser
   */
  async stop(): Promise<BrowserToolResult> {
    console.log('[Browser] Stopping AI browser');
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    if (isElectron) {
      await (window as any).electronAPI.browserClose();
    }

    this.state.running = false;
    this.state.tabs = [];
    return { success: true, result: { stopped: true } };
  }

  /**
   * Navigate to URL
   */
  async navigate(params: NavigateParams): Promise<BrowserToolResult> {
    if (!this.state.running) await this.start();
    console.log('[Browser] Navigating to:', params.url);

    try {
      const result = await (window as any).electronAPI.browserNavigate(params.url);
      if (result.success) {
        this.state.currentUrl = params.url || result.url;
        this.state.lastActivity = Date.now();
        return { success: true, result: { url: this.state.currentUrl } };
      }
      return { success: false, result: null, error: result.error };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  /**
   * Get list of tabs (mocked since we use 1 hidden window for AI)
   */
  async getTabs(): Promise<BrowserToolResult> {
    return { success: true, result: { tabs: this.state.tabs } };
  }

  async newTab(): Promise<BrowserToolResult> {
    return { success: false, result: null, error: 'Multiple tabs not supported in Native mode' };
  }

  async selectTab(index: number): Promise<BrowserToolResult> {
    return { success: false, result: null, error: 'Multiple tabs not supported in Native mode' };
  }

  /**
   * Take snapshot of current page (DOM + interactive map)
   */
  async snapshot(params?: SnapshotParams): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };

    try {
      const result = await (window as any).electronAPI.browserGetState();
      if (!result.success) throw new Error(result.error);

      this.state.currentUrl = result.state.url;
      const snapshot: BrowserSnapshot = {
        url: result.state.url,
        title: result.state.title,
        timestamp: Date.now(),
        elements: result.state.elements // using simplified map directly
      };

      return { success: true, result: snapshot, snapshot };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  /**
   * Take screenshot
   */
  async screenshot(params?: ScreenshotParams): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };

    try {
      const result = await (window as any).electronAPI.browserScreenshot();
      if (!result.success) throw new Error(result.error);

      return {
        success: true,
        result: { screenshot: result.data },
        screenshot: result.data,
      };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  /**
   * Click element by AI ID
   */
  async click(params: ClickParams): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };
    console.log('[Browser] Clicking element:', params.ref);

    try {
      const result = await (window as any).electronAPI.browserClick(params.ref);
      if (!result.success) throw new Error(result.error);
      this.state.lastActivity = Date.now();
      return { success: true, result: { clicked: params.ref } };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  /**
   * Type text into element by AI ID
   */
  async type(params: TypeParams): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };
    console.log('[Browser] Typing into element:', params.ref);

    try {
      const result = await (window as any).electronAPI.browserType(params.ref, params.text, params.submit || false);
      if (!result.success) throw new Error(result.error);
      this.state.lastActivity = Date.now();
      return { success: true, result: { typed: params.text } };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  async extract(): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };

    try {
      const result = await (window as any).electronAPI.browserExtract();
      if (!result.success) throw new Error(result.error);
      return { success: true, result: { text: result.text } };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  /**
   * Wait for condition (Simplified)
   */
  async wait(params: WaitParams): Promise<BrowserToolResult> {
    // Basic sleep is easiest for native AI behavior without deep CDP
    const ms = params.timeout || 2000;
    await new Promise(r => setTimeout(r, ms));
    return { success: true, result: { waited: ms } };
  }

  async evaluate(params: any): Promise<BrowserToolResult> {
    return { success: false, result: null, error: 'Raw evaluation disabled in Native mode' };
  }

  async scroll(params: { direction?: string }): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };
    try {
      const result = await (window as any).electronAPI.browserScroll(params.direction || 'down');
      if (!result.success) throw new Error(result.error);
      return { success: true, result: { scrolled: params.direction } };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  async runScript(params: { text: string }): Promise<BrowserToolResult> {
    if (!this.state.running) return { success: false, result: null, error: 'Browser not running' };
    try {
      const result = await (window as any).electronAPI.browserRunScript(params.text);
      if (!result.success) throw new Error(result.error);
      return { success: true, result: { scriptResult: result.data } };
    } catch (error: any) {
      return { success: false, result: null, error: error.message };
    }
  }

  async getCookies(domain?: string): Promise<BrowserToolResult> {
    return { success: false, result: null, error: 'Cookie extraction not supported yet' };
  }

  /**
   * Execute browser command
   */
  async executeCommand(command: BrowserCommand): Promise<BrowserToolResult> {
    switch (command.action) {
      case 'start': return this.start(command.params?.profile);
      case 'stop': return this.stop();
      case 'navigate': return this.navigate(command.params as NavigateParams);
      case 'snapshot': return this.snapshot(command.params as SnapshotParams);
      case 'screenshot': return this.screenshot(command.params as ScreenshotParams);
      case 'click': return this.click(command.params as ClickParams);
      case 'type': return this.type(command.params as TypeParams);
      case 'scroll': return this.scroll(command.params as { direction: string });
      case 'run_script': return this.runScript(command.params as { text: string });
      case 'wait': return this.wait(command.params as WaitParams);
      case 'extract': return this.extract();
      default:
        return { success: false, result: null, error: "Unknown browser action: " + command.action };
    }
  }

  getState(): BrowserState {
    return { ...this.state };
  }

  getConfig(): BrowserConfig {
    return { ...this.config };
  }
}

// Export singleton instance
export const browserController = new BrowserController();
