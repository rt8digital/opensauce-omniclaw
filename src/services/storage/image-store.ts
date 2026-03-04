/**
 * Image Storage Service
 * Manages local storage of screenshots, captured images, and image metadata
 * Provides indexing, search, and retrieval capabilities
 */

import { v4 as uuidv4 } from 'uuid';

export interface StoredImage {
    id: string;
    path: string;
    filename: string;
    base64Data?: string; // Optional inline data for small images
    mimeType: string;
    size: number;
    width?: number;
    height?: number;
    tags?: string[];
    description?: string;
    source?: 'screenshot' | 'capture' | 'upload' | 'generated';
    createdAt: number;
    modifiedAt: number;
    metadata?: Record<string, any>;
}

export interface ImageQuery {
    tags?: string[];
    source?: string;
    dateFrom?: number;
    dateTo?: number;
    search?: string; // Search in filename, description, tags
    limit?: number;
    offset?: number;
}

const IMAGE_STORE_KEY = 'omniclaw-image-store';
const MAX_INLINE_SIZE = 1024 * 1024; // 1MB - store larger images only as paths

/**
 * Get image store from localStorage
 */
function getImageStore(): Map<string, StoredImage> {
    if (typeof window === 'undefined' || !window.localStorage) {
        return new Map();
    }
    
    try {
        const stored = localStorage.getItem(IMAGE_STORE_KEY);
        if (!stored) return new Map();
        
        const data = JSON.parse(stored);
        return new Map(Object.entries(data));
    } catch (error) {
        console.error('[ImageStore] Failed to load from localStorage:', error);
        return new Map();
    }
}

/**
 * Save image store to localStorage
 */
function saveImageStore(store: Map<string, StoredImage>): void {
    if (typeof window === 'undefined' || !window.localStorage) {
        return;
    }
    
    try {
        const obj = Object.fromEntries(store);
        localStorage.setItem(IMAGE_STORE_KEY, JSON.stringify(obj));
    } catch (error) {
        console.error('[ImageStore] Failed to save to localStorage:', error);
        
        // Handle quota exceeded - try to free space by removing large inline images
        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
            console.warn('[ImageStore] Storage quota exceeded, cleaning up...');
            cleanupOldImages(store);
            saveImageStore(store);
        }
    }
}

/**
 * Clean up old images to free space
 */
function cleanupOldImages(store: Map<string, StoredImage>, keepCount = 50): void {
    const sorted = Array.from(store.values()).sort((a, b) => b.createdAt - a.createdAt);
    const toRemove = sorted.slice(keepCount);
    
    for (const img of toRemove) {
        // Remove inline data but keep metadata
        if (img.base64Data) {
            img.base64Data = undefined;
            store.set(img.id, img);
        }
    }
    
    console.log(`[ImageStore] Cleaned up ${toRemove.length} old images`);
}

/**
 * Store an image with metadata
 */
export async function storeImage(options: {
    path?: string;
    base64Data?: string;
    filename?: string;
    mimeType?: string;
    tags?: string[];
    description?: string;
    source?: StoredImage['source'];
    metadata?: Record<string, any>;
}): Promise<StoredImage> {
    const {
        path,
        base64Data,
        filename = `image-${Date.now()}.png`,
        mimeType = 'image/png',
        tags = [],
        description,
        source = 'capture',
        metadata = {},
    } = options;
    
    const now = Date.now();
    const id = uuidv4();
    
    // Extract dimensions from base64 if available
    let width: number | undefined;
    let height: number | undefined;
    let size = 0;
    
    if (base64Data) {
        // Calculate size from base64
        size = Math.round((base64Data.length * 3) / 4);
        
        // Try to extract dimensions
        if (base64Data.startsWith('data:')) {
            const match = base64Data.match(/^data:image\/(?:png|jpeg|gif|webp);base64,/);
            if (match) {
                try {
                    const dimensions = await getImageDimensions(base64Data);
                    width = dimensions.width;
                    height = dimensions.height;
                } catch (e) {
                    console.warn('[ImageStore] Could not extract image dimensions:', e);
                }
            }
        }
    }
    
    // Decide whether to store inline or reference-only
    let storedBase64Data: string | undefined;
    if (base64Data && size <= MAX_INLINE_SIZE) {
        storedBase64Data = base64Data;
    } else if (base64Data && size > MAX_INLINE_SIZE) {
        console.log(`[ImageStore] Image too large (${size} bytes), storing path only`);
    }
    
    const image: StoredImage = {
        id,
        path: path || '',
        filename,
        base64Data: storedBase64Data,
        mimeType,
        size,
        width,
        height,
        tags,
        description,
        source,
        createdAt: now,
        modifiedAt: now,
        metadata,
    };
    
    const store = getImageStore();
    store.set(id, image);
    saveImageStore(store);
    
    console.log(`[ImageStore] Stored image: ${id} (${filename})`);
    return image;
}

/**
 * Get image dimensions from base64 data
 */
function getImageDimensions(base64Data: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.width, height: img.height });
        img.onerror = reject;
        img.src = base64Data;
    });
}

/**
 * Retrieve an image by ID
 */
export function getImage(id: string): StoredImage | null {
    const store = getImageStore();
    return store.get(id) || null;
}

/**
 * Query images with filters
 */
export function queryImages(query: ImageQuery = {}): StoredImage[] {
    const store = getImageStore();
    let results = Array.from(store.values());
    
    // Filter by tags
    if (query.tags && query.tags.length > 0) {
        results = results.filter(img => 
            img.tags && query.tags!.some(tag => img.tags?.includes(tag))
        );
    }
    
    // Filter by source
    if (query.source) {
        results = results.filter(img => img.source === query.source);
    }
    
    // Filter by date range
    if (query.dateFrom) {
        results = results.filter(img => img.createdAt >= query.dateFrom!);
    }
    if (query.dateTo) {
        results = results.filter(img => img.createdAt <= query.dateTo!);
    }
    
    // Search in filename, description, tags
    if (query.search) {
        const searchLower = query.search.toLowerCase();
        results = results.filter(img => 
            img.filename.toLowerCase().includes(searchLower) ||
            img.description?.toLowerCase().includes(searchLower) ||
            img.tags?.some(tag => tag.toLowerCase().includes(searchLower))
        );
    }
    
    // Sort by creation date (newest first)
    results.sort((a, b) => b.createdAt - a.createdAt);
    
    // Apply offset and limit
    const offset = query.offset || 0;
    const limit = query.limit || 100;
    results = results.slice(offset, offset + limit);
    
    return results;
}

/**
 * Update image metadata
 */
export function updateImage(id: string, updates: Partial<Omit<StoredImage, 'id' | 'createdAt'>>): StoredImage | null {
    const store = getImageStore();
    const image = store.get(id);
    
    if (!image) {
        console.warn(`[ImageStore] Image not found: ${id}`);
        return null;
    }
    
    // Merge updates
    const updated: StoredImage = {
        ...image,
        ...updates,
        modifiedAt: Date.now(),
    };
    
    store.set(id, updated);
    saveImageStore(store);
    
    console.log(`[ImageStore] Updated image: ${id}`);
    return updated;
}

/**
 * Delete an image
 */
export function deleteImage(id: string): boolean {
    const store = getImageStore();
    const deleted = store.delete(id);
    
    if (deleted) {
        saveImageStore(store);
        console.log(`[ImageStore] Deleted image: ${id}`);
    } else {
        console.warn(`[ImageStore] Image not found for deletion: ${id}`);
    }
    
    return deleted;
}

/**
 * Get image statistics
 */
export function getStats(): {
    totalCount: number;
    totalSize: number;
    bySource: Record<string, number>;
    recentCount: number;
} {
    const store = getImageStore();
    const images = Array.from(store.values());
    
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    
    return {
        totalCount: images.length,
        totalSize: images.reduce((sum, img) => sum + img.size, 0),
        bySource: images.reduce((acc, img) => {
            acc[img.source || 'unknown'] = (acc[img.source || 'unknown'] || 0) + 1;
            return acc;
        }, {} as Record<string, number>),
        recentCount: images.filter(img => img.createdAt > dayAgo).length,
    };
}

/**
 * Clear all images from storage
 */
export function clearAll(): void {
    if (typeof window === 'undefined' || !window.localStorage) {
        return;
    }
    
    localStorage.removeItem(IMAGE_STORE_KEY);
    console.log('[ImageStore] Cleared all images');
}

/**
 * Export image store for backup
 */
export function exportStore(): string {
    const store = getImageStore();
    return JSON.stringify(Object.fromEntries(store), null, 2);
}

/**
 * Import image store from backup
 */
export function importStore(jsonData: string): number {
    try {
        const obj = JSON.parse(jsonData);
        const store = new Map(Object.entries(obj));
        saveImageStore(store);
        return store.size;
    } catch (error) {
        console.error('[ImageStore] Failed to import:', error);
        return 0;
    }
}
