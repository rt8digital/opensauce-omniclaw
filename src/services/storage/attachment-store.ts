/**
 * Attachment Storage Service
 * Manages file attachments for chat messages with persistent storage
 * Supports images, documents, PDFs, code files, and spreadsheets
 */

import { v4 as uuidv4 } from 'uuid';
import type { Attachment, AttachmentType } from '../types';

export interface StoredAttachment extends Attachment {
    id: string;
    storedPath: string; // File system path where file is stored
    messageId?: string; // Associated message ID
    createdAt: number;
}

export interface AttachmentStorageConfig {
    baseDir: string;
    maxFileSize?: number; // Default 10MB
    allowedTypes?: AttachmentType[];
}

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_TYPES: AttachmentType[] = ['image', 'document', 'code', 'spreadsheet', 'pdf'];

/**
 * Get attachment storage metadata from localStorage
 */
function getStorageMetadata(): Map<string, StoredAttachment> {
    if (typeof window === 'undefined' || !window.localStorage) {
        return new Map();
    }
    
    try {
        const stored = localStorage.getItem('omniclaw-attachment-storage');
        if (!stored) return new Map();
        
        const data = JSON.parse(stored);
        return new Map(Object.entries(data));
    } catch (error) {
        console.error('[AttachmentStorage] Failed to load metadata:', error);
        return new Map();
    }
}

/**
 * Save attachment storage metadata to localStorage
 */
function saveStorageMetadata(store: Map<string, StoredAttachment>): void {
    if (typeof window === 'undefined' || !window.localStorage) {
        return;
    }
    
    try {
        const obj = Object.fromEntries(store);
        localStorage.setItem('omniclaw-attachment-storage', JSON.stringify(obj));
    } catch (error) {
        console.error('[AttachmentStorage] Failed to save metadata:', error);
    }
}

/**
 * Convert base64 to Blob
 */
function base64ToBlob(base64: string, mimeType: string): Blob {
    const byteCharacters = atob(base64.split(',')[1] || base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: mimeType });
}

/**
 * Get file extension from MIME type
 */
function getExtensionFromMimeType(mimeType: string): string {
    const mimeToExt: Record<string, string> = {
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'image/gif': 'gif',
        'image/webp': 'webp',
        'application/pdf': 'pdf',
        'text/plain': 'txt',
        'text/html': 'html',
        'application/json': 'json',
        'text/javascript': 'js',
        'text/typescript': 'ts',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
        'application/zip': 'zip',
    };
    return mimeToExt[mimeType] || 'bin';
}

/**
 * Detect attachment type from MIME type
 */
function detectAttachmentType(mimeType: string): AttachmentType {
    if (mimeType.startsWith('image/')) return 'image';
    if (mimeType === 'application/pdf') return 'pdf';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'spreadsheet';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'document';
    if (mimeType.startsWith('text/') || mimeType.includes('javascript')) return 'code';
    return 'document';
}

/**
 * Store an attachment to the file system via Electron API
 */
export async function storeAttachment(
    attachment: Omit<Attachment, 'extension'> & { extension?: string },
    messageId?: string
): Promise<StoredAttachment> {
    if (!window.electronAPI) {
        throw new Error('Electron API not available');
    }

    const id = uuidv4();
    const ext = attachment.extension || getExtensionFromMimeType(attachment.mimeType);
    const filename = `${id}.${ext}`;
    
    // Determine storage directory based on type
    const typeDir = attachment.type || detectAttachmentType(attachment.mimeType);
    const storedPath = `attachments/${typeDir}/${filename}`;
    
    // Write file to disk
    let writeSuccess = false;
    
    if (attachment.mimeType.startsWith('image/') || attachment.data.includes('base64,')) {
        // Binary file - write as base64
        const base64Data = attachment.data.split(',')[1] || attachment.data;
        try {
            await window.electronAPI.fsWriteFile(storedPath, base64Data, 'base64');
            writeSuccess = true;
        } catch (error) {
            console.error('[AttachmentStorage] Failed to write binary file:', error);
        }
    } else {
        // Text file
        try {
            await window.electronAPI.fsWriteFile(storedPath, attachment.data, 'utf-8');
            writeSuccess = true;
        } catch (error) {
            console.error('[AttachmentStorage] Failed to write text file:', error);
        }
    }
    
    const now = Date.now();
    
    const stored: StoredAttachment = {
        id,
        type: attachment.type || detectAttachmentType(attachment.mimeType),
        mimeType: attachment.mimeType,
        name: attachment.name || `file-${id}.${ext}`,
        data: attachment.data, // Keep inline data for quick access
        size: attachment.size,
        extension: ext,
        url: attachment.url,
        storedPath,
        messageId,
        createdAt: now,
    };
    
    // Update metadata store
    const metadata = getStorageMetadata();
    metadata.set(id, stored);
    saveStorageMetadata(metadata);
    
    console.log(`[AttachmentStorage] Stored attachment: ${id} (${stored.name})`);
    return stored;
}

/**
 * Retrieve an attachment by ID
 */
export async function getAttachment(id: string): Promise<StoredAttachment | null> {
    const metadata = getStorageMetadata();
    const attachment = metadata.get(id);
    
    if (!attachment) {
        return null;
    }
    
    // Verify file exists
    if (window.electronAPI) {
        try {
            const exists = await window.electronAPI.fsExists(attachment.storedPath);
            if (!exists) {
                console.warn(`[AttachmentStorage] File missing: ${attachment.storedPath}`);
                // Remove from metadata
                metadata.delete(id);
                saveStorageMetadata(metadata);
                return null;
            }
        } catch (error) {
            console.error('[AttachmentStorage] Error checking file:', error);
        }
    }
    
    return attachment;
}

/**
 * Get attachment file content
 */
export async function getAttachmentContent(id: string): Promise<string | null> {
    const attachment = await getAttachment(id);
    if (!attachment || !window.electronAPI) {
        return null;
    }
    
    try {
        if (attachment.mimeType.startsWith('image/') || attachment.data.includes('base64,')) {
            const base64Data = await window.electronAPI.fsReadFile(attachment.storedPath, 'base64');
            return `data:${attachment.mimeType};base64,${base64Data}`;
        } else {
            return await window.electronAPI.fsReadFile(attachment.storedPath, 'utf-8');
        }
    } catch (error) {
        console.error('[AttachmentStorage] Failed to read content:', error);
        return null;
    }
}

/**
 * Delete an attachment
 */
export async function deleteAttachment(id: string): Promise<boolean> {
    const metadata = getStorageMetadata();
    const attachment = metadata.get(id);
    
    if (!attachment) {
        return false;
    }
    
    // Delete file from disk
    if (window.electronAPI) {
        try {
            await window.electronAPI.fsDelete(attachment.storedPath);
        } catch (error) {
            console.error('[AttachmentStorage] Failed to delete file:', error);
        }
    }
    
    // Remove from metadata
    metadata.delete(id);
    saveStorageMetadata(metadata);
    
    console.log(`[AttachmentStorage] Deleted attachment: ${id}`);
    return true;
}

/**
 * List attachments for a message
 */
export async function getMessageAttachments(messageId: string): Promise<StoredAttachment[]> {
    const metadata = getStorageMetadata();
    const attachments: StoredAttachment[] = [];
    
    for (const [id, attachment] of metadata.entries()) {
        if (attachment.messageId === messageId) {
            attachments.push(attachment);
        }
    }
    
    return attachments.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * List all attachments with optional filtering
 */
export async function listAttachments(options?: {
    type?: AttachmentType;
    limit?: number;
    offset?: number;
}): Promise<StoredAttachment[]> {
    const metadata = getStorageMetadata();
    let attachments = Array.from(metadata.values());
    
    if (options?.type) {
        attachments = attachments.filter(a => a.type === options.type!);
    }
    
    // Sort by creation date (newest first)
    attachments.sort((a, b) => b.createdAt - a.createdAt);
    
    // Apply pagination
    const offset = options?.offset || 0;
    const limit = options?.limit || 100;
    attachments = attachments.slice(offset, offset + limit);
    
    return attachments;
}

/**
 * Get storage statistics
 */
export function getStats(): {
    totalCount: number;
    totalSize: number;
    byType: Record<AttachmentType, number>;
    recentCount: number;
} {
    const metadata = getStorageMetadata();
    const attachments = Array.from(metadata.values());
    
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    
    const byType = {} as Record<AttachmentType, number>;
    for (const type of ALLOWED_TYPES) {
        byType[type] = 0;
    }
    
    for (const attachment of attachments) {
        byType[attachment.type] = (byType[attachment.type] || 0) + 1;
    }
    
    return {
        totalCount: attachments.length,
        totalSize: attachments.reduce((sum, att) => sum + att.size, 0),
        byType,
        recentCount: attachments.filter(att => att.createdAt > dayAgo).length,
    };
}

/**
 * Clean up old attachments (optional maintenance)
 */
export async function cleanupOldAttachments(daysToKeep = 30): Promise<number> {
    const metadata = getStorageMetadata();
    const cutoff = Date.now() - (daysToKeep * 24 * 60 * 60 * 1000);
    let deletedCount = 0;
    
    for (const [id, attachment] of metadata.entries()) {
        if (attachment.createdAt < cutoff) {
            await deleteAttachment(id);
            deletedCount++;
        }
    }
    
    console.log(`[AttachmentStorage] Cleaned up ${deletedCount} old attachments`);
    return deletedCount;
}

/**
 * Export attachment metadata for backup
 */
export function exportMetadata(): string {
    const metadata = getStorageMetadata();
    return JSON.stringify(Object.fromEntries(metadata), null, 2);
}

/**
 * Import attachment metadata from backup
 */
export function importMetadata(jsonData: string): number {
    try {
        const obj = JSON.parse(jsonData);
        const metadata = new Map(Object.entries(obj));
        saveStorageMetadata(metadata);
        return metadata.size;
    } catch (error) {
        console.error('[AttachmentStorage] Failed to import metadata:', error);
        return 0;
    }
}
