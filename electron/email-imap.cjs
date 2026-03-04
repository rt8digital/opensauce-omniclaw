/**
 * Email IMAP/SMTP Connector for Electron Main Process
 * Handles email receiving via IMAP and sending via SMTP
 */

const Imap = require('imap');
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

// Simple email parser fallback
async function simpleParse(buffer) {
    const lines = buffer.split('\r\n');
    const headers = {};
    let bodyStart = 0;

    // Parse headers
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line === '') {
            bodyStart = i + 1;
            break;
        }
        const colonIdx = line.indexOf(':');
        if (colonIdx > 0) {
            const key = line.slice(0, colonIdx).toLowerCase();
            const value = line.slice(colonIdx + 1).trim();
            headers[key] = value;
        }
    }

    // Extract body
    const body = lines.slice(bodyStart).join('\n');

    // Parse from/to
    const parseAddress = (addr) => {
        if (!addr) return null;
        const match = addr.match(/(?:"?([^"]+)"?\s*)?<?([^>]+)>?/);
        if (match) {
            return { name: match[1]?.trim() || '', address: match[2]?.trim() || '' };
        }
        return { name: '', address: addr.trim() };
    };

    return {
        messageId: headers['message-id'] || '',
        subject: headers['subject'] || '(No Subject)',
        from: { value: [parseAddress(headers['from'])] },
        to: { value: headers['to']?.split(',').map(parseAddress) || [] },
        cc: { value: headers['cc']?.split(',').map(parseAddress) || [] },
        date: headers['date'] ? new Date(headers['date']) : new Date(),
        text: body,
        html: body.includes('<html') ? body : null,
        inReplyTo: headers['in-reply-to'] || null,
        references: headers['references']?.split(/\s+/) || [],
        attachments: [],
    };
}

class EmailImapSmtpConnector {
    constructor() {
        this.connections = new Map(); // email -> connection
        this.messageHandlers = new Map(); // email -> handler
        this.seenMessageIds = new Map(); // email -> Set(messageId)
        this.transporters = new Map(); // email -> nodemailer transporter
    }

    /**
     * Connect to IMAP server
     */
    async connectIMAP(config) {
        const { email, imapHost, imapPort, username, password, useTLS = true } = config;
        const connectionId = email.toLowerCase();

        if (this.connections.has(connectionId)) {
            console.log(`[EmailIMAP] Already connected: ${email}`);
            return { success: true, message: 'Already connected' };
        }

        return new Promise((resolve, reject) => {
            const imap = new Imap({
                user: username || email,
                password,
                host: imapHost,
                port: imapPort || (useTLS ? 993 : 143),
                tls: useTLS,
                tlsOptions: { rejectUnauthorized: false },
                connTimeout: 30000,
                authTimeout: 30000,
            });

            imap.once('ready', () => {
                console.log(`[EmailIMAP] Connected: ${email}`);
                this.connections.set(connectionId, imap);
                this.seenMessageIds.set(connectionId, new Set());

                // Start monitoring INBOX
                this.monitorInbox(connectionId, imap);

                resolve({ success: true, message: 'Connected to IMAP' });
            });

            imap.once('error', (err) => {
                console.error(`[EmailIMAP] Connection error for ${email}:`, err.message);
                this.connections.delete(connectionId);
                reject({ success: false, error: err.message });
            });

            imap.once('end', () => {
                console.log(`[EmailIMAP] Connection ended: ${email}`);
                this.connections.delete(connectionId);

                // Auto-reconnect after 30 seconds
                setTimeout(() => {
                    if (this.messageHandlers.has(connectionId)) {
                        console.log(`[EmailIMAP] Auto-reconnecting: ${email}`);
                        this.connectIMAP(config).catch(console.error);
                    }
                }, 30000);
            });

            imap.connect();
        });
    }

    /**
     * Monitor INBOX for new messages
     */
    monitorInbox(connectionId, imap) {
        const openInbox = () => {
            imap.openBox('INBOX', false, (err, box) => {
                if (err) {
                    console.error('[EmailIMAP] Error opening inbox:', err);
                    return;
                }

                console.log(`[EmailIMAP] Monitoring INBOX (${box.messages.total} messages)`);

                // Search for unread messages initially
                imap.search(['UNSEEN'], (err, results) => {
                    if (err || !results || results.length === 0) return;

                    this.fetchMessages(connectionId, imap, results);
                });

                // Listen for new mail
                imap.on('mail', (numNewMsgs) => {
                    console.log(`[EmailIMAP] ${numNewMsgs} new message(s)`);
                    imap.search(['UNSEEN'], (err, results) => {
                        if (err || !results || results.length === 0) return;
                        this.fetchMessages(connectionId, imap, results);
                    });
                });

                // Keep connection alive
                setInterval(() => {
                    if (imap.state === 'authenticated') {
                        imap.status('INBOX', () => { });
                    }
                }, 60000);
            });
        };

        openInbox();
    }

    /**
     * Fetch and parse messages
     */
    fetchMessages(connectionId, imap, uids) {
        const handler = this.messageHandlers.get(connectionId);
        if (!handler) return;

        const fetch = imap.fetch(uids, { bodies: '' });

        fetch.on('message', (msg, seqno) => {
            let buffer = '';

            msg.on('body', (stream) => {
                stream.on('data', (chunk) => {
                    buffer += chunk.toString('utf8');
                });
            });

            msg.once('end', async () => {
                try {
                    const parsed = await simpleParse(buffer);
                    const seenSet = this.seenMessageIds.get(connectionId);

                    // Deduplicate by message ID
                    const messageId = parsed.messageId || `${seqno}@${connectionId}`;
                    if (seenSet.has(messageId)) return;
                    seenSet.add(messageId);

                    // Limit seen set size
                    if (seenSet.size > 1000) {
                        const iterator = seenSet.values();
                        seenSet.delete(iterator.next().value);
                    }

                    const emailMessage = this.formatMessage(parsed, messageId);
                    handler(emailMessage);

                    // Mark as seen
                    imap.addFlags(uids, '\\Seen', () => { });
                } catch (err) {
                    console.error('[EmailIMAP] Parse error:', err);
                }
            });
        });

        fetch.once('error', (err) => {
            console.error('[EmailIMAP] Fetch error:', err);
        });
    }

    /**
     * Format parsed email to internal format
     */
    formatMessage(parsed, messageId) {
        const attachments = parsed.attachments?.map(att => ({
            filename: att.filename,
            contentType: att.contentType,
            size: att.size,
            content: att.content.toString('base64'),
        })) || [];

        return {
            id: messageId,
            threadId: parsed.inReplyTo || messageId,
            subject: parsed.subject || '(No Subject)',
            from: {
                email: parsed.from?.value?.[0]?.address || '',
                name: parsed.from?.value?.[0]?.name || '',
            },
            to: parsed.to?.value?.map(r => ({ email: r.address, name: r.name })) || [],
            cc: parsed.cc?.value?.map(r => ({ email: r.address, name: r.name })) || [],
            text: parsed.text || '',
            html: parsed.html || '',
            timestamp: parsed.date?.getTime() || Date.now(),
            attachments,
            inReplyTo: parsed.inReplyTo,
            references: parsed.references || [],
            isRead: false,
        };
    }

    /**
     * Send email via SMTP
     */
    async sendEmail(config) {
        const { email, smtpHost, smtpPort, username, password, useTLS = true } = config;
        const { to, subject, text, html, attachments = [], replyTo, inReplyTo } = config.message;

        const connectionId = email.toLowerCase();

        // Get or create transporter
        let transporter = this.transporters.get(connectionId);
        if (!transporter) {
            transporter = nodemailer.createTransporter({
                host: smtpHost,
                port: smtpPort || (useTLS ? 587 : 25),
                secure: smtpPort === 465,
                auth: {
                    user: username || email,
                    pass: password,
                },
                tls: {
                    rejectUnauthorized: false,
                },
            });

            // Verify connection
            await transporter.verify();
            this.transporters.set(connectionId, transporter);
        }

        // Format attachments
        const formattedAttachments = attachments.map(att => ({
            filename: att.filename,
            content: att.content,
            contentType: att.contentType,
        }));

        // Send
        const info = await transporter.sendMail({
            from: `"${config.displayName || email}" <${email}>`,
            to: Array.isArray(to) ? to.join(', ') : to,
            subject,
            text,
            html,
            attachments: formattedAttachments,
            replyTo,
            references: inReplyTo ? [inReplyTo] : undefined,
            inReplyTo,
        });

        console.log(`[EmailSMTP] Message sent: ${info.messageId}`);
        return {
            success: true,
            messageId: info.messageId,
        };
    }

    /**
     * Register message handler
     */
    onMessage(email, handler) {
        this.messageHandlers.set(email.toLowerCase(), handler);
    }

    /**
     * Disconnect from IMAP
     */
    async disconnect(email) {
        const connectionId = email.toLowerCase();

        const imap = this.connections.get(connectionId);
        if (imap) {
            imap.end();
            this.connections.delete(connectionId);
        }

        this.messageHandlers.delete(connectionId);
        this.seenMessageIds.delete(connectionId);

        const transporter = this.transporters.get(connectionId);
        if (transporter) {
            transporter.close();
            this.transporters.delete(connectionId);
        }

        console.log(`[EmailIMAP] Disconnected: ${email}`);
        return { success: true };
    }

    /**
     * Get connection status
     */
    isConnected(email) {
        const imap = this.connections.get(email.toLowerCase());
        return imap && imap.state === 'authenticated';
    }

    /**
     * Get folder list
     */
    async getFolders(email) {
        const connectionId = email.toLowerCase();
        const imap = this.connections.get(connectionId);

        if (!imap) {
            throw new Error('Not connected');
        }

        return new Promise((resolve, reject) => {
            imap.getBoxes((err, boxes) => {
                if (err) reject(err);
                else resolve(Object.keys(boxes));
            });
        });
    }

    /**
     * Get message count in folder
     */
    async getMessageCount(email, folder = 'INBOX') {
        const connectionId = email.toLowerCase();
        const imap = this.connections.get(connectionId);

        if (!imap) {
            throw new Error('Not connected');
        }

        return new Promise((resolve, reject) => {
            imap.status(folder, (err, status) => {
                if (err) reject(err);
                else resolve(status.messages);
            });
        });
    }
}

module.exports = { EmailImapSmtpConnector };
