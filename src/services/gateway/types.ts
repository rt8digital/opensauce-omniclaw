/**
 * Omniclaw Gateway WebSocket Protocol Types
 */

export interface GatewayMessage {
  id: string;
  type: GatewayMessageType;
  payload: any;
  timestamp: number;
}

export type GatewayMessageType =
  // Session management
  | 'session:create'
  | 'session:update'
  | 'session:delete'
  | 'session:list'
  | 'session:get'
  
  // Agent communication
  | 'agent:send'
  | 'agent:response'
  | 'agent:stream'
  | 'agent:cancel'
  
  // Tool execution
  | 'tool:execute'
  | 'tool:result'
  | 'tool:error'
  
  // Presence
  | 'presence:subscribe'
  | 'presence:update'
  | 'presence:list'
  
  // Config
  | 'config:get'
  | 'config:set'
  | 'config:watch'
  | 'config:changed'
  
  // Events
  | 'event:subscribe'
  | 'event:publish'
  | 'event:received'
  
  // Canvas
  | 'canvas:push'
  | 'canvas:reset'
  | 'canvas:eval'
  | 'canvas:snapshot'
  | 'canvas:update'
  
  // Cron
  | 'cron:schedule'
  | 'cron:unschedule'
  | 'cron:list'
  | 'cron:trigger'
  
  // Webhooks
  | 'webhook:register'
  | 'webhook:unregister'
  | 'webhook:list'
  | 'webhook:trigger'
  
  // Skills
  | 'skill:list'
  | 'skill:load'
  | 'skill:unload'
  | 'skill:reload'
  | 'skill:execute'
  
  // System
  | 'ping'
  | 'pong'
  | 'error'
  | 'auth:challenge'
  | 'auth:response';

export interface SessionConfig {
  id: string;
  name?: string;
  model?: string;
  thinkingLevel?: 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  verboseLevel?: boolean;
  sandbox?: boolean;
  tools?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PresenceUpdate {
  sessionId: string;
  status: 'active' | 'idle' | 'busy' | 'offline';
  lastSeen: number;
  metadata?: Record<string, any>;
}

export interface ToolExecutionRequest {
  toolName: string;
  args: any;
  sessionId?: string;
  timeout?: number;
}

export interface ToolExecutionResult {
  success: boolean;
  result: any;
  error?: string;
  executionTime?: number;
}

export interface CanvasContent {
  type: 'dashboard' | 'table' | 'chart' | 'form' | 'diff' | 'custom';
  title?: string;
  components: CanvasComponent[];
  metadata?: Record<string, any>;
}

export interface CanvasComponent {
  type: string;
  props: Record<string, any>;
  children?: CanvasComponent[];
}

export interface CronJob {
  id: string;
  schedule: string; // Cron expression
  action: string;
  payload: any;
  enabled: boolean;
  lastRun?: number;
  nextRun?: number;
}

export interface WebhookConfig {
  id: string;
  url: string;
  events: string[];
  secret?: string;
  enabled: boolean;
}

export interface GatewayConfig {
  port: number;
  bind: 'localhost' | 'lan' | 'public';
  auth: {
    mode: 'none' | 'token' | 'certificate';
    token?: string;
  };
  ssl?: {
    cert: string;
    key: string;
  };
  cors: {
    allowedOrigins: string[];
  };
  limits: {
    maxConnections: number;
    maxMessageSize: number;
    rateLimitPerSecond: number;
  };
}

export interface GatewayEvent {
  type: string;
  payload: any;
  timestamp: number;
  source?: string;
}

export interface AuthChallenge {
  challenge: string;
  timestamp: number;
}

export interface AuthResponse {
  challenge: string;
  signature: string;
  publicKey?: string;
}

// WebSocket client types
export interface GatewayClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  send<T = any>(type: GatewayMessageType, payload: any): Promise<T>;
  subscribe(eventType: string, handler: (payload: any) => void): () => void;
  isAuthenticated(): boolean;
}

export interface GatewayClientConfig {
  url: string;
  token?: string;
  reconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectInterval?: number;
}
