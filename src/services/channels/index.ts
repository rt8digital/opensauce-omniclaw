/**
 * Omniclaw Channels
 * Messaging platform connectors
 */

export * from './slack.ts';
export * from './discord.ts';
export * from './email.ts';
export * from './whatsapp.ts';
export * from './telegram.ts';

/**
 * Channel manager for handling multiple connectors
 */
import { SlackConnector, SlackConfig, createSlackConnector } from './slack.ts';
import { DiscordConnector, DiscordConfig, createDiscordConnector } from './discord.ts';
import { EmailConnector, EmailConfig, createEmailConnector } from './email.ts';
import { WhatsAppConnector, WhatsAppConfig, createWhatsAppConnector } from './whatsapp.ts';
import { TelegramConnector, TelegramConfig, createTelegramConnector } from './telegram.ts';

export interface ChannelManagerConfig {
  slack?: SlackConfig;
  discord?: DiscordConfig;
  email?: EmailConfig;
  whatsapp?: WhatsAppConfig;
  telegram?: TelegramConfig;
}

export class ChannelManager {
  private connectors: Map<string, SlackConnector | DiscordConnector | EmailConnector | WhatsAppConnector | TelegramConnector> = new Map();
  private messageHandlers: Set<(channel: string, message: any) => void> = new Set();

  constructor(config: ChannelManagerConfig = {}) {
    if (config.slack?.enabled) {
      const connector = createSlackConnector(config.slack);
      this.connectors.set('slack', connector);
    }
    if (config.discord?.enabled) {
      const connector = createDiscordConnector(config.discord);
      this.connectors.set('discord', connector);
    }
    if (config.email?.enabled) {
      const connector = createEmailConnector(config.email);
      this.connectors.set('email', connector);
    }
    if (config.whatsapp?.enabled) {
      const connector = createWhatsAppConnector(config.whatsapp);
      this.connectors.set('whatsapp', connector);
    }
    if (config.telegram?.enabled) {
      const connector = createTelegramConnector(config.telegram);
      this.connectors.set('telegram', connector);
    }
  }

  /**
   * Connect all registered connectors
   */
  async connectAll(): Promise<void> {
    for (const [name, connector] of this.connectors) {
      try {
        await connector.connect();
        console.log(`[ChannelManager] Connected: ${name}`);

        // Subscribe to messages
        connector.onMessage((message) => {
          this.handleMessage(name, message);
        });
      } catch (error: any) {
        console.error(`[ChannelManager] Failed to connect ${name}:`, error.message);
      }
    }
  }

  /**
   * Disconnect all connectors
   */
  async disconnectAll(): Promise<void> {
    for (const [name, connector] of this.connectors) {
      try {
        await connector.disconnect();
        console.log(`[ChannelManager] Disconnected: ${name}`);
      } catch (error: any) {
        console.error(`[ChannelManager] Failed to disconnect ${name}:`, error.message);
      }
    }
  }

  /**
   * Send message via channel
   */
  async sendMessage(
    channel: string,
    targetId: string,
    content: string,
    options?: any
  ): Promise<boolean> {
    const connector = this.connectors.get(channel);
    if (!connector) {
      console.error(`[ChannelManager] Connector not found: ${channel}`);
      return false;
    }

    if (channel === 'slack') {
      return (connector as SlackConnector).sendMessage(targetId, content, options?.threadTs);
    } else if (channel === 'discord') {
      return (connector as DiscordConnector).sendMessage(targetId, content, options?.embeds);
    } else if (channel === 'email') {
      return (connector as EmailConnector).sendMessage([targetId], options?.subject || 'No subject', content);
    } else if (channel === 'whatsapp') {
      return (connector as WhatsAppConnector).sendMessage(targetId, content);
    } else if (channel === 'telegram') {
      return (connector as TelegramConnector).sendMessage(targetId, content);
    }

    return false;
  }

  /**
   * Subscribe to messages from all channels
   */
  onMessage(handler: (channel: string, message: any) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Handle incoming message
   */
  private handleMessage(channel: string, message: any): void {
    for (const handler of this.messageHandlers) {
      try {
        handler(channel, message);
      } catch (error) {
        console.error(`[ChannelManager] Handler error for ${channel}:`, error);
      }
    }
  }

  /**
   * Get connector by name
   */
  getConnector(name: string): SlackConnector | DiscordConnector | EmailConnector | WhatsAppConnector | TelegramConnector | undefined {
    return this.connectors.get(name);
  }

  /**
   * List connected channels
   */
  listChannels(): string[] {
    return Array.from(this.connectors.keys());
  }

  /**
   * Get connection status
   */
  getStatus(): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    for (const [name, connector] of this.connectors) {
      status[name] = connector.isConnected();
    }
    return status;
  }
}

/**
 * Create channel manager instance
 */
export function createChannelManager(config: ChannelManagerConfig): ChannelManager {
  return new ChannelManager(config);
}
