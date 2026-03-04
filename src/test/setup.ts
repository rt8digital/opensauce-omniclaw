import { vi, afterEach } from 'vitest';

// Setup global mocks
Object.defineProperty(window, 'electronAPI', {
    value: {
        // Window management
        getAppVersion: vi.fn().mockResolvedValue('1.0.0'),
        minimizeWindow: vi.fn(),
        maximizeWindow: vi.fn(),
        closeWindow: vi.fn(),

        // Gateway
        gatewayGetInfo: vi.fn().mockResolvedValue({ url: 'ws://localhost:18789', token: 'test-token' }),
        gatewayGetToken: vi.fn().mockResolvedValue('test-token'),

        // Skills
        skillsList: vi.fn().mockResolvedValue([]),
        skillsExecute: vi.fn().mockResolvedValue({ success: true }),

        // Security
        securityAudit: vi.fn().mockResolvedValue({ passed: true }),
        securityGetConfig: vi.fn().mockResolvedValue({}),

        // File System
        fsReadFile: vi.fn(),
        fsWriteFile: vi.fn(),
        fsExists: vi.fn().mockResolvedValue(false),
        fsGetInfo: vi.fn(),
        fsCreateDirectory: vi.fn(),
        fsDelete: vi.fn(),
        fsRename: vi.fn(),

        // Secure Storage
        secureStorageSet: vi.fn().mockResolvedValue(true),
        secureStorageGet: vi.fn().mockResolvedValue(null),
        secureStorageDelete: vi.fn().mockResolvedValue(true),
        secureStorageHas: vi.fn().mockResolvedValue(false),
        secureStorageIsAvailable: vi.fn().mockResolvedValue(true),

        // Updater
        updaterCheck: vi.fn().mockResolvedValue({ checked: true }),
        updaterGetVersion: vi.fn().mockResolvedValue('1.0.0'),
        updaterGetStatus: vi.fn().mockResolvedValue({ version: '1.0.0', isUpdateDownloaded: false }),
        updaterInstall: vi.fn().mockResolvedValue({ success: true }),
    },
    writable: true,
});

// Cleanup after each test
afterEach(() => {
    vi.clearAllMocks();
});
