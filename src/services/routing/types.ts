/**
 * Omniclaw Multi-Agent Routing Types
 */

export interface AgentConfig {
  id: string;
  name: string;
  model: string;
  provider: string;
  workspace: string;
  sessionMode: SessionMode;
  activationMode: ActivationMode;
  tools: string[];
  skills: string[];
  constraints: AgentConstraints;
  createdAt: number;
  updatedAt: number;
}

export type SessionMode = 
  | 'main'           // Direct chats
  | 'group'          // Group isolation
  | 'channel'        // Per-channel sessions
  | 'peer'          // Per-peer sessions
  | 'workspace';     // Workspace-wide session

export type ActivationMode = 
  | 'mention'        // Only respond when mentioned
  | 'always'         // Always respond
  | 'never';         // Never respond (passive)

export interface AgentConstraints {
  sandbox: boolean;
  requirePermission: boolean;
  maxTokensPerRequest: number;
  allowedDomains: string[];
  toolDenylist: string[];
  toolAllowlist: string[];
}

export interface AgentSession {
  id: string;
  agentId: string;
  channelId: string;
  peerId?: string;
  groupId?: string;
  mode: SessionMode;
  status: SessionStatus;
  context: SessionContext;
  createdAt: number;
  updatedAt: number;
  lastActivity: number;
}

export type SessionStatus = 
  | 'active'
  | 'idle'
  | 'processing'
  | 'paused'
  | 'closed';

export interface SessionContext {
  messages: AgentMessage[];
  variables: Record<string, any>;
  metadata: Record<string, any>;
  tokenCount: number;
  compactedAt?: number;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  attachments?: any[];
  metadata?: Record<string, any>;
}

export interface ChannelConfig {
  id: string;
  type: ChannelType;
  name: string;
  enabled: boolean;
  config: Record<string, any>;
  routing: ChannelRouting;
  dmPolicy: DMPolicy;
  allowFrom: string[];
  groupConfig: GroupConfig;
}

export type ChannelType = 
  | 'slack'
  | 'discord'
  | 'telegram'
  | 'whatsapp'
  | 'email'
  | 'sms'
  | 'webchat'
  | 'matrix'
  | 'teams';

export interface ChannelRouting {
  defaultAgent: string;
  rules: RoutingRule[];
}

export interface RoutingRule {
  id: string;
  priority: number;
  conditions: RoutingCondition[];
  action: RoutingAction;
}

export interface RoutingCondition {
  type: 'keyword' | 'regex' | 'sender' | 'time' | 'channel';
  pattern?: string;
  value?: any;
}

export type RoutingAction = 
  | { type: 'route'; agentId: string }
  | { type: 'ignore' }
  | { type: 'escalate'; agentId: string }
  | { type: 'tag'; tags: string[] };

export interface DMPolicy {
  mode: 'open' | 'pairing' | 'closed';
  allowUnknown: boolean;
  requireApproval: boolean;
}

export interface GroupConfig {
  mentionGating: boolean;
  replyTags: boolean;
  perChannelChunking: boolean;
  activationMode: ActivationMode;
}

export interface PeerConfig {
  id: string;
  channelId: string;
  externalId: string;
  name: string;
  paired: boolean;
  pairedAt?: number;
  allowList: string[];
  metadata: Record<string, any>;
}

export interface AgentState {
  id: string;
  status: 'idle' | 'processing' | 'error';
  currentTask?: string;
  sessions: string[];
  lastActivity: number;
  metrics: AgentMetrics;
}

export interface AgentMetrics {
  totalRequests: number;
  totalTokens: number;
  avgResponseTime: number;
  errorRate: number;
  sessionsActive: number;
}

export interface RoutingDecision {
  agentId: string;
  sessionId: string;
  reason: string;
  rulesMatched: RoutingRule[];
  timestamp: number;
}

export interface AgentEvent {
  type: AgentEventType;
  agentId: string;
  sessionId?: string;
  payload: any;
  timestamp: number;
}

export type AgentEventType =
  | 'agent:created'
  | 'agent:updated'
  | 'agent:deleted'
  | 'session:created'
  | 'session:updated'
  | 'session:closed'
  | 'message:received'
  | 'message:sent'
  | 'tool:executed'
  | 'error:occurred';
