/**
 * Omniclaw Multi-Agent Router
 * Routes inbound channels/accounts/peers to isolated agents
 */

import {
  AgentConfig,
  AgentSession,
  SessionContext,
  ChannelConfig,
  RoutingDecision,
  AgentEvent,
  AgentEventType,
  SessionMode,
  ActivationMode,
  RoutingRule,
  PeerConfig,
} from './types.ts';

export interface RouterConfig {
  defaultWorkspace: string;
  defaultSessionMode: SessionMode;
  maxSessionsPerAgent: number;
  sessionTimeout: number;
  contextLimit: number;
}

const DEFAULT_CONFIG: RouterConfig = {
  defaultWorkspace: 'default',
  defaultSessionMode: 'main',
  maxSessionsPerAgent: 50,
  sessionTimeout: 30 * 60 * 1000, // 30 minutes
  contextLimit: 100,
};

export class MultiAgentRouter {
  private config: RouterConfig;
  private agents: Map<string, AgentConfig> = new Map();
  private sessions: Map<string, AgentSession> = new Map();
  private channels: Map<string, ChannelConfig> = new Map();
  private peers: Map<string, PeerConfig> = new Map();
  private listeners: Set<(event: AgentEvent) => void> = new Set();

  constructor(config: Partial<RouterConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Register an agent
   */
  registerAgent(config: AgentConfig): void {
    this.agents.set(config.id, config);
    this.emitEvent({
      type: 'agent:created',
      agentId: config.id,
      payload: { config },
      timestamp: Date.now(),
    });
    console.log('[Router] Registered agent:', config.id);
  }

  /**
   * Unregister an agent
   */
  unregisterAgent(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;

    // Close all sessions for this agent
    for (const session of this.sessions.values()) {
      if (session.agentId === agentId) {
        this.closeSession(session.id);
      }
    }

    this.agents.delete(agentId);
    this.emitEvent({
      type: 'agent:deleted',
      agentId,
      payload: {},
      timestamp: Date.now(),
    });
    console.log('[Router] Unregistered agent:', agentId);
  }

  /**
   * Register a channel
   */
  registerChannel(config: ChannelConfig): void {
    this.channels.set(config.id, config);
    console.log('[Router] Registered channel:', config.id, `(${config.type})`);
  }

  /**
   * Register a peer (user)
   */
  registerPeer(config: PeerConfig): void {
    this.peers.set(config.id, config);
    console.log('[Router] Registered peer:', config.id);
  }

  /**
   * Route incoming message to appropriate agent
   */
  async routeMessage(
    channelId: string,
    peerId: string,
    content: string,
    metadata?: any
  ): Promise<RoutingDecision> {
    const channel = this.channels.get(channelId);
    
    if (!channel) {
      throw new Error(`Channel not found: ${channelId}`);
    }

    // Check if peer is allowed
    if (!this.isPeerAllowed(peerId, channel)) {
      throw new Error(`Peer not allowed: ${peerId}`);
    }

    // Find matching routing rule
    const matchedRule = this.findMatchingRule(channel, peerId, content);

    // Determine agent
    let agentId: string;
    if (matchedRule?.action.type === 'route') {
      agentId = matchedRule.action.agentId;
    } else if (matchedRule?.action.type === 'ignore') {
      throw new Error('Message ignored by routing rule');
    } else {
      agentId = channel.routing.defaultAgent;
    }

    // Get or create session
    const session = await this.getOrCreateSession(agentId, channelId, peerId);

    // Add message to session context
    await this.addMessageToContext(session.id, {
      id: this.generateId(),
      role: 'user',
      content,
      timestamp: Date.now(),
      metadata,
    });

    const decision: RoutingDecision = {
      agentId,
      sessionId: session.id,
      reason: matchedRule ? `Matched rule: ${matchedRule.id}` : 'Default routing',
      rulesMatched: matchedRule ? [matchedRule] : [],
      timestamp: Date.now(),
    };

    console.log('[Router] Routed message to agent:', agentId, 'session:', session.id);

    return decision;
  }

  /**
   * Get or create session for agent/channel/peer
   */
  private async getOrCreateSession(
    agentId: string,
    channelId: string,
    peerId: string
  ): Promise<AgentSession> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    // Check for existing session based on mode
    let session: AgentSession | undefined;

    switch (agent.sessionMode) {
      case 'main':
        // Single session for all direct chats
        session = Array.from(this.sessions.values()).find(
          s => s.agentId === agentId && s.mode === 'main'
        );
        break;

      case 'group':
        // Session per group
        const groupId = this.getGroupId(channelId);
        session = Array.from(this.sessions.values()).find(
          s => s.agentId === agentId && s.groupId === groupId
        );
        break;

      case 'channel':
        // Session per channel
        session = Array.from(this.sessions.values()).find(
          s => s.agentId === agentId && s.channelId === channelId
        );
        break;

      case 'peer':
        // Session per peer
        session = Array.from(this.sessions.values()).find(
          s => s.agentId === agentId && s.peerId === peerId
        );
        break;

      case 'workspace':
        // Single session for workspace
        session = Array.from(this.sessions.values()).find(
          s => s.agentId === agentId && s.agentId === agent.workspace
        );
        break;
    }

    if (session) {
      // Update session activity
      session.updatedAt = Date.now();
      session.lastActivity = Date.now();
      return session;
    }

    // Create new session
    session = {
      id: this.generateId(),
      agentId,
      channelId,
      peerId,
      groupId: this.getGroupId(channelId),
      mode: agent.sessionMode,
      status: 'active',
      context: {
        messages: [],
        variables: {},
        metadata: {},
        tokenCount: 0,
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastActivity: Date.now(),
    };

    this.sessions.set(session.id, session);

    this.emitEvent({
      type: 'session:created',
      agentId,
      sessionId: session.id,
      payload: { session },
      timestamp: Date.now(),
    });

    console.log('[Router] Created new session:', session.id);

    return session;
  }

  /**
   * Add message to session context
   */
  private async addMessageToContext(
    sessionId: string,
    message: { id: string; role: string; content: string; timestamp: number; metadata?: any }
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.context.messages.push({
      id: message.id,
      role: message.role as 'user' | 'assistant' | 'system',
      content: message.content,
      timestamp: message.timestamp,
      metadata: message.metadata,
    });

    // Update token count (rough estimate)
    session.context.tokenCount += Math.ceil(message.content.length / 4);

    // Compact if needed
    if (session.context.tokenCount > this.config.contextLimit) {
      await this.compactContext(session);
    }

    session.updatedAt = Date.now();
  }

  /**
   * Compact session context
   */
  private async compactContext(session: AgentSession): Promise<void> {
    console.log('[Router] Compacting context for session:', session.id);

    // Keep only recent messages
    const keepCount = Math.floor(this.config.contextLimit / 2);
    session.context.messages = session.context.messages.slice(-keepCount);
    
    // Recalculate token count
    session.context.tokenCount = session.context.messages.reduce(
      (sum, msg) => sum + Math.ceil(msg.content.length / 4),
      0
    );

    session.context.compactedAt = Date.now();
  }

  /**
   * Close a session
   */
  closeSession(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.status = 'closed';
    session.updatedAt = Date.now();

    this.emitEvent({
      type: 'session:closed',
      agentId: session.agentId,
      sessionId,
      payload: {},
      timestamp: Date.now(),
    });

    console.log('[Router] Closed session:', sessionId);
  }

  /**
   * Get session by ID
   */
  getSession(sessionId: string): AgentSession | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * List sessions for agent
   */
  listSessions(agentId?: string): AgentSession[] {
    let sessions = Array.from(this.sessions.values());
    
    if (agentId) {
      sessions = sessions.filter(s => s.agentId === agentId);
    }

    return sessions;
  }

  /**
   * Get agent by ID
   */
  getAgent(agentId: string): AgentConfig | undefined {
    return this.agents.get(agentId);
  }

  /**
   * List all agents
   */
  listAgents(): AgentConfig[] {
    return Array.from(this.agents.values());
  }

  /**
   * Subscribe to agent events
   */
  onEvent(listener: (event: AgentEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Check if peer is allowed
   */
  private isPeerAllowed(peerId: string, channel: ChannelConfig): boolean {
    const peer = this.peers.get(peerId);

    // Check DM policy
    if (channel.dmPolicy.mode === 'closed') {
      return false;
    }

    // Check if peer is in allow list
    if (channel.allowFrom.includes('*') || channel.allowFrom.includes(peerId)) {
      return true;
    }

    // Check pairing requirement
    if (channel.dmPolicy.mode === 'pairing' && peer?.paired) {
      return true;
    }

    // Check if unknown senders are allowed
    if (channel.dmPolicy.allowUnknown) {
      return true;
    }

    return false;
  }

  /**
   * Find matching routing rule
   */
  private findMatchingRule(
    channel: ChannelConfig,
    peerId: string,
    content: string
  ): RoutingRule | undefined {
    // Sort rules by priority
    const rules = [...channel.routing.rules].sort((a, b) => b.priority - a.priority);

    for (const rule of rules) {
      if (this.matchesRule(rule, peerId, content)) {
        return rule;
      }
    }

    return undefined;
  }

  /**
   * Check if message matches routing rule
   */
  private matchesRule(rule: RoutingRule, peerId: string, content: string): boolean {
    for (const condition of rule.conditions) {
      switch (condition.type) {
        case 'keyword':
          if (!content.toLowerCase().includes(condition.pattern?.toLowerCase() || '')) {
            return false;
          }
          break;

        case 'regex':
          const regex = new RegExp(condition.pattern || '');
          if (!regex.test(content)) {
            return false;
          }
          break;

        case 'sender':
          if (condition.value !== peerId) {
            return false;
          }
          break;

        case 'time':
          const hour = new Date().getHours();
          if (condition.value?.start !== undefined && condition.value?.end !== undefined) {
            if (hour < condition.value.start || hour >= condition.value.end) {
              return false;
            }
          }
          break;
      }
    }

    return true;
  }

  /**
   * Get group ID from channel ID
   */
  private getGroupId(channelId: string): string | undefined {
    // In production, extract group ID from channel metadata
    // For now, return undefined (no grouping)
    return undefined;
  }

  /**
   * Emit event
   */
  private emitEvent(event: AgentEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[Router] Error in event listener:', error);
      }
    }
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return Math.random().toString(36).substring(2, 15) + 
           Math.random().toString(36).substring(2, 15);
  }
}

// Export singleton instance
export const multiAgentRouter = new MultiAgentRouter();
