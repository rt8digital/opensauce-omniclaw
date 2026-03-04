/**
 * Secure Storage Service
 * Uses Electron's safeStorage for encrypting sensitive data (API keys, tokens)
 * Falls back to localStorage in browser environments
 */

import { storage } from './storage';

const SECURE_KEY_PREFIX = 'secure_';

interface SecureStorageAPI {
    secureStorageSet: (key: string, value: string) => Promise<{ success: boolean }>;
    secureStorageGet: (key: string) => Promise<{ success: boolean; value: string | null }>;
    secureStorageDelete: (key: string) => Promise<{ success: boolean }>;
    secureStorageHas: (key: string) => Promise<{ success: boolean; exists: boolean }>;
    secureStorageIsAvailable: () => Promise<{ available: boolean }>;
}

export class SecureStorageService {
    private electronAPI: SecureStorageAPI | null = null;
    private isAvailable: boolean = false;
    private checked: boolean = false;

    constructor() {
        if (typeof window !== 'undefined' && (window as any).electronAPI) {
            this.electronAPI = (window as any).electronAPI as SecureStorageAPI;
        }
    }

    /**
     * Check if secure storage is available
     */
    async isEncryptionAvailable(): Promise<boolean> {
        if (this.checked) {
            return this.isAvailable;
        }

        if (!this.electronAPI) {
            this.isAvailable = false;
            this.checked = true;
            return false;
        }

        try {
            const result = await this.electronAPI.secureStorageIsAvailable();
            this.isAvailable = result.available;
            this.checked = true;
            return this.isAvailable;
        } catch {
            this.isAvailable = false;
            this.checked = true;
            return false;
        }
    }

    /**
     * Store a secure value
     * @param key - Storage key
     * @param value - Value to store
     */
    async set(key: string, value: string): Promise<boolean> {
        // Try secure storage first
        if (await this.isEncryptionAvailable()) {
            try {
                const secureKey = `${SECURE_KEY_PREFIX}${key}`;
                const result = await this.electronAPI!.secureStorageSet(secureKey, value);
                if (result.success) {
                    // Also store a flag in localStorage to indicate secure storage is used
                    localStorage.setItem(`__uses_secure_${key}`, 'true');
                    return true;
                }
            } catch (error) {
                console.warn('[SecureStorage] Failed to use secure storage, falling back:', error);
            }
        }

        // Fallback to regular storage
        try {
            storage.saveSettings({ ...storage.getSettings(), [key]: value } as any);
            localStorage.setItem(`__uses_secure_${key}`, 'false');
            return true;
        } catch (error) {
            console.error('[SecureStorage] Storage failed:', error);
            return false;
        }
    }

    /**
     * Retrieve a secure value
     * @param key - Storage key
     */
    async get(key: string): Promise<string | null> {
        const usesSecure = localStorage.getItem(`__uses_secure_${key}`);
        const secureKey = `${SECURE_KEY_PREFIX}${key}`;

        // Try secure storage if it was used before or if we don't know
        if ((usesSecure === 'true' || usesSecure === null) && this.electronAPI) {
            try {
                const result = await this.electronAPI.secureStorageGet(secureKey);
                if (result.success && result.value) {
                    return result.value;
                }
            } catch (error) {
                console.warn('[SecureStorage] Failed to get from secure storage:', error);
            }
        }

        // Fallback to localStorage
        const settings = storage.getSettings();
        return (settings as any)[key] || localStorage.getItem(key);
    }

    /**
     * Delete a secure value
     * @param key - Storage key
     */
    async delete(key: string): Promise<boolean> {
        const secureKey = `${SECURE_KEY_PREFIX}${key}`;
        let success = false;

        // Try to delete from secure storage
        if (this.electronAPI) {
            try {
                const result = await this.electronAPI.secureStorageDelete(secureKey);
                success = result.success;
            } catch (error) {
                console.warn('[SecureStorage] Failed to delete from secure storage:', error);
            }
        }

        // Also clean up localStorage
        localStorage.removeItem(`__uses_secure_${key}`);
        localStorage.removeItem(key);

        return success;
    }

    /**
     * Check if a key exists
     * @param key - Storage key
     */
    async has(key: string): Promise<boolean> {
        const secureKey = `${SECURE_KEY_PREFIX}${key}`;

        if (this.electronAPI) {
            try {
                const result = await this.electronAPI.secureStorageHas(secureKey);
                if (result.success && result.exists) {
                    return true;
                }
            } catch (error) {
                console.warn('[SecureStorage] Failed to check secure storage:', error);
            }
        }

        return localStorage.getItem(key) !== null;
    }

    /**
     * Store an API key securely
     * @param provider - Provider name (e.g., 'google', 'openai')
     * @param apiKey - The API key
     */
    async storeApiKey(provider: string, apiKey: string): Promise<boolean> {
        return this.set(`apikey_${provider}`, apiKey);
    }

    /**
     * Get an API key
     * @param provider - Provider name
     */
    async getApiKey(provider: string): Promise<string | null> {
        return this.get(`apikey_${provider}`);
    }

    /**
     * Migrate existing API keys from localStorage to secure storage
     */
    async migrateExistingKeys(): Promise<void> {
        if (!(await this.isEncryptionAvailable())) {
            console.log('[SecureStorage] Encryption not available, skipping migration');
            return;
        }

        const settings = storage.getSettings();
        const providers = ['google', 'openai', 'anthropic', 'openrouter', 'alibaba'];

        for (const provider of providers) {
            const key = `apikey_${provider}`;
            const existingValue = (settings as any)[key] || localStorage.getItem(key);

            if (existingValue) {
                console.log(`[SecureStorage] Migrating ${provider} API key to secure storage...`);
                const success = await this.set(key, existingValue);
                if (success) {
                    // Remove from old location
                    delete (settings as any)[key];
                    localStorage.removeItem(key);
                    console.log(`[SecureStorage] Migrated ${provider} API key successfully`);
                }
            }
        }
    }
}

// Export singleton
export const secureStorageService = new SecureStorageService();
