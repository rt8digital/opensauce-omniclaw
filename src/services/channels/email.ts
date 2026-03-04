/**
 * Omniclaw Email Channel Connector
 * Integrates with Gmail API and IMAP/SMTP
 */

export interface EmailConfig {
  enabled: boolean;
  provider: 'gmail' | 'imap';
  // Gmail OAuth
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  // IMAP/SMTP
  imapHost?: string;
  imapPort?: number;
  smtpHost?: string;
  smtpPort?: number;
  username?: string;
  password?: string;
  // Settings
  pollInterval: number; // ms
  labels: string[]; // Gmail labels to monitor
  sendFromLabel?: string; // Label for sent messages
}

export interface EmailMessage {
  id: string;
  threadId: string;
  labelIds: string[];
  from: { email: string; name: string };
  to: Array<{ email: string; name: string }>;
  cc?: Array<{ email: string; name: string }>;
  subject: string;
  text: string;
  html?: string;
  timestamp: number;
  attachments: Array<{
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    data?: string; // base64
  }>;
  inReplyTo?: string;
  references?: string[];
  isRead: boolean;
}

export class EmailConnector {
  private config: EmailConfig;
  private connected: boolean = false;
  private messageHandlers: Set<(message: EmailMessage) => void> = new Set();
  private pollTimer: NodeJS.Timeout | null = null;
  private seenMessageIds: Set<string> = new Set();
  private gmailAccessToken: string | null = null;
  private gmailTokenExpiry: number = 0;

  constructor(config: EmailConfig) {
    this.config = config;
  }

  /**
   * Connect to email server
   */
  async connect(): Promise<void> {
    if (!this.config.enabled) {
      throw new Error('Email connector is disabled');
    }

    console.log('[Email] Connecting...');

    if (this.config.provider === 'gmail') {
      await this.connectGmail();
    } else {
      await this.connectIMAP();
    }

    this.connected = true;
    console.log('[Email] Connected successfully');

    // Start polling for new messages
    this.startPolling();
  }

  /**
   * Connect to Gmail via OAuth2
   */
  private async connectGmail(): Promise<void> {
    if (!this.config.clientId || !this.config.clientSecret || !this.config.refreshToken) {
      throw new Error('Gmail OAuth credentials required');
    }

    console.log('[Email] Authenticating with Gmail OAuth2...');

    // Get access token
    await this.refreshGmailToken();

    // Test connection by getting profile
    const profile = await this.getGmailProfile();
    console.log('[Email] Connected as:', profile.emailAddress);
  }

  /**
   * Refresh Gmail OAuth token
   */
  private async refreshGmailToken(): Promise<void> {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: this.config.clientId || '',
        client_secret: this.config.clientSecret || '',
        refresh_token: this.config.refreshToken || '',
        grant_type: 'refresh_token',
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(`Gmail OAuth failed: ${result.error}`);
    }

    this.gmailAccessToken = result.access_token;
    this.gmailTokenExpiry = Date.now() + (result.expires_in * 1000);

    console.log('[Email] Gmail token refreshed');
  }

  /**
   * Get Gmail profile
   */
  private async getGmailProfile(): Promise<{ emailAddress: string; messagesTotal: number; threadsTotal: number }> {
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: {
        'Authorization': `Bearer ${this.gmailAccessToken}`,
      },
    });

    return await response.json();
  }

  /**
   * Connect via IMAP using Electron main process
   */
  private async connectIMAP(): Promise<void> {
    if (!this.config.imapHost || !this.config.username || !this.config.password) {
      throw new Error('IMAP credentials required');
    }

    // Check if running in Electron
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    if (!isElectron) {
      throw new Error('IMAP connection requires Electron environment');
    }

    console.log('[Email] Connecting via IMAP to:', this.config.imapHost);

    try {
      const electronAPI = (window as any).electronAPI;
      const result = await electronAPI.emailImapConnect({
        email: this.config.username,
        imapHost: this.config.imapHost,
        imapPort: this.config.imapPort,
        username: this.config.username,
        password: this.config.password,
        useTLS: true,
      });

      if (!result.success) {
        throw new Error(result.error || 'IMAP connection failed');
      }

      // Set up message listener
      electronAPI.onEmailMessage?.((data: { email: string; message: EmailMessage }) => {
        if (data.email.toLowerCase() === this.config.username?.toLowerCase()) {
          this.handleMessage(data.message);
        }
      });

      console.log('[Email] IMAP connected successfully');
    } catch (error: any) {
      console.error('[Email] IMAP connection failed:', error.message);
      throw error;
    }
  }

  /**
   * Disconnect from email server
   */
  async disconnect(): Promise<void> {
    this.connected = false;

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    // Disconnect IMAP if connected
    if (this.config.provider === 'imap' && this.config.username) {
      const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
      if (isElectron) {
        try {
          await (window as any).electronAPI.emailImapDisconnect(this.config.username);
        } catch (error) {
          console.warn('[Email] Error disconnecting IMAP:', error);
        }
      }
    }

    console.log('[Email] Disconnected');
  }

  /**
   * Send an email
   */
  async sendMessage(to: string[], subject: string, text: string, html?: string, inReplyTo?: string): Promise<boolean> {
    if (!this.connected) {
      console.error('[Email] Not connected');
      return false;
    }

    try {
      if (this.config.provider === 'gmail') {
        return await this.sendGmail(to, subject, text, html, inReplyTo);
      } else {
        return await this.sendSMTP(to, subject, text, html);
      }
    } catch (error: any) {
      console.error('[Email] Send failed:', error.message);
      return false;
    }
  }

  /**
   * Send via Gmail API
   */
  private async sendGmail(to: string[], subject: string, text: string, html?: string, inReplyTo?: string): Promise<boolean> {
    // Ensure token is valid
    if (Date.now() >= this.gmailTokenExpiry) {
      await this.refreshGmailToken();
    }

    // Create raw MIME message
    const raw = this.createMimeMessage(to, subject, text, html, inReplyTo);

    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.gmailAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(`Gmail send failed: ${result.error?.message}`);
    }

    console.log('[Email] Gmail message sent:', result.id);
    return true;
  }

  /**
   * Send via SMTP using Electron main process
   */
  private async sendSMTP(to: string[], subject: string, text: string, html?: string, inReplyTo?: string): Promise<boolean> {
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    if (!isElectron) {
      console.error('[Email] SMTP requires Electron environment');
      return false;
    }

    if (!this.config.smtpHost || !this.config.username || !this.config.password) {
      console.error('[Email] SMTP credentials required');
      return false;
    }

    try {
      const electronAPI = (window as any).electronAPI;
      const result = await electronAPI.emailSmtpSend({
        email: this.config.username,
        smtpHost: this.config.smtpHost,
        smtpPort: this.config.smtpPort,
        username: this.config.username,
        password: this.config.password,
        useTLS: true,
        message: {
          to: to.join(', '),
          subject,
          text,
          html,
          inReplyTo,
          attachments: [],
        },
      });

      if (!result.success) {
        console.error('[Email] SMTP send failed:', result.error);
        return false;
      }

      console.log(`[Email] SMTP sent: ${result.messageId}`);
      return true;
    } catch (error: any) {
      console.error('[Email] SMTP error:', error.message);
      return false;
    }
  }

  /**
   * Create MIME message
   */
  private createMimeMessage(to: string[], subject: string, text: string, html?: string, inReplyTo?: string): string {
    const from = this.config.username || 'user@gmail.com';
    const boundary = 'boundary_' + Date.now();

    let message = [
      `From: ${from}`,
      `To: ${to.join(', ')}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      text,
      '',
    ];

    if (html) {
      message.push(`--${boundary}`);
      message.push('Content-Type: text/html; charset="UTF-8"');
      message.push('');
      message.push(html);
      message.push('');
    }

    message.push(`--${boundary}--`);

    // Convert to base64url encoding
    const mimeMessage = message.join('\r\n');
    return Buffer.from(mimeMessage).toString('base64url');
  }

  /**
   * Reply to an email
   */
  async replyTo(
    originalMessage: EmailMessage,
    text: string,
    html?: string
  ): Promise<boolean> {
    const subject = originalMessage.subject.startsWith('Re: ')
      ? originalMessage.subject
      : `Re: ${originalMessage.subject}`;

    const inReplyTo = originalMessage.id;
    const references = [
      ...(originalMessage.references || []),
      originalMessage.id,
    ];

    return this.sendMessage(
      [originalMessage.from.email],
      subject,
      text,
      html,
      inReplyTo
    );
  }

  /**
   * Subscribe to incoming messages
   */
  onMessage(handler: (message: EmailMessage) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * Start polling for new messages
   */
  private startPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }

    this.pollTimer = setInterval(() => {
      this.pollMessages();
    }, this.config.pollInterval);

    console.log(`[Email] Started polling every ${this.config.pollInterval}ms`);
  }

  /**
   * Poll for new messages
   */
  private async pollMessages(): Promise<void> {
    if (!this.connected) return;

    try {
      if (this.config.provider === 'gmail') {
        await this.pollGmail();
      } else {
        await this.pollIMAP();
      }
    } catch (error: any) {
      console.error('[Email] Poll failed:', error.message);
    }
  }

  /**
   * Poll Gmail for new messages
   */
  private async pollGmail(): Promise<void> {
    // Ensure token is valid
    if (Date.now() >= this.gmailTokenExpiry) {
      await this.refreshGmailToken();
    }

    // Get recent messages
    const query = this.config.labels.length > 0
      ? `label:${this.config.labels[0]} newer_than:1d`
      : 'newer_than:1d';

    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=10`,
      {
        headers: {
          'Authorization': `Bearer ${this.gmailAccessToken}`,
        },
      }
    );

    const result = await response.json();

    if (!result.messages) return;

    // Fetch each message
    for (const msg of result.messages) {
      await this.fetchGmailMessage(msg.id);
    }
  }

  /**
   * Fetch Gmail message details
   */
  private async fetchGmailMessage(messageId: string): Promise<void> {
    // Skip already seen
    if (this.seenMessageIds.has(messageId)) return;

    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
      {
        headers: {
          'Authorization': `Bearer ${this.gmailAccessToken}`,
        },
      }
    );

    const message = await response.json();

    // Parse message
    const emailMsg = this.parseGmailMessage(message);

    if (emailMsg) {
      this.seenMessageIds.add(messageId);
      this.handleMessage(emailMsg);
    }
  }

  /**
   * Parse Gmail message
   */
  private parseGmailMessage(message: any): EmailMessage | null {
    const headers = message.payload.headers;

    const getHeader = (name: string) =>
      headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    const from = this.parseEmailAddresses(getHeader('from'))[0];
    const to = this.parseEmailAddresses(getHeader('to'));
    const subject = getHeader('subject');

    // Get body text
    let text = '';
    let html = '';

    const getBody = (part: any) => {
      if (part.mimeType === 'text/plain' && part.body.data) {
        text = Buffer.from(part.body.data, 'base64').toString('utf-8');
      } else if (part.mimeType === 'text/html' && part.body.data) {
        html = Buffer.from(part.body.data, 'base64').toString('utf-8');
      }
      if (part.parts) {
        for (const p of part.parts) getBody(p);
      }
    };

    getBody(message.payload);

    return {
      id: message.id,
      threadId: message.threadId,
      labelIds: message.labelIds || [],
      from,
      to,
      subject,
      text,
      html,
      timestamp: parseInt(message.internalDate),
      attachments: [],
      inReplyTo: getHeader('in-reply-to'),
      references: getHeader('references')?.split(' '),
      isRead: !message.labelIds?.includes('UNREAD'),
    };
  }

  /**
   * Parse email addresses
   */
  private parseEmailAddresses(addressStr: string): Array<{ email: string; name: string }> {
    if (!addressStr) return [];

    return addressStr.split(',').map(addr => {
      const match = addr.match(/(.+?)?\s*<(.+?)>/);
      if (match) {
        return { name: match[1]?.trim() || '', email: match[2] };
      }
      return { name: '', email: addr.trim() };
    });
  }

  /**
   * Poll IMAP (simulated)
   */
  private async pollIMAP(): Promise<void> {
    console.log('[Email] IMAP polling would happen here');
    // In production, use imap library in Electron main process
  }

  /**
   * Handle incoming message
   */
  private handleMessage(message: EmailMessage): void {
    // Skip already seen messages
    if (this.seenMessageIds.has(message.id)) {
      return;
    }

    this.seenMessageIds.add(message.id);

    // Limit seen messages cache
    if (this.seenMessageIds.size > 1000) {
      const arr = Array.from(this.seenMessageIds);
      this.seenMessageIds = new Set(arr.slice(-500));
    }

    // Notify handlers
    for (const handler of this.messageHandlers) {
      try {
        handler(message);
      } catch (error) {
        console.error('[Email] Handler error:', error);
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
  getConfig(): EmailConfig {
    return { ...this.config };
  }

  /**
   * Update config
   */
  updateConfig(updates: Partial<EmailConfig>): void {
    Object.assign(this.config, updates);
  }

  /**
   * Mark message as read
   */
  async markAsRead(messageId: string): Promise<boolean> {
    if (!this.connected || this.config.provider !== 'gmail') return false;

    try {
      const response = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.gmailAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            removeLabelIds: ['UNREAD'],
          }),
        }
      );

      return response.ok;
    } catch (error) {
      console.error('[Email] Mark as read failed:', error);
      return false;
    }
  }
}

/**
 * Create email connector instance
 */
export function createEmailConnector(config: EmailConfig): EmailConnector {
  return new EmailConnector(config);
}
