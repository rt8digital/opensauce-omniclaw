/**
 * Secure Storage for Omniclaw
 * Uses Electron's safeStorage for encrypting sensitive data
 * Falls back to plain text in development/non-Electron environments
 */

const { safeStorage, app } = require('electron');
const fs = require('fs');
const path = require('path');

class SecureStorage {
    constructor() {
        this.storagePath = '';
        this.memoryCache = new Map();
        this.initialized = false;
    }

    /**
     * Initialize storage path
     */
    initialize() {
        if (this.initialized) return;

        const userDataPath = app.getPath('userData');
        this.storagePath = path.join(userDataPath, 'secure_storage');

        // Ensure directory exists
        if (!fs.existsSync(this.storagePath)) {
            fs.mkdirSync(this.storagePath, { recursive: true });
        }

        this.initialized = true;
        console.log('[SecureStorage] Initialized at:', this.storagePath);
    }

    /**
     * Check if encryption is available
     */
    isEncryptionAvailable() {
        return safeStorage.isEncryptionAvailable();
    }

    /**
     * Get storage file path for a key
     */
    getFilePath(key) {
        // Sanitize key for filesystem
        const sanitizedKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
        return path.join(this.storagePath, `${sanitizedKey}.encrypted`);
    }

    /**
     * Store an encrypted value
     * @param {string} key - Storage key
     * @param {string} value - Value to encrypt and store
     * @returns {boolean} Success status
     */
    set(key, value) {
        try {
            this.initialize();

            if (!value) {
                // Remove if value is empty
                return this.delete(key);
            }

            // Store in memory cache
            this.memoryCache.set(key, value);

            // Encrypt and store to disk
            if (this.isEncryptionAvailable()) {
                const encrypted = safeStorage.encryptString(value);
                fs.writeFileSync(this.getFilePath(key), encrypted);
                console.log(`[SecureStorage] Encrypted and stored: ${key}`);
            } else {
                // Fallback: store plain text with warning
                console.warn(`[SecureStorage] Encryption not available, storing plain text for: ${key}`);
                fs.writeFileSync(this.getFilePath(key), Buffer.from(value), { encoding: 'utf8' });
            }

            return true;
        } catch (error) {
            console.error(`[SecureStorage] Error storing ${key}:`, error);
            return false;
        }
    }

    /**
     * Retrieve and decrypt a value
     * @param {string} key - Storage key
     * @returns {string|null} Decrypted value or null
     */
    get(key) {
        try {
            this.initialize();

            // Check memory cache first
            if (this.memoryCache.has(key)) {
                return this.memoryCache.get(key);
            }

            const filePath = this.getFilePath(key);

            if (!fs.existsSync(filePath)) {
                return null;
            }

            const data = fs.readFileSync(filePath);

            let decrypted;
            if (this.isEncryptionAvailable()) {
                decrypted = safeStorage.decryptString(data);
            } else {
                // Fallback: read as plain text
                decrypted = data.toString('utf8');
            }

            // Update cache
            this.memoryCache.set(key, decrypted);

            return decrypted;
        } catch (error) {
            console.error(`[SecureStorage] Error retrieving ${key}:`, error);
            return null;
        }
    }

    /**
     * Delete a stored value
     * @param {string} key - Storage key
     * @returns {boolean} Success status
     */
    delete(key) {
        try {
            this.initialize();

            // Remove from cache
            this.memoryCache.delete(key);

            const filePath = this.getFilePath(key);

            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log(`[SecureStorage] Deleted: ${key}`);
            }

            return true;
        } catch (error) {
            console.error(`[SecureStorage] Error deleting ${key}:`, error);
            return false;
        }
    }

    /**
     * Check if a key exists
     * @param {string} key - Storage key
     * @returns {boolean}
     */
    has(key) {
        this.initialize();
        return this.memoryCache.has(key) || fs.existsSync(this.getFilePath(key));
    }

    /**
     * Get all stored keys
     * @returns {string[]}
     */
    keys() {
        try {
            this.initialize();

            if (!fs.existsSync(this.storagePath)) {
                return [];
            }

            return fs
                .readdirSync(this.storagePath)
                .filter((file) => file.endsWith('.encrypted'))
                .map((file) => file.replace('.encrypted', ''));
        } catch (error) {
            console.error('[SecureStorage] Error listing keys:', error);
            return [];
        }
    }

    /**
     * Clear all stored values
     * @returns {boolean} Success status
     */
    clear() {
        try {
            this.initialize();

            // Clear cache
            this.memoryCache.clear();

            // Clear files
            if (fs.existsSync(this.storagePath)) {
                const files = fs.readdirSync(this.storagePath);
                for (const file of files) {
                    fs.unlinkSync(path.join(this.storagePath, file));
                }
            }

            console.log('[SecureStorage] All data cleared');
            return true;
        } catch (error) {
            console.error('[SecureStorage] Error clearing storage:', error);
            return false;
        }
    }

    /**
     * Store multiple values at once
     * @param {Object} data - Key-value pairs
     */
    setMany(data) {
        for (const [key, value] of Object.entries(data)) {
            this.set(key, value);
        }
    }

    /**
     * Retrieve multiple values at once
     * @param {string[]} keys - Array of keys
     * @returns {Object} Key-value pairs
     */
    getMany(keys) {
        const result = {};
        for (const key of keys) {
            result[key] = this.get(key);
        }
        return result;
    }
}

// Export singleton instance
module.exports = { secureStorage: new SecureStorage() };
