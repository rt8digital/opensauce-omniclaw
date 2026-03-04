/**
 * Omniclaw Telegram Channel Connector
 * Integrates with Telegram Bot API
 */

export interface TelegramConfig {
  botToken: string;
  enabled: boolean;
  dmPolicy: 'open' | 'pairing' | 'closed';
  allowedUserIds?: string[]; // Telegram user IDs
  allowedGroupIds?: string[]; // Chat IDs
  webhookUrl?: string; // For webhook mode
  useWebhook: boolean;
  pollingInterval?: number; // For polling mode (ms)
}

export interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    is_bot: boolean;
    first_name: string;
    last_name?: string;
    username?: string;
    language_code?: string;
  };
  chat: {
    id: number;
    type: 'private' | 'group' | 'supergroup' | 'channel';
    first_name?: string;
    username?: string;
    title?: string;
  };
  date: number;
  text?: string;
  caption?: string;
  entities?: Array<{
    type: string;
    offset: number;
    length: number;
    url?: string;
    user?: any;
  }>;
  photo?: Array<{
    file_id: string;
    file_unique_id: string;
    file_size?: number;
    width: number;
    height: number;
  }>;
  document?: {
    file_id: string;
    file_name: string;
    mime_type?: string;
    file_size?: number;
  };
  reply_to_message?: TelegramMessage;
}

export class TelegramConnector {
  private config: TelegramConfig;
  private connected: boolean = false;
  private messageHandlers: Set<(message: TelegramMessage) => void> = new Set();
  private pollingTimer: NodeJS.Timeout | null = null;
  private lastUpdateId: number = 0;

  constructor(config: TelegramConfig) {
    this.config = config;
  }

  /**
   * Connect to Telegram
   */
  async connect(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('Telegram connector is disabled');
    }

    if (!this.config.botToken) {
      throw new Error('Telegram bot token is required');
    }

    console.log('[Telegram] Connecting...');

    // Verify bot token
    const verified = await this.verifyBot();
    if (!verified) {
      throw new Error('Invalid Telegram bot token');
    }

    // Set webhook or start polling
    if (this.config.useWebhook) {
      await this.setupWebhook();
    } else {
      await this.startPolling();
    }

    this.connected = true;
    console.log('[Telegram] Connected successfully');
  }

  /**
   * Disconnect from Telegram
   */
  async disconnect(): Promise<void> {
    this.connected = false;

    // Stop polling
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }

    // Delete webhook if set
    if (this.config.useWebhook) {
      await this.deleteWebhook();
    }

    console.log('[Telegram] Disconnected');
  }

  /**
   * Send a message
   */
  async sendMessage(chatId: string | number, text: string, options?: {
    replyToMessageId?: number;
    parseMode?: 'Markdown' | 'HTML';
    disablePreview?: boolean;
  }): Promise<boolean> {
    if (!this.connected) {
      console.error('[Telegram] Not connected');
      return false;
    }

    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/sendMessage`;
      
      const body: any = {
        chat_id: chatId,
        text,
      };

      if (options?.replyToMessageId) {
        body.reply_to_message_id = options.replyToMessageId;
      }

      if (options?.parseMode) {
        body.parse_mode = options.parseMode;
      }

      if (options?.disablePreview) {
        body.disable_web_page_preview = true;
      }

      console.log(`[Telegram] Sending to ${chatId}: ${text.slice(0, 50)}...`);

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const result = await response.json();
      return result.ok;
    } catch (error: any) {
      console.error('[Telegram] Send failed:', error.message);
      return false;
    }
  }

  /**
   * Send photo
   */
  async sendPhoto(chatId: string | number, photo: string, caption?: string): Promise<boolean> {
    if (!this.connected) return false;

    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/sendPhoto`;
      
      const formData = new FormData();
      formData.append('chat_id', String(chatId));
      
      // Handle both URL and file path
      if (photo.startsWith('http')) {
        formData.append('photo', photo);
      } else {
        // In production, read file and append
        console.warn('[Telegram] File photos require server-side implementation');
      }
      
      if (caption) {
        formData.append('caption', caption);
      }

      const response = await fetch(url, {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();
      return result.ok;
    } catch (error: any) {
      console.error('[Telegram] Photo send failed:', error.message);
      return false;
    }
  }

  /**
   * Send document
   */
  async sendDocument(chatId: string | number, document: string, caption?: string): Promise<boolean> {
    if (!this.connected) return false;

    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/sendDocument`;
      
      const formData = new FormData();
      formData.append('chat_id', String(chatId));
      formData.append('document', document);
      
      if (caption) {
        formData.append('caption', caption);
      }

      const response = await fetch(url, {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();
      return result.ok;
    } catch (error: any) {
      console.error('[Telegram] Document send failed:', error.message);
      return false;
    }
  }

  /**
   * Reply to a message
   */
  async replyTo(
    message: TelegramMessage,
    text: string,
    parseMode?: 'Markdown' | 'HTML'
  ): Promise<boolean> {
    return this.sendMessage(
      message.chat.id,
      text,
      {
        replyToMessageId: message.message_id,
        parseMode,
      }
    );
  }

  /**
   * Subscribe to incoming messages
   */
  onMessage(handler: (message: TelegramMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Verify bot token
   */
  private async verifyBot(): Promise<boolean> {
    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/getMe`;
      const response = await fetch(url);
      const result = await response.json();
      
      if (result.ok) {
        console.log('[Telegram] Bot verified:', result.result.username);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('[Telegram] Bot verification failed:', error);
      return false;
    }
  }

  /**
   * Setup webhook
   */
  private async setupWebhook(): Promise<void> {
    if (!this.config.webhookUrl) {
      throw new Error('Webhook URL required for webhook mode');
    }

    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/setWebhook`;
      
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: this.config.webhookUrl,
          allowed_updates: ['message', 'callback_query'],
        }),
      });

      const result = await response.json();
      
      if (!result.ok) {
        throw new Error('Failed to set webhook');
      }

      console.log('[Telegram] Webhook set to:', this.config.webhookUrl);
    } catch (error: any) {
      console.error('[Telegram] Webhook setup failed:', error.message);
      throw error;
    }
  }

  /**
   * Delete webhook
   */
  private async deleteWebhook(): Promise<void> {
    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/deleteWebhook`;
      await fetch(url);
      console.log('[Telegram] Webhook deleted');
    } catch (error: any) {
      console.error('[Telegram] Webhook deletion failed:', error.message);
    }
  }

  /**
   * Start polling for messages
   */
  private async startPolling(): Promise<void> {
    const interval = this.config.pollingInterval || 1000;

    console.log(`[Telegram] Starting polling every ${interval}ms`);

    // Get updates immediately
    await this.getUpdates();

    // Then poll at interval
    this.pollingTimer = setInterval(() => {
      this.getUpdates();
    }, interval);
  }

  /**
   * Get updates from Telegram
   */
  private async getUpdates(): Promise<void> {
    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/getUpdates`;
      const params = new URLSearchParams({
        offset: String(this.lastUpdateId + 1),
        timeout: '30',
      });

      const response = await fetch(`${url}?${params}`);
      const result = await response.json();

      if (result.ok && result.result) {
        for (const update of result.result) {
          this.lastUpdateId = update.update_id;

          if (update.message) {
            this.handleMessage(update.message);
          } else if (update.edited_message) {
            this.handleMessage(update.edited_message);
          } else if (update.callback_query) {
            // Handle callback queries (inline buttons)
            console.log('[Telegram] Callback query:', update.callback_query);
          }
        }
      }
    } catch (error: any) {
      console.error('[Telegram] Get updates failed:', error.message);
    }
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: TelegramMessage): void {
    // Filter out bot messages
    if (message.from?.is_bot) {
      return;
    }

    // Check DM policy
    if (message.chat.type === 'private') {
      if (this.config.dmPolicy === 'closed') {
        return;
      }

      if (this.config.dmPolicy === 'pairing') {
        // Check if user is allowed
        if (this.config.allowedUserIds && 
            !this.config.allowedUserIds.includes(String(message.from!.id))) {
          return;
        }
      }
    }

    // For groups, check if bot is mentioned
    if (message.chat.type !== 'private') {
      const isMention = message.entities?.some(e => e.type === 'mention' && e.user?.is_bot);
      const isReply = message.reply_to_message?.from?.is_bot;
      
      if (!isMention && !isReply && this.config.dmPolicy === 'pairing') {
        return;
      }
    }

    // Notify handlers
    for (const handler of this.messageHandlers) {
      try {
        handler(message);
      } catch (error) {
        console.error('[Telegram] Handler error:', error);
      }
    }
  }

  /**
   * Handle webhook POST
   */
  handleWebhook(update: any): void {
    if (update.message) {
      this.handleMessage(update.message);
    } else if (update.edited_message) {
      this.handleMessage(update.edited_message);
    }
  }

  /**
   * Get chat info
   */
  async getChat(chatId: string | number): Promise<any> {
    try {
      const url = `https://api.telegram.org/bot${this.config.botToken}/getChat`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId }),
      });

      const result = await response.json();
      return result.ok ? result.result : null;
    } catch (error) {
      console.error('[Telegram] Get chat failed:', error);
      return null;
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
  getConfig(): TelegramConfig {
    return { ...this.config };
  }

  /**
   * Update config
   */
  updateConfig(updates: Partial<TelegramConfig>): void {
    Object.assign(this.config, updates);
  }
}

/**
 * Create Telegram connector instance
 */
export function createTelegramConnector(config: TelegramConfig): TelegramConnector {
  return new TelegramConnector(config);
}
