/**
 * Omniclaw Slack Channel Connector
 * Integrates with Slack API - Socket Mode & Web API
 */

export interface SlackConfig {
  botToken: string;
  appToken: string; // For Socket Mode
  signingSecret?: string;
  enabled: boolean;
  channels: string[]; // Channel IDs to monitor
  dmPolicy: 'open' | 'pairing' | 'closed';
}

export interface SlackMessage {
  type: 'message' | 'app_mention';
  channel: string;
  user: string;
  text: string;
  ts: string;
  thread_ts?: string;
  bot_id?: string;
  team: string;
}

export class SlackConnector {
  private config: SlackConfig;
  private connected: boolean = false;
  private messageHandlers: Set<(message: SlackMessage) => void> = new Set();
  private ws: WebSocket | null = null;
  private botUserId: string | null = null;

  constructor(config: SlackConfig) {
    this.config = config;
  }

  /**
   * Connect to Slack using Socket Mode
   */
  async connect(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('Slack connector is disabled');
    }

    if (!this.config.botToken) {
      throw new Error('Slack bot token is required');
    }

    if (!this.config.appToken) {
      throw new Error('Slack app token (Socket Mode) is required');
    }

    console.log('[Slack] Connecting via Socket Mode...');

    try {
      // Step 1: Get bot user ID
      await this.fetchBotUserId();

      // Step 2: Get Socket Mode URL
      const socketModeUrl = await this.getSocketModeUrl();

      // Step 3: Connect via WebSocket
      await this.connectWebSocket(socketModeUrl);

      this.connected = true;
      console.log('[Slack] Connected successfully');

    } catch (error: any) {
      console.error('[Slack] Connection failed:', error.message);
      throw error;
    }
  }

  /**
   * Get bot user ID from bot token
   */
  private async fetchBotUserId(): Promise<void> {
    const response = await fetch('https://slack.com/api/auth.test', {
      headers: {
        'Authorization': `Bearer ${this.config.botToken}`,
      },
    });

    const result = await response.json();

    if (!result.ok) {
      throw new Error(`Slack auth failed: ${result.error}`);
    }

    this.botUserId = result.user_id;
    console.log('[Slack] Bot user ID:', this.botUserId);
  }

  /**
   * Get Socket Mode connection URL
   */
  private async getSocketModeUrl(): Promise<string> {
    const response = await fetch('https://slack.com/api/apps.connections.open', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.config.appToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    const result = await response.json();

    if (!result.ok) {
      throw new Error(`Failed to get Socket Mode URL: ${result.error}`);
    }

    return result.url;
  }

  /**
   * Connect to Slack via WebSocket
   */
  private async connectWebSocket(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[Slack] WebSocket connected');
        resolve();
      };

      this.ws.onerror = (error) => {
        console.error('[Slack] WebSocket error:', error);
        reject(error);
      };

      this.ws.onclose = () => {
        console.log('[Slack] WebSocket closed, reconnecting...');
        this.connected = false;
        setTimeout(() => this.connect(), 5000);
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleSocketMessage(data);
        } catch (error) {
          console.error('[Slack] Message parse error:', error);
        }
      };
    });
  }

  /**
   * Handle incoming Socket Mode messages
   */
  private handleSocketMessage(data: any): void {
    switch (data.type) {
      case 'hello':
        console.log('[Slack] Session started');
        break;

      case 'events_api':
        this.handleEvent(data.payload);
        break;

      case 'disconnect':
        console.log('[Slack] Disconnect requested, reconnecting...');
        this.connect();
        break;
    }
  }

  /**
   * Handle Slack events
   */
  private handleEvent(event: any): void {
    // Acknowledge receipt
    // (Socket Mode requires ack, but WebSocket handles it automatically)

    if (event.type === 'message' || event.type === 'app_mention') {
      // Skip bot messages
      if (event.bot_id || (event.user === this.botUserId)) {
        return;
      }

      // Check if message is for us
      const isMention = event.text?.includes(`<@${this.botUserId}>`);
      const isDM = event.channel?.startsWith('D');

      if (!isMention && !isDM) {
        if (this.config.dmPolicy !== 'open') {
          return;
        }
      }

      const slackMsg: SlackMessage = {
        type: event.type,
        channel: event.channel,
        user: event.user,
        text: event.text,
        ts: event.ts,
        thread_ts: event.thread_ts,
        team: event.team,
      };

      this.handleMessage(slackMsg);
    }
  }

  /**
   * Disconnect from Slack
   */
  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    console.log('[Slack] Disconnected');
  }

  /**
   * Send a message to Slack
   */
  async sendMessage(channel: string, text: string, threadTs?: string): Promise<boolean> {
    if (!this.connected) {
      console.error('[Slack] Not connected');
      return false;
    }

    try {
      const response = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.config.botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          channel,
          text,
          thread_ts: threadTs,
        }),
      });

      const result = await response.json();

      if (!result.ok) {
        throw new Error(`Slack send failed: ${result.error}`);
      }

      console.log(`[Slack] Message sent to ${channel}`);
      return true;

    } catch (error: any) {
      console.error('[Slack] Send failed:', error.message);
      return false;
    }
  }

  /**
   * Subscribe to incoming messages
   */
  onMessage(handler: (message: SlackMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: SlackMessage): void {
    for (const handler of this.messageHandlers) {
      try {
        handler(message);
      } catch (error) {
        console.error('[Slack] Handler error:', error);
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
  getConfig(): SlackConfig {
    return { ...this.config };
  }

  /**
   * Update config
   */
  updateConfig(updates: Partial<SlackConfig>): void {
    Object.assign(this.config, updates);
  }

  /**
   * Get bot user ID
   */
  getBotUserId(): string | null {
    return this.botUserId;
  }
}

/**
 * Create Slack connector instance
 */
export function createSlackConnector(config: SlackConfig): SlackConnector {
  return new SlackConnector(config);
}
