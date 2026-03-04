/**
 * Omniclaw WhatsApp Channel Connector
 * Integrates with WhatsApp using Baileys library via Electron IPC
 */

export interface WhatsAppConfig {
  enabled: boolean;
  dmPolicy?: 'open' | 'pairing' | 'closed';
  useBaileys: boolean;
  useBusinessAPI?: boolean;
  pairingCode?: string;
  sessionId?: string;
  phoneNumber?: string;
  botToken?: string;
}

export interface WhatsAppMessage {
  id: string;
  from: string;
  to: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | 'contact';
  text?: string;
  timestamp: number;
  pushName?: string;
  isGroup: boolean;
  groupId?: string;
  hasMedia: boolean;
  mediaUrl?: string;
  mediaPath?: string; // Local saved file path
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  filename?: string;
  messageType?: string;
  caption?: string; // Text accompanying media
  attachment?: {
    mimeType: string;
    filePath: string;
    filename: string;
    size?: number;
  };
}

export type WhatsAppConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'connected'
  | 'reconnecting'
  | 'logged_out'
  | 'error';

export class WhatsAppConnector {
  private config: WhatsAppConfig;
  private connected: boolean = false;
  private messageHandlers: Set<(message: WhatsAppMessage) => void> = new Set();
  private stateHandlers: Set<(state: WhatsAppConnectionState) => void> = new Set();
  private qrHandlers: Set<(qr: string) => void> = new Set();
  private errorHandlers: Set<(error: string) => void> = new Set();
  private electronAPI: any;
  private cleanupFns: Array<() => void> = [];

  constructor(config: WhatsAppConfig) {
    this.config = config;
    this.electronAPI = (window as any).electronAPI;
  }

  /**
   * Connect to WhatsApp
   */
  async connect(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('WhatsApp connector is disabled');
    }

    if (!this.config.useBaileys) {
      throw new Error('Only Baileys integration is supported');
    }

    if (!this.electronAPI) {
      throw new Error('WhatsApp Baileys integration requires the Electron desktop app');
    }

    console.log('[WhatsApp] Connecting via Baileys...');

    try {
      // Set up event listeners
      this.setupEventListeners();

      // Initialize Baileys via IPC
      const result = await this.electronAPI.whatsappConnect({
        sessionId: this.config.sessionId || 'default',
        pairingCode: this.config.pairingCode,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to connect');
      }

      console.log('[WhatsApp] Connection initiated');
    } catch (error: any) {
      console.error('[WhatsApp] Connection error:', error);
      throw error;
    }
  }

  /**
   * Set up IPC event listeners
   */
  private setupEventListeners(): void {
    // QR code handler
    if (this.electronAPI.onWhatsappQr) {
      const cleanupQr = this.electronAPI.onWhatsappQr((qr: string) => {
        console.log('[WhatsApp] QR code received');
        this.qrHandlers.forEach((handler) => handler(qr));
      });
      this.cleanupFns.push(cleanupQr);
    }

    // Connected handler
    if (this.electronAPI.onWhatsappConnected) {
      const cleanupConnected = this.electronAPI.onWhatsappConnected(() => {
        console.log('[WhatsApp] Connected successfully');
        this.connected = true;
        this.stateHandlers.forEach((handler) => handler('connected'));
      });
      this.cleanupFns.push(cleanupConnected);
    }

    // Message handler
    if (this.electronAPI.onWhatsappMessage) {
      const cleanupMessage = this.electronAPI.onWhatsappMessage((msg: WhatsAppMessage) => {
        console.log('[WhatsApp] Message received:', msg.pushName);
        this.messageHandlers.forEach((handler) => handler(msg));
      });
      this.cleanupFns.push(cleanupMessage);
    }

    // Status handler
    if (this.electronAPI.onWhatsappStatus) {
      const cleanupStatus = this.electronAPI.onWhatsappStatus((status: { state: WhatsAppConnectionState; attempt?: number; maxAttempts?: number }) => {
        console.log('[WhatsApp] Status update:', status.state);
        this.connected = status.state === 'connected';
        this.stateHandlers.forEach((handler) => handler(status.state));
      });
      this.cleanupFns.push(cleanupStatus);
    }

    // Error handler
    if (this.electronAPI.onWhatsappError) {
      const cleanupError = this.electronAPI.onWhatsappError((error: { error: string }) => {
        console.error('[WhatsApp] Error:', error.error);
        this.errorHandlers.forEach((handler) => handler(error.error));
      });
      this.cleanupFns.push(cleanupError);
    }

    // Pairing code handler
    if (this.electronAPI.onWhatsappPairingCode) {
      const cleanupPairing = this.electronAPI.onWhatsappPairingCode((data: { code: string }) => {
        console.log('[WhatsApp] Pairing code received:', data.code);
        // Can be used for linking without QR
      });
      this.cleanupFns.push(cleanupPairing);
    }
  }

  /**
   * Disconnect from WhatsApp
   */
  async disconnect(): Promise<void> {
    console.log('[WhatsApp] Disconnecting...');

    if (this.electronAPI?.whatsappDisconnect) {
      await this.electronAPI.whatsappDisconnect();
    }

    this.cleanup();
    this.connected = false;
  }

  /**
   * Logout and clear session
   */
  async logout(): Promise<void> {
    console.log('[WhatsApp] Logging out...');

    if (this.electronAPI?.whatsappLogout) {
      await this.electronAPI.whatsappLogout({ sessionId: this.config.sessionId || 'default' });
    }

    this.cleanup();
    this.connected = false;
  }

  /**
   * Clean up event listeners
   */
  private cleanup(): void {
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
  }

  /**
   * Send a message
   */
  async sendMessage(to: string, text: string): Promise<boolean> {
    if (!this.electronAPI?.whatsappSend) {
      console.error('[WhatsApp] whatsappSend not available');
      return false;
    }

    try {
      const result = await this.electronAPI.whatsappSend(to, text);
      return result.success;
    } catch (error) {
      console.error('[WhatsApp] Send error:', error);
      return false;
    }
  }

  /**
   * Send a message with media/attachment
   */
  async sendMediaMessage(
    to: string,
    filePath: string,
    options?: {
      caption?: string;
      filename?: string;
      mimeType?: string;
    }
  ): Promise<boolean> {
    if (!this.electronAPI?.whatsappSendMedia) {
      console.error('[WhatsApp] whatsappSendMedia not available');
      return false;
    }

    try {
      const result = await this.electronAPI.whatsappSendMedia(to, filePath, options);
      return result.success;
    } catch (error) {
      console.error('[WhatsApp] Send media error:', error);
      return false;
    }
  }

  /**
   * Send a message to a group
   */
  async sendGroupMessage(groupId: string, text: string): Promise<boolean> {
    // Group IDs should end with @g.us
    const jid = groupId.endsWith('@g.us') ? groupId : `${groupId}@g.us`;
    return this.sendMessage(jid, text);
  }

  /**
   * Get connection status
   */
  async getStatus(): Promise<{ state: WhatsAppConnectionState; qr: string | null; user: any }> {
    if (!this.electronAPI?.whatsappStatus) {
      return { state: 'disconnected', qr: null, user: null };
    }

    try {
      return await this.electronAPI.whatsappStatus();
    } catch (error) {
      console.error('[WhatsApp] Status error:', error);
      return { state: 'error', qr: null, user: null };
    }
  }

  /**
   * Check if a phone number exists on WhatsApp
   */
  async checkNumber(phoneNumber: string): Promise<{ exists: boolean; jid: string | null }> {
    if (!this.electronAPI?.whatsappCheckNumber) {
      return { exists: false, jid: null };
    }

    try {
      const result = await this.electronAPI.whatsappCheckNumber(phoneNumber);
      if (result.success) {
        return { exists: result.exists, jid: result.jid };
      }
      return { exists: false, jid: null };
    } catch (error) {
      console.error('[WhatsApp] Check number error:', error);
      return { exists: false, jid: null };
    }
  }

  /**
   * Get all chats/groups
   */
  async getChats(): Promise<Array<{ id: string; name: string; participants: number }>> {
    if (!this.electronAPI?.whatsappGetChats) {
      return [];
    }

    try {
      const result = await this.electronAPI.whatsappGetChats();
      if (result.success) {
        return result.chats;
      }
      return [];
    } catch (error) {
      console.error('[WhatsApp] Get chats error:', error);
      return [];
    }
  }

  /**
   * Subscribe to messages
   */
  onMessage(handler: (message: WhatsAppMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Subscribe to connection state changes
   */
  onStateChange(handler: (state: WhatsAppConnectionState) => void): () => void {
    this.stateHandlers.add(handler);
    return () => {
      this.stateHandlers.delete(handler);
    };
  }

  /**
   * Subscribe to QR codes
   */
  onQr(handler: (qr: string) => void): () => void {
    this.qrHandlers.add(handler);
    return () => {
      this.qrHandlers.delete(handler);
    };
  }

  /**
   * Subscribe to errors
   */
  onError(handler: (error: string) => void): () => void {
    this.errorHandlers.add(handler);
    return () => {
      this.errorHandlers.delete(handler);
    };
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected;
  }
}

/**
 * Factory function to create WhatsApp connector
 */
export function createWhatsAppConnector(config: WhatsAppConfig): WhatsAppConnector {
  return new WhatsAppConnector(config);
}
