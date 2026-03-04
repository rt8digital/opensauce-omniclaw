/**
 * WhatsApp Baileys Manager for Omniclaw
 * Handles WhatsApp Web integration using Baileys library
 */

const { default: makeWASocket, DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const path = require('path');
const { app } = require('electron');
const fs = require('fs');
const P = require('pino');

class WhatsAppBaileysManager {
    constructor() {
        this.sock = null;
        this.qrCode = null;
        this.connectionState = 'disconnected';
        this.messageHandlers = [];
        this.authStatePath = '';
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 5000;
        this.pairingCode = null;
        this.logger = P({ level: 'silent' }); // Silent logging for production
    }

    /**
     * Initialize auth state path
     */
    initializePaths() {
        if (!this.authStatePath) {
            const userDataPath = app.getPath('userData');
            this.authStatePath = path.join(userDataPath, 'whatsapp_auth');

            // Ensure directory exists
            if (!fs.existsSync(this.authStatePath)) {
                fs.mkdirSync(this.authStatePath, { recursive: true });
            }
        }
    }

    /**
     * Start WhatsApp connection
     * @param {Electron.BrowserWindow} mainWindow - The main window to send events to
     * @param {Object} config - Configuration options
     * @param {string} config.pairingCode - Optional pairing code for linking
     * @returns {Promise<Object>}
     */
    async initialize(mainWindow, config = {}) {
        // Prevent multiple simultaneous initializations
        if (this.connectionState === 'connecting' || this.connectionState === 'qr_ready') {
            console.log('[WhatsApp] Already initializing, skipping duplicate request');
            return { success: true, state: this.connectionState, message: 'Already initializing' };
        }

        // If already connected, return success
        if (this.connectionState === 'connected' && this.sock) {
            console.log('[WhatsApp] Already connected, skipping');
            return { success: true, state: 'connected', message: 'Already connected' };
        }

        try {
            this.initializePaths();
            this.mainWindow = mainWindow;
            this.pairingCode = config.pairingCode || null;

            console.log('[WhatsApp] Initializing Baileys client...');
            console.log('[WhatsApp] Auth state path:', this.authStatePath);

            // Load auth state
            const { state, saveCreds } = await useMultiFileAuthState(this.authStatePath);

            // Get latest Baileys version
            const { version, isLatest } = await fetchLatestBaileysVersion();
            console.log(`[WhatsApp] Using Baileys version: ${version}, isLatest: ${isLatest}`);

            // Create socket
            this.sock = makeWASocket({
                version,
                logger: this.logger,
                printQRInTerminal: false,
                auth: state,
                browser: ['Omniclaw', 'Desktop', '1.0.0'],
                generateHighQualityLinkPreview: true,
                syncFullHistory: false, // Don't sync full history on connect
                markOnlineOnConnect: true,
                keepAliveIntervalMs: 30000,
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                retryRequestDelayMs: 250,
                maxMsgRetryCount: 5,
                fireInitQueries: true,
                shouldIgnoreJid: (jid) => {
                    // Ignore status broadcasts
                    return jid === 'status@broadcast';
                },
                getMessage: async (key) => {
                    // Return stored message for retry purposes
                    return {
                        conversation: 'Hello'
                    };
                }
            });

            // Set up event handlers
            this.setupEventHandlers(saveCreds);

            // Request pairing code if provided (for linking without QR)
            if (this.pairingCode && !state.creds.registered) {
                console.log('[WhatsApp] Requesting pairing code:', this.pairingCode);
                try {
                    const code = await this.sock.requestPairingCode(this.pairingCode);
                    console.log('[WhatsApp] Pairing code received:', code);
                    this.sendToRenderer('whatsapp-pairing-code', { code });
                } catch (err) {
                    console.error('[WhatsApp] Failed to get pairing code:', err);
                }
            }

            return { success: true, state: this.connectionState };
        } catch (error) {
            console.error('[WhatsApp] Initialization error:', error);
            this.connectionState = 'error';
            return { success: false, error: error.message };
        }
    }

    /**
     * Set up all event handlers for the socket
     */
    setupEventHandlers(saveCreds) {
        // Connection updates
        this.sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr, receivedPendingNotifications } = update;

            console.log('[WhatsApp] Connection update:', { connection, hasQr: !!qr });

            // Handle QR code
            if (qr) {
                this.qrCode = qr;
                this.connectionState = 'qr_ready';
                console.log('[WhatsApp] QR code generated');
                this.sendToRenderer('whatsapp-qr', qr);
            }

            // Handle connection state changes
            if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const isConflict = statusCode === 440;
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut && !isConflict;

                console.log('[WhatsApp] Connection closed. Status code:', statusCode, 'Should reconnect:', shouldReconnect, 'Is conflict:', isConflict);

                // Handle conflict (multiple connections) specially
                if (isConflict) {
                    console.log('[WhatsApp] Connection conflict detected. Waiting before retry...');
                    this.connectionState = 'reconnecting';
                    this.sendToRenderer('whatsapp-status', {
                        state: this.connectionState,
                        attempt: this.reconnectAttempts,
                        maxAttempts: this.maxReconnectAttempts,
                        message: 'Connection conflict, waiting...'
                    });

                    // Longer delay for conflict (10 seconds)
                    setTimeout(() => {
                        this.initialize(this.mainWindow, { pairingCode: this.pairingCode });
                    }, 10000);
                    return;
                }

                if (shouldReconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
                    this.connectionState = 'reconnecting';
                    this.reconnectAttempts++;
                    console.log(`[WhatsApp] Reconnecting... Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}`);

                    this.sendToRenderer('whatsapp-status', {
                        state: this.connectionState,
                        attempt: this.reconnectAttempts,
                        maxAttempts: this.maxReconnectAttempts
                    });

                    // Exponential backoff
                    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
                    setTimeout(() => {
                        this.initialize(this.mainWindow, { pairingCode: this.pairingCode });
                    }, Math.min(delay, 30000)); // Max 30 second delay
                } else {
                    this.connectionState = statusCode === DisconnectReason.loggedOut ? 'logged_out' : 'disconnected';
                    this.reconnectAttempts = 0;
                    this.sendToRenderer('whatsapp-status', { state: this.connectionState });
                }
            } else if (connection === 'open') {
                this.connectionState = 'connected';
                this.qrCode = null;
                this.reconnectAttempts = 0;
                console.log('[WhatsApp] Connected successfully!');
                this.sendToRenderer('whatsapp-connected');
                this.sendToRenderer('whatsapp-status', { state: this.connectionState });
            } else if (connection === 'connecting') {
                this.connectionState = 'connecting';
                this.sendToRenderer('whatsapp-status', { state: this.connectionState });
            }
        });

        // Save credentials when updated
        this.sock.ev.on('creds.update', saveCreds);

        // Handle messages
        this.sock.ev.on('messages.upsert', async (m) => {
            if (m.type === 'notify') {
                for (const msg of m.messages) {
                    await this.handleIncomingMessage(msg);
                }
            }
        });

        // Handle message updates (read receipts, etc.)
        this.sock.ev.on('messages.update', (updates) => {
            console.log('[WhatsApp] Message updates:', updates.length);
        });

        // Handle presence updates (online/offline)
        this.sock.ev.on('presence.update', (update) => {
            console.log('[WhatsApp] Presence update:', update);
        });

        // Handle chats (sync)
        this.sock.ev.on('chats.upsert', (chats) => {
            console.log('[WhatsApp] Chats synced:', chats.length);
        });

        // Handle contacts
        this.sock.ev.on('contacts.upsert', (contacts) => {
            console.log('[WhatsApp] Contacts synced:', contacts.length);
        });

        // Handle errors
        this.sock.ev.on('error', (error) => {
            console.error('[WhatsApp] Socket error:', error);
            this.sendToRenderer('whatsapp-error', { error: error.message });
        });
    }

    /**
     * Process incoming message
     */
    async handleIncomingMessage(msg) {
        try {
            // Ignore messages from self
            if (msg.key.fromMe) return;

            // Extract message content
            const messageType = Object.keys(msg.message || {})[0];
            let text = '';
            let mediaUrl = null;
            let hasMedia = false;
            let mediaPath = null; // Local saved path for media
            let mediaType = null; // 'image', 'video', 'document', 'audio'
            let filename = null;

            // Handle different message types
            switch (messageType) {
                case 'conversation':
                    text = msg.message.conversation;
                    break;
                case 'extendedTextMessage':
                    text = msg.message.extendedTextMessage.text;
                    break;
                case 'imageMessage':
                    hasMedia = true;
                    mediaType = 'image';
                    text = msg.message.imageMessage.caption || '[Image]';
                    filename = `whatsapp_image_${msg.key.id}.jpg`;
                    // Download and save image
                    mediaPath = await this.downloadMedia(msg, filename);
                    break;
                case 'videoMessage':
                    hasMedia = true;
                    mediaType = 'video';
                    text = msg.message.videoMessage.caption || '[Video]';
                    filename = `whatsapp_video_${msg.key.id}.mp4`;
                    // Download and save video
                    mediaPath = await this.downloadMedia(msg, filename);
                    break;
                case 'audioMessage':
                    hasMedia = true;
                    mediaType = 'audio';
                    text = '[Audio]';
                    filename = `whatsapp_audio_${msg.key.id}.ogg`;
                    // Download and save audio
                    mediaPath = await this.downloadMedia(msg, filename);
                    break;
                case 'documentMessage':
                    hasMedia = true;
                    mediaType = 'document';
                    filename = msg.message.documentMessage.fileName || `whatsapp_doc_${msg.key.id}`;
                    text = `[Document: ${filename}]`;
                    // Download and save document
                    mediaPath = await this.downloadMedia(msg, filename);
                    break;
                case 'locationMessage':
                    text = `[Location: ${msg.message.locationMessage.degreesLatitude}, ${msg.message.locationMessage.degreesLongitude}]`;
                    break;
                default:
                    text = `[${messageType}]`;
            }

            const messageData = {
                id: msg.key.id,
                from: msg.key.remoteJid,
                pushName: msg.pushName || 'Unknown',
                timestamp: msg.messageTimestamp * 1000,
                text: text,
                isGroup: msg.key.remoteJid.endsWith('@g.us'),
                groupId: msg.key.remoteJid.endsWith('@g.us') ? msg.key.remoteJid : null,
                hasMedia: hasMedia,
                mediaUrl: mediaUrl,
                mediaPath: mediaPath, // Add local path
                mediaType: mediaType, // Add media type
                filename: filename, // Add filename
                messageType: messageType,
            };

            console.log('[WhatsApp] Incoming message:', {
                from: messageData.pushName,
                text: messageData.text.substring(0, 50),
                isGroup: messageData.isGroup,
                hasMedia: messageData.hasMedia,
                mediaPath: messageData.mediaPath
            });

            // Send to renderer
            this.sendToRenderer('whatsapp-message', messageData);

            // Notify handlers
            for (const handler of this.messageHandlers) {
                try {
                    handler(messageData);
                } catch (err) {
                    console.error('[WhatsApp] Handler error:', err);
                }
            }
        } catch (error) {
            console.error('[WhatsApp] Error handling message:', error);
        }
    }

    /**
     * Download and save media from message
     * @param {Object} msg - Baileys message object
     * @param {string} filename - Suggested filename
     * @returns {Promise<string|null>} Local file path or null
     */
    async downloadMedia(msg, filename) {
        try {
            const fs = require('fs');
            const path = require('path');

            // Get media download function
            const downloadMediaMessage = this.sock.downloadMediaMessage || this.sock.downloadContentFromMessage;
            
            if (!downloadMediaMessage) {
                console.warn('[WhatsApp] Media download not available');
                return null;
            }

            // Create media directory
            const userDataPath = app.getPath('userData');
            const mediaDir = path.join(userDataPath, 'whatsapp_media');
            if (!fs.existsSync(mediaDir)) {
                fs.mkdirSync(mediaDir, { recursive: true });
            }

            // Clean filename
            const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
            const filePath = path.join(mediaDir, safeFilename);

            // Download media
            const buffer = await this.sock.downloadMediaMessage(msg);
            
            // Save to disk
            fs.writeFileSync(filePath, buffer);

            console.log('[WhatsApp] Media saved to:', filePath);
            return filePath;
        } catch (error) {
            console.error('[WhatsApp] Failed to download media:', error.message);
            return null;
        }
    }

    /**
     * Send a message
     * @param {string} to - JID or phone number
     * @param {string} text - Message text
     * @returns {Promise<Object>}
     */
    async sendMessage(to, text) {
        if (!this.sock || this.connectionState !== 'connected') {
            throw new Error('WhatsApp not connected');
        }

        // Format JID
        let jid = to;
        if (!to.includes('@')) {
            // It's a phone number
            jid = `${to.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
        }

        console.log('[WhatsApp] Sending message to:', jid);

        const result = await this.sock.sendMessage(jid, { text });

        return {
            success: true,
            messageId: result.key.id,
            timestamp: Date.now(),
        };
    }

    /**
     * Send a message to a group
     * @param {string} groupId - Group JID
     * @param {string} text - Message text
     */
    async sendGroupMessage(groupId, text) {
        if (!groupId.endsWith('@g.us')) {
            groupId = `${groupId}@g.us`;
        }
        return this.sendMessage(groupId, text);
    }

    /**
     * Send a file/media message
     * @param {string} to - Phone number or JID
     * @param {string} filePath - Path to file
     * @param {Object} options - Options
     * @param {string} options.caption - Optional caption
     * @param {string} options.filename - Optional filename override
     * @param {string} options.mimetype - Optional MIME type
     */
    async sendMedia(to, filePath, options = {}) {
        if (!this.sock || this.connectionState !== 'connected') {
            throw new Error('WhatsApp not connected');
        }

        // Check if file exists
        const fs = require('fs');
        if (!fs.existsSync(filePath)) {
            throw new Error(`File not found: ${filePath}`);
        }

        // Format JID
        let jid = to;
        if (!to.includes('@')) {
            jid = `${to.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
        }

        console.log('[WhatsApp] Sending media to:', jid, 'File:', filePath);

        // Read file
        const buffer = fs.readFileSync(filePath);
        const filename = options.filename || require('path').basename(filePath);

        // Determine media type from extension
        const ext = require('path').extname(filePath).toLowerCase();
        const imageExts = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'];
        const videoExts = ['.mp4', '.mov', '.avi', '.mkv', '.webm'];
        const audioExts = ['.mp3', '.ogg', '.wav', '.m4a', '.aac'];

        let message = {};

        if (imageExts.includes(ext)) {
            message = {
                image: buffer,
                caption: options.caption || '',
                mimetype: options.mimetype || 'image/jpeg',
            };
        } else if (videoExts.includes(ext)) {
            message = {
                video: buffer,
                caption: options.caption || '',
                mimetype: options.mimetype || 'video/mp4',
            };
        } else if (audioExts.includes(ext)) {
            message = {
                audio: buffer,
                mimetype: options.mimetype || 'audio/mpeg',
                ptt: ext === '.ogg', // Voice note if ogg
            };
        } else {
            // Document
            message = {
                document: buffer,
                fileName: filename,
                caption: options.caption || '',
                mimetype: options.mimetype || 'application/octet-stream',
            };
        }

        const result = await this.sock.sendMessage(jid, message);

        return {
            success: true,
            messageId: result.key.id,
            timestamp: Date.now(),
        };
    }

    /**
     * Get connection status
     * @returns {Object}
     */
    getStatus() {
        return {
            state: this.connectionState,
            qr: this.qrCode,
            user: this.sock?.user || null,
        };
    }

    /**
     * Disconnect and logout
     */
    async disconnect(logout = false) {
        console.log('[WhatsApp] Disconnecting...', { logout });

        if (this.sock) {
            if (logout) {
                await this.sock.logout();
                // Clear auth state
                if (fs.existsSync(this.authStatePath)) {
                    fs.rmSync(this.authStatePath, { recursive: true, force: true });
                }
            } else {
                this.sock.end();
            }
            this.sock = null;
        }

        this.connectionState = 'disconnected';
        this.qrCode = null;
        this.reconnectAttempts = 0;

        this.sendToRenderer('whatsapp-status', { state: this.connectionState });
    }

    /**
     * Register message handler
     * @param {Function} handler
     * @returns {Function} Unsubscribe function
     */
    onMessage(handler) {
        this.messageHandlers.push(handler);
        return () => {
            const index = this.messageHandlers.indexOf(handler);
            if (index > -1) {
                this.messageHandlers.splice(index, 1);
            }
        };
    }

    /**
     * Send event to renderer process
     * @param {string} channel
     * @param {*} data
     */
    sendToRenderer(channel, data) {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send(channel, data);
        }
    }

    /**
     * Get all chats/groups
     * @returns {Promise<Array>}
     */
    async getChats() {
        if (!this.sock || this.connectionState !== 'connected') {
            return [];
        }

        const chats = await this.sock.groupFetchAllParticipating();
        return Object.values(chats).map(chat => ({
            id: chat.id,
            name: chat.subject,
            participants: chat.participants.length,
        }));
    }

    /**
     * Check if a number is registered on WhatsApp
     * @param {string} phoneNumber
     * @returns {Promise<Object>}
     */
    async checkNumber(phoneNumber) {
        if (!this.sock || this.connectionState !== 'connected') {
            throw new Error('WhatsApp not connected');
        }

        const jid = `${phoneNumber.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
        const [result] = await this.sock.onWhatsApp(jid);

        return {
            exists: result?.exists || false,
            jid: result?.jid || null,
        };
    }
}

module.exports = { WhatsAppBaileysManager };
