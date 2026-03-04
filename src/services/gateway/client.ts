/**
 * Omniclaw Gateway Client
 * WebSocket client for connecting to the Gateway control plane
 */

import {
  type GatewayMessage,
  type GatewayMessageType,
  type GatewayClient,
  type GatewayClientConfig,
  type SessionConfig,
  type ToolExecutionResult,
  type CanvasContent,
  type GatewayEvent,
} from './types.ts';

const DEFAULT_CLIENT_CONFIG: Partial<GatewayClientConfig> = {
  reconnect: true,
  maxReconnectAttempts: 5,
  reconnectInterval: 3000,
};

export class GatewayClientImpl implements GatewayClient {
  private config: GatewayClientConfig;
  private ws: WebSocket | null = null;
  private messageHandlers: Map<string, Set<(payload: any) => void>> = new Map();
  private eventHandlers: Map<string, Set<(payload: any) => void>> = new Map();
  private pendingRequests: Map<string, { resolve: (v: any) => void; reject: (e: any) => void }> = new Map();
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private authenticated = false;

  constructor(config: GatewayClientConfig) {
    this.config = { ...DEFAULT_CLIENT_CONFIG, ...config };
  }

  /**
   * Connect to the gateway
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        console.log('[GatewayClient] Connecting to:', this.config.url);

        // In browser, use native WebSocket
        // In Electron/Node, use 'ws' package
        this.ws = new WebSocket(this.config.url);

        this.ws.onopen = () => {
          console.log('[GatewayClient] Connected');
          this.reconnectAttempts = 0;

          // Send auth if token provided
          if (this.config.token) {
            this.send('auth:response', { token: this.config.token });
          }

          resolve();
        };

        this.ws.onclose = () => {
          console.log('[GatewayClient] Disconnected');
          this.authenticated = false;

          // Attempt reconnect
          if (this.config.reconnect && this.reconnectAttempts < this.config.maxReconnectAttempts!) {
            this.scheduleReconnect();
          }
        };

        this.ws.onerror = (error) => {
          console.error('[GatewayClient] Error:', error);
          reject(error);
        };

        this.ws.onmessage = (event) => {
          this.handleMessage(JSON.parse(event.data));
        };

      } catch (error: any) {
        reject(error);
      }
    });
  }

  /**
   * Disconnect from the gateway
   */
  async disconnect(): Promise<void> {
    return new Promise((resolve) => {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }

      console.log('[GatewayClient] Disconnected');
      resolve();
    });
  }

  /**
   * Send a message to the gateway
   */
  async send<T = any>(type: GatewayMessageType, payload: any): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected to gateway'));
        return;
      }

      const messageId = this.generateId();
      const message: GatewayMessage = {
        id: messageId,
        type,
        payload,
        timestamp: Date.now(),
      };

      // Store promise handlers for response
      this.pendingRequests.set(messageId, { resolve, reject });

      // Set timeout
      setTimeout(() => {
        if (this.pendingRequests.has(messageId)) {
          this.pendingRequests.delete(messageId);
          reject(new Error('Request timeout'));
        }
      }, 30000); // 30 second timeout

      this.ws.send(JSON.stringify(message));
    });
  }

  /**
   * Subscribe to events
   */
  subscribe(eventType: string, handler: (payload: any) => void): () => void {
    if (!this.eventHandlers.has(eventType)) {
      this.eventHandlers.set(eventType, new Set());
    }

    this.eventHandlers.get(eventType)!.add(handler);

    // Subscribe on gateway
    this.send('event:subscribe', { eventType });

    // Return unsubscribe function
    return () => {
      this.eventHandlers.get(eventType)?.delete(handler);
    };
  }

  /**
   * Check if authenticated
   */
  isAuthenticated(): boolean {
    return this.authenticated;
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: GatewayMessage): void {
    const { type, payload, id } = message;

    // Handle response to pending request
    if (this.pendingRequests.has(id)) {
      const handlers = this.pendingRequests.get(id)!;
      this.pendingRequests.delete(id);

      if (type === 'error') {
        handlers.reject(new Error(payload.error));
      } else {
        handlers.resolve(payload);
      }
      return;
    }

    // Handle auth challenge
    if (type === 'auth:challenge') {
      if (this.config.token) {
        this.send('auth:response', { token: this.config.token });
      }
      return;
    }

    // Handle auth response
    if (type === 'auth:response' && payload.success) {
      this.authenticated = true;
      console.log('[GatewayClient] Authenticated');
      return;
    }

    // Handle events
    if (type === 'event:received') {
      this.handleEvent(payload);
      return;
    }

    // Handle other message types
    const handlers = this.messageHandlers.get(type);
    if (handlers) {
      handlers.forEach(handler => handler(payload));
    }
  }

  /**
   * Handle event
   */
  private handleEvent(event: GatewayEvent): void {
    const handlers = this.eventHandlers.get(event.type);
    if (handlers) {
      handlers.forEach(handler => handler(event.payload));
    }
  }

  /**
   * Schedule reconnect
   */
  private scheduleReconnect(): void {
    this.reconnectAttempts++;
    const delay = this.config.reconnectInterval! * Math.pow(2, this.reconnectAttempts - 1);

    console.log(`[GatewayClient] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);

    this.reconnectTimer = setTimeout(() => {
      this.connect().catch(console.error);
    }, delay);
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
  }

  // ========== Convenience Methods ==========

  /**
   * Create a session
   */
  async createSession(config: Partial<SessionConfig>): Promise<SessionConfig> {
    const result = await this.send('session:create', config);
    return result.session;
  }

  /**
   * List sessions
   */
  async listSessions(): Promise<SessionConfig[]> {
    const result = await this.send('session:list', {});
    return result.sessions;
  }

  /**
   * Get session
   */
  async getSession(sessionId: string): Promise<SessionConfig> {
    const result = await this.send('session:get', { id: sessionId });
    return result.session;
  }

  /**
   * Update session
   */
  async updateSession(sessionId: string, updates: Partial<SessionConfig>): Promise<SessionConfig> {
    const result = await this.send('session:update', { id: sessionId, updates });
    return result.session;
  }

  /**
   * Delete session
   */
  async deleteSession(sessionId: string): Promise<boolean> {
    const result = await this.send('session:delete', { id: sessionId });
    return result.success;
  }

  /**
   * Execute a tool
   */
  async executeTool(toolName: string, args: any, sessionId?: string): Promise<ToolExecutionResult> {
    const result = await this.send('tool:execute', { toolName, args, sessionId });
    return result;
  }

  /**
   * Push canvas content
   */
  async pushCanvas(content: CanvasContent): Promise<void> {
    await this.send('canvas:push', content);
  }

  /**
   * Schedule a cron job
   */
  async scheduleCron(schedule: string, action: string, payload: any): Promise<any> {
    const result = await this.send('cron:schedule', { schedule, action, payload });
    return result.job;
  }

  /**
   * Register a webhook
   */
  async registerWebhook(url: string, events: string[]): Promise<any> {
    const result = await this.send('webhook:register', { url, events });
    return result.webhook;
  }

  /**
   * List skills
   */
  async listSkills(): Promise<any[]> {
    const result = await this.send('skill:list', {});
    return result.skills;
  }

  /**
   * Execute a skill tool
   */
  async executeSkill(skillName: string, toolName: string, args: any): Promise<any> {
    const result = await this.send('skill:execute', { skillName, toolName, args });
    return result;
  }
}

/**
 * Create gateway client
 */
export function createGatewayClient(config: GatewayClientConfig): GatewayClient {
  return new GatewayClientImpl(config);
}

/**
 * Get default gateway URL
 */
export function getDefaultGatewayUrl(): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  return `ws://${host}:18789`;
}
