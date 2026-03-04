/**
 * Omniclaw Gateway Server
 * WebSocket control plane for agent communication
 */

import {
  type GatewayMessage,
  type GatewayMessageType,
  type GatewayConfig,
  type SessionConfig,
  type ToolExecutionRequest,
  type ToolExecutionResult,
  type CanvasContent,
  type CronJob,
  type WebhookConfig,
  type GatewayEvent,
} from './types.ts';

const DEFAULT_CONFIG: GatewayConfig = {
  port: 18789,
  bind: 'localhost',
  auth: {
    mode: 'token',
    token: undefined, // Generated on init
  },
  cors: {
    allowedOrigins: ['http://localhost:3000', 'http://localhost:5173'],
  },
  limits: {
    maxConnections: 100,
    maxMessageSize: 1024 * 1024, // 1MB
    rateLimitPerSecond: 50,
  },
};

export class GatewayServer {
  private config: GatewayConfig;
  private wsServer: any = null; // Use any to avoid build-time dependency on 'ws' in renderer
  private clients: Map<string, any> = new Map();
  private sessions: Map<string, SessionConfig> = new Map();
  private cronJobs: Map<string, CronJob> = new Map();
  private webhooks: Map<string, WebhookConfig> = new Map();
  private eventSubscribers: Map<string, Set<(event: GatewayEvent) => void>> = new Map();
  private rateLimits: Map<string, { count: number; resetAt: number }> = new Map();

  constructor(config: Partial<GatewayConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Generate auth token if not provided
    if (this.config.auth.mode === 'token' && !this.config.auth.token) {
      this.config.auth.token = this.generateToken();
      console.log('[Gateway] Generated auth token:', this.config.auth.token);
    }
  }

  /**
   * Start the gateway server
   */
  async start(): Promise<void> {
    // Avoid starting server in browser environment
    // Correct check for Electron Main vs Renderer
    const isRenderer = typeof window !== 'undefined' && typeof window.document !== 'undefined';
    if (isRenderer) {
      console.log('[Gateway] Skipping server start in renderer process');
      return;
    }

    return new Promise(async (resolve, reject) => {
      try {
        console.log('[Gateway] Loading WebSocket libraries...');
        const { WebSocketServer } = await import('ws');

        console.log('[Gateway] Starting on port', this.config.port);
        console.log('[Gateway] Bind:', this.config.bind);
        console.log('[Gateway] Auth mode:', this.config.auth.mode);

        this.wsServer = new WebSocketServer({
          port: this.config.port,
          host: this.config.bind === 'localhost' ? '127.0.0.1' : '0.0.0.0',
        });

        this.wsServer.on('listening', () => {
          console.log(`[Gateway] Server started successfully and listening on ${this.config.bind}:${this.config.port}`);
          resolve();
        });

        this.wsServer.on('connection', (ws: any, req: any) => this.handleConnection(ws, req));
        this.wsServer.on('error', (error: any) => {
          console.error('[Gateway] Server error:', error);
          reject(error);
        });

      } catch (error: any) {
        console.error('[Gateway] Failed to start server components:', error);
        reject(error);
      }
    });
  }

  /**
   * Stop the gateway server
   */
  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.wsServer) {
        this.wsServer.close(() => {
          console.log('[Gateway] Server stopped');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Handle new WebSocket connection
   */
  private handleConnection(ws: any, req: any): void {
    const clientId = this.generateId();
    this.clients.set(clientId, ws);

    console.log(`[Gateway] Client connected: ${clientId}`);

    ws.on('message', (data: any) => this.handleMessage(clientId, data));
    ws.on('close', () => this.handleDisconnect(clientId));
    ws.on('error', (error: any) => this.handleError(clientId, error));

    // Send auth challenge if enabled
    if (this.config.auth.mode === 'token') {
      this.send(clientId, {
        type: 'auth:challenge',
        payload: { message: 'Please provide auth token' },
      });
    }
  }

  /**
   * Handle incoming message
   */
  private async handleMessage(clientId: string, data: any): Promise<void> {
    try {
      const message: GatewayMessage = JSON.parse(data);

      // Rate limiting
      if (!this.checkRateLimit(clientId)) {
        this.send(clientId, {
          type: 'error',
          payload: { error: 'Rate limit exceeded' },
        });
        return;
      }

      // Handle message based on type
      await this.routeMessage(clientId, message);

    } catch (error: any) {
      this.send(clientId, {
        type: 'error',
        payload: { error: error.message },
      });
    }
  }

  /**
   * Route message to appropriate handler
   */
  private async routeMessage(clientId: string, message: GatewayMessage): Promise<void> {
    const { type, payload } = message;

    switch (type) {
      case 'ping':
        this.send(clientId, { type: 'pong', payload: { timestamp: Date.now() } });
        break;

      case 'auth:response':
        this.handleAuth(clientId, payload);
        break;

      case 'session:create':
        this.handleSessionCreate(clientId, payload);
        break;

      case 'session:list':
        this.handleSessionList(clientId);
        break;

      case 'session:get':
        this.handleSessionGet(clientId, payload);
        break;

      case 'session:update':
        this.handleSessionUpdate(clientId, payload);
        break;

      case 'session:delete':
        this.handleSessionDelete(clientId, payload);
        break;

      case 'tool:execute':
        this.handleToolExecute(clientId, payload);
        break;

      case 'canvas:push':
        this.handleCanvasPush(clientId, payload);
        break;

      case 'cron:schedule':
        this.handleCronSchedule(clientId, payload);
        break;

      case 'webhook:register':
        this.handleWebhookRegister(clientId, payload);
        break;

      case 'skill:list':
        this.handleSkillList(clientId);
        break;

      case 'skill:execute':
        this.handleSkillExecute(clientId, payload);
        break;

      case 'event:subscribe':
        this.handleEventSubscribe(clientId, payload);
        break;

      default:
        console.warn(`[Gateway] Unknown message type: ${type}`);
        this.send(clientId, {
          type: 'error',
          payload: { error: `Unknown message type: ${type}` },
        });
    }
  }

  /**
   * Handle authentication
   */
  private handleAuth(clientId: string, payload: any): void {
    if (this.config.auth.mode !== 'token') {
      this.send(clientId, {
        type: 'error',
        payload: { error: 'Auth not required' },
      });
      return;
    }

    if (payload.token === this.config.auth.token) {
      console.log(`[Gateway] Client authenticated: ${clientId}`);
      // Mark client as authenticated
    } else {
      console.warn(`[Gateway] Auth failed for client: ${clientId}`);
      this.send(clientId, {
        type: 'error',
        payload: { error: 'Invalid auth token' },
      });
      this.clients.delete(clientId);
    }
  }

  /**
   * Handle session creation
   */
  private handleSessionCreate(clientId: string, payload: any): void {
    const session: SessionConfig = {
      id: payload.id || this.generateId(),
      name: payload.name,
      model: payload.model,
      thinkingLevel: payload.thinkingLevel,
      verboseLevel: payload.verboseLevel,
      sandbox: payload.sandbox,
      tools: payload.tools,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.sessions.set(session.id, session);

    this.send(clientId, {
      type: 'session:create',
      payload: { session },
    });

    console.log(`[Gateway] Session created: ${session.id}`);
  }

  /**
   * Handle session list
   */
  private handleSessionList(clientId: string): void {
    const sessions = Array.from(this.sessions.values());
    this.send(clientId, {
      type: 'session:list',
      payload: { sessions },
    });
  }

  /**
   * Handle session get
   */
  private handleSessionGet(clientId: string, payload: any): void {
    const session = this.sessions.get(payload.id);
    if (!session) {
      this.send(clientId, {
        type: 'error',
        payload: { error: `Session not found: ${payload.id}` },
      });
      return;
    }

    this.send(clientId, {
      type: 'session:get',
      payload: { session },
    });
  }

  /**
   * Handle session update
   */
  private handleSessionUpdate(clientId: string, payload: any): void {
    const session = this.sessions.get(payload.id);
    if (!session) {
      this.send(clientId, {
        type: 'error',
        payload: { error: `Session not found: ${payload.id}` },
      });
      return;
    }

    Object.assign(session, payload.updates, { updatedAt: Date.now() });
    this.sessions.set(session.id, session);

    this.send(clientId, {
      type: 'session:update',
      payload: { session },
    });
  }

  /**
   * Handle session delete
   */
  private handleSessionDelete(clientId: string, payload: any): void {
    const deleted = this.sessions.delete(payload.id);

    this.send(clientId, {
      type: 'session:delete',
      payload: { success: deleted, id: payload.id },
    });
  }

  /**
   * Handle tool execution
   */
  private async handleToolExecute(clientId: string, payload: ToolExecutionRequest): Promise<void> {
    console.log(`[Gateway] Tool execution requested: ${payload.toolName}`);

    // In production, route to appropriate tool handler
    // For now, return simulated result
    this.send(clientId, {
      type: 'tool:result',
      payload: {
        toolName: payload.toolName,
        result: { success: true, data: 'Simulated tool result' },
        executionTime: Math.random() * 100,
      },
    });
  }

  /**
   * Handle canvas push
   */
  private handleCanvasPush(clientId: string, payload: CanvasContent): void {
    console.log(`[Gateway] Canvas update from ${clientId}:`, payload.type);

    // Broadcast to all canvas subscribers
    this.broadcast({
      type: 'canvas:update',
      payload,
    }, clientId);
  }

  /**
   * Handle cron scheduling
   */
  private handleCronSchedule(clientId: string, payload: CronJob): void {
    const job: CronJob = {
      ...payload,
      id: payload.id || this.generateId(),
      enabled: payload.enabled ?? true,
    };

    this.cronJobs.set(job.id, job);

    // In production, schedule the job with node-cron
    console.log(`[Gateway] Cron job scheduled: ${job.id} (${job.schedule})`);

    this.send(clientId, {
      type: 'cron:schedule',
      payload: { job },
    });
  }

  /**
   * Handle webhook registration
   */
  private handleWebhookRegister(clientId: string, payload: WebhookConfig): void {
    const webhook: WebhookConfig = {
      ...payload,
      id: payload.id || this.generateId(),
      enabled: payload.enabled ?? true,
    };

    this.webhooks.set(webhook.id, webhook);

    console.log(`[Gateway] Webhook registered: ${webhook.id} -> ${webhook.url}`);

    this.send(clientId, {
      type: 'webhook:register',
      payload: { webhook },
    });
  }

  /**
   * Handle skill list
   */
  private handleSkillList(clientId: string): void {
    // In production, get from skill registry
    this.send(clientId, {
      type: 'skill:list',
      payload: {
        skills: [
          { name: 'legal-research', version: '1.0.0', enabled: true },
          { name: 'contract-review', version: '1.0.0', enabled: true },
        ]
      },
    });
  }

  /**
   * Handle skill execution
   */
  private async handleSkillExecute(clientId: string, payload: any): Promise<void> {
    console.log(`[Gateway] Skill execution requested: ${payload.skillName}:${payload.toolName}`);

    // In production, route to skill registry
    this.send(clientId, {
      type: 'skill:execute',
      payload: {
        success: true,
        result: { data: 'Simulated skill result' },
      },
    });
  }

  /**
   * Handle event subscription
   */
  private handleEventSubscribe(clientId: string, payload: any): void {
    const eventType = payload.eventType;

    if (!this.eventSubscribers.has(eventType)) {
      this.eventSubscribers.set(eventType, new Set());
    }

    const handler = (event: GatewayEvent) => {
      this.send(clientId, {
        type: 'event:received',
        payload: event,
      });
    };

    this.eventSubscribers.get(eventType)!.add(handler);

    console.log(`[Gateway] Client ${clientId} subscribed to ${eventType}`);
  }

  /**
   * Handle client disconnect
   */
  private handleDisconnect(clientId: string): void {
    this.clients.delete(clientId);
    console.log(`[Gateway] Client disconnected: ${clientId}`);
  }

  /**
   * Handle client error
   */
  private handleError(clientId: string, error: any): void {
    console.error(`[Gateway] Client error ${clientId}:`, error);
  }

  /**
   * Send message to a specific client
   */
  private send(clientId: string, message: Omit<GatewayMessage, 'id' | 'timestamp'>): void {
    const fullMessage: GatewayMessage = {
      ...message,
      id: this.generateId(),
      timestamp: Date.now(),
    };

    const client = this.clients.get(clientId);
    if (client && client.readyState === 1) { // WebSocket.OPEN
      client.send(JSON.stringify(fullMessage));
    }
  }

  /**
   * Broadcast message to all clients
   */
  private broadcast(message: Omit<GatewayMessage, 'id' | 'timestamp'>, excludeClientId?: string): void {
    for (const [clientId] of this.clients) {
      if (clientId !== excludeClientId) {
        this.send(clientId, message);
      }
    }
  }

  /**
   * Check rate limit
   */
  private checkRateLimit(clientId: string): boolean {
    const now = Date.now();
    let rateInfo = this.rateLimits.get(clientId);

    if (!rateInfo || now > rateInfo.resetAt) {
      rateInfo = { count: 0, resetAt: now + 1000 };
      this.rateLimits.set(clientId, rateInfo);
    }

    if (rateInfo.count >= this.config.limits.rateLimitPerSecond) {
      return false;
    }

    rateInfo.count++;
    return true;
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
  }

  /**
   * Generate auth token
   */
  private generateToken(): string {
    // Platform-agnostic token generation
    // crypto might not be available in all environments if shared
    try {
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return Array.from(array, b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) {
      // Fallback
    }

    return Math.random().toString(36).substring(2) +
      Math.random().toString(36).substring(2) +
      Math.random().toString(36).substring(2);
  }

  /**
   * Get gateway config (for clients)
   */
  getConfig(): Partial<GatewayConfig> {
    return {
      port: this.config.port,
      bind: this.config.bind,
      auth: { mode: this.config.auth.mode },
      limits: this.config.limits,
    };
  }

  /**
   * Get auth token (for clients)
   */
  getAuthToken(): string | undefined {
    return this.config.auth.token;
  }
}

// Export singleton instance
export const gateway = new GatewayServer();
