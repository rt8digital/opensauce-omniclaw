/**
 * Omniclaw Discord Channel Connector
 * Integrates with Discord API - Gateway WebSocket & REST
 */

export interface DiscordConfig {
  botToken: string;
  clientId: string;
  enabled: boolean;
  guilds: string[]; // Guild IDs to monitor
  channels: string[]; // Channel IDs to monitor
  dmPolicy: 'open' | 'pairing' | 'closed';
  intents: string[];
}

export interface DiscordMessage {
  id: string;
  channel_id: string;
  guild_id?: string;
  author: {
    id: string;
    username: string;
    discriminator: string;
    bot?: boolean;
  };
  content: string;
  timestamp: string;
  edited_timestamp?: string;
  mentions: Array<{ id: string; username: string }>;
  attachments: Array<{
    id: string;
    filename: string;
    url: string;
    content_type?: string;
    size?: number;
  }>;
  embeds: any[];
}

export class DiscordConnector {
  private config: DiscordConfig;
  private connected: boolean = false;
  private messageHandlers: Set<(message: DiscordMessage) => void> = new Set();
  private ws: WebSocket | null = null;
  private heartbeatInterval: number = 45000;
  private lastSequenceNumber: number | null = null;
  private sessionId: string | null = null;

  constructor(config: DiscordConfig) {
    this.config = config;
  }

  /**
   * Connect to Discord Gateway
   */
  async connect(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('Discord connector is disabled');
    }

    if (!this.config.botToken) {
      throw new Error('Discord bot token is required');
    }

    console.log('[Discord] Connecting to Gateway...');

    try {
      // Get Gateway URL
      const gatewayUrl = await this.getGatewayUrl();
      
      // Connect to Gateway
      await this.connectGateway(gatewayUrl);

      this.connected = true;
      console.log('[Discord] Connected successfully');

    } catch (error: any) {
      console.error('[Discord] Connection failed:', error.message);
      throw error;
    }
  }

  /**
   * Get Gateway URL from Discord API
   */
  private async getGatewayUrl(): Promise<string> {
    const response = await fetch('https://discord.com/api/v10/gateway/bot', {
      headers: {
        'Authorization': `Bot ${this.config.botToken}`,
      },
    });

    const result = await response.json();
    
    if (!response.ok) {
      throw new Error(`Failed to get Gateway URL: ${result.message}`);
    }

    return `${result.url}?v=10&encoding=json`;
  }

  /**
   * Connect to Discord Gateway WebSocket
   */
  private async connectGateway(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[Discord] Gateway WebSocket connected');
        // Send Identify payload
        this.identify();
      };

      this.ws.onerror = (error) => {
        console.error('[Discord] Gateway error:', error);
        reject(error);
      };

      this.ws.onclose = (event) => {
        console.log('[Discord] Gateway closed, code:', event.code);
        this.connected = false;
        // Reconnect on normal closure
        if (event.code === 1000 || event.code === 1001) {
          setTimeout(() => this.connect(), 5000);
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleGatewayMessage(data, resolve);
        } catch (error) {
          console.error('[Discord] Message parse error:', error);
        }
      };
    });
  }

  /**
   * Handle Gateway messages
   */
  private handleGatewayMessage(data: any, resolve?: any): void {
    switch (data.op) {
      case 0: // Dispatch
        this.handleDispatch(data.t, data.d);
        this.lastSequenceNumber = data.s;
        break;

      case 1: // Heartbeat
        this.heartbeat();
        break;

      case 7: // Reconnect
        console.log('[Discord] Reconnect requested');
        this.connect();
        break;

      case 9: // Invalid Session
        console.log('[Discord] Invalid session, re-identifying');
        setTimeout(() => this.identify(), 5000);
        break;

      case 10: // Hello
        this.heartbeatInterval = data.d.heartbeat_interval;
        this.startHeartbeat();
        if (resolve) resolve();
        break;
    }
  }

  /**
   * Handle Dispatch events
   */
  private handleDispatch(type: string, data: any): void {
    switch (type) {
      case 'READY':
        this.sessionId = data.session_id;
        console.log('[Discord] Ready as', data.user.username);
        break;

      case 'MESSAGE_CREATE':
        this.handleMessageCreate(data);
        break;
    }
  }

  /**
   * Handle incoming message
   */
  private handleMessageCreate(data: DiscordMessage): void {
    // Skip bot messages
    if (data.author.bot) {
      return;
    }

    // Check if message is for us
    const isMention = data.mentions?.some(m => m.id === this.config.clientId);
    const isDM = !data.guild_id;

    if (!isMention && !isDM) {
      if (this.config.dmPolicy !== 'open') {
        return;
      }
    }

    this.handleMessage(data);
  }

  /**
   * Send Identify payload
   */
  private identify(): void {
    const payload = {
      op: 2, // Identify
      d: {
        token: this.config.botToken,
        intents: this.calculateIntents(),
        properties: {
          os: 'windows',
          browser: 'Omniclaw',
          device: 'Omniclaw',
        },
      },
    };

    this.ws?.send(JSON.stringify(payload));
  }

  /**
   * Calculate intents bitmask
   */
  private calculateIntents(): number {
    let intents = 0;
    const intentFlags: Record<string, number> = {
      GUILDS: 1 << 0,
      GUILD_MESSAGES: 1 << 9,
      DIRECT_MESSAGES: 1 << 12,
      MESSAGE_CONTENT: 1 << 15,
    };

    // Default intents
    intents |= intentFlags.GUILDS;
    intents |= intentFlags.GUILD_MESSAGES;
    intents |= intentFlags.DIRECT_MESSAGES;
    intents |= intentFlags.MESSAGE_CONTENT;

    return intents;
  }

  /**
   * Send heartbeat
   */
  private heartbeat(): void {
    this.ws?.send(JSON.stringify({
      op: 1, // Heartbeat
      d: this.lastSequenceNumber,
    }));
  }

  /**
   * Start heartbeat interval
   */
  private startHeartbeat(): void {
    setInterval(() => {
      if (this.connected) {
        this.heartbeat();
      }
    }, this.heartbeatInterval);
  }

  /**
   * Disconnect from Discord
   */
  async disconnect(): Promise<void> {
    if (this.ws) {
      // Send close frame
      this.ws.close(1000, 'User disconnect');
      this.ws = null;
    }
    this.connected = false;
    console.log('[Discord] Disconnected');
  }

  /**
   * Send a message to Discord
   */
  async sendMessage(channelId: string, content: string, embeds?: any[]): Promise<boolean> {
    if (!this.connected) {
      console.error('[Discord] Not connected');
      return false;
    }

    try {
      const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bot ${this.config.botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content,
          embeds: embeds || [],
        }),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(`Discord send failed: ${result.message}`);
      }

      console.log(`[Discord] Message sent to ${channelId}`);
      return true;

    } catch (error: any) {
      console.error('[Discord] Send failed:', error.message);
      return false;
    }
  }

  /**
   * Subscribe to incoming messages
   */
  onMessage(handler: (message: DiscordMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: DiscordMessage): void {
    for (const handler of this.messageHandlers) {
      try {
        handler(message);
      } catch (error) {
        console.error('[Discord] Handler error:', error);
      }
    }
  }

  /**
   * Get connection status
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Get config
   */
  getConfig(): DiscordConfig {
    return { ...this.config };
  }

  /**
   * Update config
   */
  updateConfig(updates: Partial<DiscordConfig>): void {
    Object.assign(this.config, updates);
  }
}

/**
 * Create Discord connector instance
 */
export function createDiscordConnector(config: DiscordConfig): DiscordConnector {
  return new DiscordConnector(config);
}
