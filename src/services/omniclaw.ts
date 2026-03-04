/**
 * Omniclaw Service Wrapper
 * Integrates Gateway, Skills, Channels, and other services
 */

import { createGatewayClient, type GatewayClient } from './gateway/index.ts';
import { skillRegistry, type LoadedSkill } from './skills/index.ts';
import { createChannelManager, type ChannelManager, type ChannelManagerConfig } from './channels/index.ts';
import { securityManager, type SecurityConfig } from './security/manager.ts';
import { browserController } from './browser/controller.ts';
import { createCanvasHost, type CanvasHost } from './canvas/host.ts';

export interface OmniclawConfig {
  gatewayUrl?: string;
  gatewayToken?: string;
  channels?: ChannelManagerConfig;
  security?: Partial<SecurityConfig>;
  autoConnect: boolean;
}

export interface OmniclawStatus {
  gateway: boolean;
  skills: boolean;
  channels: Record<string, boolean>;
  security: boolean;
}

export interface ChannelMessage {
  channel: string;
  channelId: string;
  peerId: string;
  content: string;
  attachment?: {
    filePath: string;
    filename?: string;
    caption?: string;
    mimetype?: string;
  };
  timestamp: number;
  rawMessage?: any;
}

export class OmniclawService {
  private config: OmniclawConfig;
  private gatewayClient: GatewayClient | null = null;
  private channelManager: ChannelManager | null = null;
  private canvasHost: CanvasHost | null = null;
  private connected: boolean = false;
  private status: OmniclawStatus = {
    gateway: false,
    skills: false,
    channels: {},
    security: false,
  };
  private messageHandlers: Set<(message: ChannelMessage) => void> = new Set();

  constructor(config: OmniclawConfig = { autoConnect: true }) {
    this.config = config;

    if (config.autoConnect) {
      this.initialize();
    }
  }

  /**
   * Initialize all services
   */
  async initialize(): Promise<void> {
    console.log('[Omniclaw] Initializing services...');

    try {
      // Initialize Gateway client
      await this.connectGateway();

      // Initialize skills
      await this.initializeSkills();

      // Initialize channels
      await this.initializeChannels();

      // Initialize security
      this.initializeSecurity();

      this.connected = true;
      console.log('[Omniclaw] All services initialized');
    } catch (error) {
      console.error('[Omniclaw] Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Connect to Gateway
   */
  private async connectGateway(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Try to get Gateway info from Electron API if available
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        const electronAPI = (window as any).electronAPI;

        electronAPI.gatewayGetInfo().then(async (info: any) => {
          this.gatewayClient = createGatewayClient({
            url: info.url,
            token: info.token,
            reconnect: true,
          });

          try {
            await this.gatewayClient.connect();
            this.status.gateway = true;
            console.log('[Omniclaw] Gateway connected');
          } catch (err) {
            console.warn('[Omniclaw] Gateway connection failed (Main Process):', err);
            // We don't resolve/reject yet, let the fallback handle if needed or just proceed
          }
          resolve(); // Resolve anyway to allow init to continue
        }).catch(async () => {
          // Electron API not available, use default
          this.gatewayClient = createGatewayClient({
            url: this.config.gatewayUrl || 'ws://localhost:18789',
            token: this.config.gatewayToken,
            reconnect: true,
          });

          try {
            await this.gatewayClient.connect();
            this.status.gateway = true;
          } catch (err) {
            console.warn('[Omniclaw] Gateway connection failed (Browser Fallback):', err);
          }
          resolve();
        });
      } else {
        // Browser environment
        this.gatewayClient = createGatewayClient({
          url: this.config.gatewayUrl || 'ws://localhost:18789',
          token: this.config.gatewayToken,
          reconnect: true,
        });

        this.gatewayClient.connect()
          .then(() => {
            this.status.gateway = true;
            resolve();
          })
          .catch(reject);
      }
    });
  }

  /**
   * Initialize skills registry
   */
  private async initializeSkills(): Promise<void> {
    try {
      await skillRegistry.initialize();
      this.status.skills = true;
      console.log(`[Omniclaw] Skills initialized: ${skillRegistry.listSkills().length} skills loaded`);
    } catch (error) {
      console.error('[Omniclaw] Skills initialization failed:', error);
      throw error;
    }
  }

  /**
   * Initialize channel connectors
   */
  private async initializeChannels(): Promise<void> {
    if (!this.config.channels) {
      console.log('[Omniclaw] No channels configured');
      return;
    }

    try {
      this.channelManager = createChannelManager(this.config.channels);
      await this.channelManager.connectAll();

      const status = this.channelManager.getStatus();
      this.status.channels = status;
      console.log('[Omniclaw] Channels connected:', status);

      // Subscribe to channel messages
      this.channelManager.onMessage(async (channel, message) => {
        await this.handleChannelMessage(channel, message);
      });
    } catch (error) {
      console.error('[Omniclaw] Channels initialization failed:', error);
    }
  }

  /**
   * Initialize security
   */
  private initializeSecurity(): void {
    if (this.config.security) {
      securityManager.updateConfig(this.config.security);
    }
    this.status.security = true;
    console.log('[Omniclaw] Security initialized');
  }

  /**
   * Handle incoming message from channel
   */
  private async handleChannelMessage(channel: string, message: any): Promise<void> {
    console.log(`[Omniclaw] Message from ${channel}:`, message);

    let channelId = `${channel}-${message.channel || message.channel_id || message.groupId || 'dm'}`;
    let peerId = message.user || message.author?.id || message.from;
    let content = message.text || message.content;

    // Handle attachments (media files from WhatsApp, etc.)
    let attachment = undefined;
    if (message.hasMedia && message.mediaPath) {
      attachment = {
        filePath: message.mediaPath,
        filename: message.filename || `attachment_${Date.now()}`,
        caption: message.text,
        mimetype: this.getMimeTypeFromType(message.mediaType),
      };
    }

    // Create message object
    const channelMessage: ChannelMessage = {
      channel,
      channelId,
      peerId,
      content,
      attachment,
      timestamp: Date.now(),
      rawMessage: message,
    };

    // Broadcast to all registered handlers (e.g., AgentUI)
    this.messageHandlers.forEach(handler => {
      try {
        handler(channelMessage);
      } catch (error) {
        console.error('[Omniclaw] Message handler error:', error);
      }
    });

    console.log('[Omniclaw] Message broadcast to', this.messageHandlers.size, 'handlers');
  }

  /**
   * Get MIME type from media type
   */
  private getMimeTypeFromType(mediaType?: string): string {
    if (!mediaType) return 'application/octet-stream';
    
    const mimeTypes: Record<string, string> = {
      image: 'image/jpeg',
      video: 'video/mp4',
      audio: 'audio/ogg',
      document: 'application/octet-stream',
    };
    
    return mimeTypes[mediaType] || 'application/octet-stream';
  }

  /**
   * Subscribe to incoming channel messages
   * @param handler Callback function for new messages
   * @returns Unsubscribe function
   */
  onChannelMessage(handler: (message: ChannelMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Send a message to a channel (e.g., WhatsApp)
   * @param channel The channel name ('whatsapp', 'slack', etc.)
   * @param targetId The target ID (phone number for WhatsApp)
   * @param content The message content
   * @returns Success status
   */
  async sendChannelMessage(channel: string, targetId: string, content: string, attachment?: ChannelMessage['attachment']): Promise<boolean> {
    if (!this.channelManager) {
      console.error('[Omniclaw] No channel manager available');
      return false;
    }

    try {
      // If there's an attachment, use the appropriate method
      if (attachment && channel === 'whatsapp') {
        return await this.sendChannelMedia(channel, targetId, attachment);
      }

      return await this.channelManager.sendMessage(channel, targetId, content);
    } catch (error) {
      console.error('[Omniclaw] Failed to send channel message:', error);
      return false;
    }
  }

  /**
   * Send a media file to a channel (e.g., WhatsApp)
   * @param channel The channel name ('whatsapp', etc.)
   * @param targetId The target ID (phone number for WhatsApp)
   * @param attachment The attachment details
   * @returns Success status
   */
  async sendChannelMedia(channel: string, targetId: string, attachment: NonNullable<ChannelMessage['attachment']>): Promise<boolean> {
    if (!this.channelManager) {
      console.error('[Omniclaw] No channel manager available');
      return false;
    }

    try {
      // For WhatsApp, use the Electron IPC
      if (channel === 'whatsapp' && typeof window !== 'undefined' && (window as any).electronAPI?.whatsappSendMedia) {
        const result = await (window as any).electronAPI.whatsappSendMedia(
          targetId,
          attachment.filePath,
          {
            caption: attachment.caption,
            filename: attachment.filename,
            mimetype: attachment.mimetype,
          }
        );
        return result.success;
      }

      console.log('[Omniclaw] Media sending not supported for channel:', channel);
      return false;
    } catch (error) {
      console.error('[Omniclaw] Failed to send channel media:', error);
      return false;
    }
  }

  /**
   * Execute a skill tool
   */
  async executeSkill(skillName: string, toolName: string, args: any): Promise<any> {
    return await skillRegistry.executeTool(toolName, args);
  }

  /**
   * List available skills
   */
  listSkills(): LoadedSkill[] {
    return skillRegistry.listSkills();
  }

  /**
   * Get Gateway client
   */
  getGateway(): GatewayClient | null {
    return this.gatewayClient;
  }

  /**
   * Get channel manager
   */
  getChannels(): ChannelManager | null {
    return this.channelManager;
  }

  /**
   * Get browser controller
   */
  getBrowser() {
    return browserController;
  }

  /**
   * Create canvas host
   */
  createCanvas(containerId: string): CanvasHost {
    this.canvasHost = createCanvasHost({ containerId });
    this.canvasHost.initialize();
    return this.canvasHost;
  }

  /**
   * Get status
   */
  getStatus(): OmniclawStatus {
    return { ...this.status };
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Disconnect all services
   */
  async disconnect(): Promise<void> {
    console.log('[Omniclaw] Disconnecting services...');

    if (this.gatewayClient) {
      await this.gatewayClient.disconnect();
    }

    if (this.channelManager) {
      await this.channelManager.disconnectAll();
    }

    this.connected = false;
    console.log('[Omniclaw] All services disconnected');
  }

  /**
   * Reconfigure services with new config
   */
  async reconfigure(config: Partial<OmniclawConfig>): Promise<void> {
    console.log('[Omniclaw] Reconfiguring services...');
    this.config = { ...this.config, ...config };

    if (config.channels) {
      if (this.channelManager) {
        await this.channelManager.disconnectAll();
      }
      await this.initializeChannels();
    }

    if (config.security) {
      this.initializeSecurity();
    }

    console.log('[Omniclaw] Reconfiguration complete');
  }
}

// Export singleton instance
let omniclawInstance: OmniclawService | null = null;

export function getOmniclawService(config?: OmniclawConfig): OmniclawService {
  if (!omniclawInstance) {
    omniclawInstance = new OmniclawService(config);
  } else if (config) {
    // Update existing instance with new config
    omniclawInstance.reconfigure(config);
  }
  return omniclawInstance;
}

export function resetOmniclawService(): void {
  if (omniclawInstance) {
    omniclawInstance.disconnect();
    omniclawInstance = null;
  }
}
