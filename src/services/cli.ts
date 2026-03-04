/**
 * CLI Integration Service
 * Manages communication with external AI CLI tools (qwen, qodercli, opencode, etc.)
 */

export interface CLIConfig {
  id: string;
  name: string;
  command: string;
  workingDir?: string;
  env?: Record<string, string>;
  isActive: boolean;
}

export interface CLIProcessInfo {
  id: string;
  command: string;
  workingDir: string;
  isReady: boolean;
  outputLength: number;
  lastActivity: number;
}

export interface CLIOutput {
  id: string;
  output: string;
  isError: boolean;
}

class CLIServiceClass {
  private isElectron: boolean;
  private outputListeners: Set<(output: CLIOutput) => void> = new Set();
  private exitListeners: Set<(id: string, code: number | null) => void> = new Set();
  private errorListeners: Set<(id: string, error: string) => void> = new Set();

  constructor() {
    this.isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    this.setupEventListeners();
  }

  private setupEventListeners() {
    if (!this.isElectron) return;

    const electronAPI = (window as any).electronAPI;

    electronAPI.onCliOutput((data: CLIOutput) => {
      this.outputListeners.forEach(listener => listener(data));
    });

    electronAPI.onCliExit((data: { id: string; code: number | null }) => {
      this.exitListeners.forEach(listener => listener(data.id, data.code));
    });

    electronAPI.onCliError((data: { id: string; error: string }) => {
      this.errorListeners.forEach(listener => listener(data.id, data.error));
    });
  }

  /**
   * Check if a CLI command exists on the system
   */
  async checkCommand(command: string): Promise<{ exists: boolean; path?: string }> {
    if (!this.isElectron) {
      return { exists: false };
    }

    const result = await (window as any).electronAPI.cliCheckCommand(command);
    return { exists: result.exists, path: result.path };
  }

  /**
   * Spawn a new CLI process
   */
  async spawn(config: CLIConfig): Promise<{ success: boolean; initialOutput?: string; error?: string }> {
    if (!this.isElectron) {
      return {
        success: false,
        error: 'CLI integration requires the Electron desktop app',
      };
    }

    try {
      const result = await (window as any).electronAPI.cliSpawn({
        id: config.id,
        command: config.command,
        workingDir: config.workingDir,
        env: config.env,
      });

      return {
        success: result.success,
        initialOutput: result.initialOutput,
        error: result.error,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Send input to a CLI process and wait for output
   */
  async send(
    id: string,
    input: string,
    options: { waitForOutput?: boolean; timeout?: number; sendEof?: boolean } = {}
  ): Promise<{ success: boolean; output?: string; timedOut?: boolean; exited?: boolean; error?: string }> {
    if (!this.isElectron) {
      return {
        success: false,
        error: 'CLI integration requires the Electron desktop app',
      };
    }

    try {
      const result = await (window as any).electronAPI.cliSend({
        id,
        input,
        waitForOutput: options.waitForOutput ?? true,
        timeout: options.timeout ?? 30000,
        sendEof: options.sendEof,
      });

      return {
        success: result.success,
        output: result.output,
        timedOut: result.timedOut,
        exited: result.exited,
        error: result.error,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get current output buffer
   */
  async getOutput(id: string): Promise<{ success: boolean; output: string; isReady: boolean; error?: string }> {
    if (!this.isElectron) {
      return { success: false, output: '', isReady: false, error: 'CLI integration requires Electron' };
    }

    try {
      const result = await (window as any).electronAPI.cliGetOutput(id);
      return result;
    } catch (error: any) {
      return { success: false, output: '', isReady: false, error: error.message };
    }
  }

  /**
   * Kill a CLI process
   */
  async kill(id: string): Promise<{ success: boolean; error?: string }> {
    if (!this.isElectron) {
      return { success: false, error: 'CLI integration requires Electron' };
    }

    try {
      const result = await (window as any).electronAPI.cliKill(id);
      return { success: result.success, error: result.error };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  /**
   * List active CLI processes
   */
  async list(): Promise<CLIProcessInfo[]> {
    if (!this.isElectron) {
      return [];
    }

    try {
      const result = await (window as any).electronAPI.cliList();
      return result.processes || [];
    } catch (error) {
      console.error('Failed to list CLI processes:', error);
      return [];
    }
  }

  /**
   * Subscribe to CLI output events
   */
  onOutput(listener: (output: CLIOutput) => void): () => void {
    this.outputListeners.add(listener);
    return () => this.outputListeners.delete(listener);
  }

  /**
   * Subscribe to CLI exit events
   */
  onExit(listener: (id: string, code: number | null) => void): () => void {
    this.exitListeners.add(listener);
    return () => this.exitListeners.delete(listener);
  }

  /**
   * Subscribe to CLI error events
   */
  onError(listener: (id: string, error: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  /**
   * Check if running in Electron with CLI support
   */
  isAvailable(): boolean {
    return this.isElectron;
  }
}

export const CLIService = new CLIServiceClass();
