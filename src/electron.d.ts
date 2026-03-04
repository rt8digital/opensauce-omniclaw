// Global Electron API types for Omniclaw

interface ElectronAPI {
    // Window management
    getAppVersion: () => Promise<string>;
    minimizeWindow: () => Promise<void>;
    maximizeWindow: () => Promise<void>;
    closeWindow: () => Promise<void>;

    // Gateway / Omniclaw
    gatewayGetInfo: () => Promise<{ url: string; token: string; running: boolean }>;
    gatewayGetToken: () => Promise<string>;

    // Skills
    skillsList: () => Promise<Array<{
        name: string;
        version: string;
        description: string;
        tools: string[];
        enabled: boolean;
    }>>;
    skillsExecute: (skillName: string, toolName: string, args: any) => Promise<any>;

    // Security
    securityAudit: () => Promise<{
        passed: boolean;
        timestamp: number;
        checks: any[];
        warnings: any[];
        errors: any[];
        recommendations: string[];
    }>;
    securityGetConfig: () => Promise<any>;

    // File System
    fsAllowDirectory: () => Promise<{ success: boolean; path?: string; error?: string }>;
    fsGetAllowedDirectories: () => Promise<string[]>;
    fsRemoveAllowedDirectory: (dirPath: string) => Promise<{ success: boolean }>;
    fsGetDeniedDirectories: () => Promise<string[]>;
    fsCheckPath: (filePath: string) => Promise<{ allowed: boolean; error?: string }>;
    fsReadFile: (filePath: string) => Promise<{ success: boolean; content?: string; stats?: any; error?: string }>;
    fsWriteFile: (filePath: string, content: string) => Promise<{ success: boolean; message?: string; error?: string }>;
    fsReadDirectory: (dirPath: string) => Promise<{ success: boolean; items?: any[]; error?: string }>;
    fsExists: (filePath: string) => Promise<{ exists: boolean; error: string | null }>;
    fsGetInfo: (filePath: string) => Promise<{ success: boolean; stats?: any; error?: string }>;
    fsCreateDirectory: (dirPath: string) => Promise<{ success: boolean; message?: string; error?: string }>;
    fsDelete: (filePath: string) => Promise<{ success: boolean; message?: string; error?: string }>;
    fsRename: (oldPath: string, newPath: string) => Promise<{ success: boolean; message?: string; error?: string }>;
    fsSearch: (dirPath: string, pattern: string, maxResults?: number) => Promise<{ success: boolean; results?: any[]; error?: string }>;
    fsShowInFolder: (filePath: string) => Promise<{ success: boolean; error?: string }>;
    fsWatch: (filePath: string, callback: (eventType: string) => void) => Promise<() => void>;
    fsReadFileBinary: (filePath: string) => Promise<{ success: boolean; buffer?: string; size?: number; error?: string }>;

    // CLI Integration
    cliSpawn: (config: any) => Promise<any>;
    cliSend: (config: any) => Promise<any>;
    cliGetOutput: (id: string) => Promise<any>;
    cliKill: (id: string) => Promise<any>;
    cliList: () => Promise<any>;
    cliCheckCommand: (command: string) => Promise<any>;
    onCliOutput: (callback: (data: any) => void) => () => void;
    onCliExit: (callback: (data: any) => void) => () => void;
    onCliError: (callback: (data: any) => void) => () => void;

    // Shell Executor
    shellExec: (options: {
        command: string;
        args?: string[];
        cwd?: string;
        env?: Record<string, string>;
        timeoutMs?: number;
        shell?: boolean;
    }) => Promise<{
        success: boolean;
        result?: {
            stdout: string;
            stderr: string;
            exitCode: number | null;
            signal: string | null;
            timedOut: boolean;
            durationMs: number;
        };
        error?: string;
    }>;

    // Process Manager
    processSpawn: (options: {
        command: string;
        cwd?: string;
        env?: Record<string, string>;
        timeoutMs?: number;
        noOutputTimeoutMs?: number;
        label?: string;
    }) => Promise<{ success: boolean; processId?: string; pid?: number; error?: string }>;
    processPoll: (processId: string) => Promise<any>;
    processLog: (processId: string, offset?: number, limit?: number) => Promise<any>;
    processWrite: (processId: string, data: string) => Promise<any>;
    processKill: (processId: string, signal?: string) => Promise<any>;
    processList: () => Promise<any>;
    onProcessOutput: (callback: (data: any) => void) => () => void;
    onProcessExit: (callback: (data: any) => void) => () => void;

    // Browser controls
    browserLaunch: (options: any) => Promise<{ success: boolean; message?: string; error?: string }>;
    browserClose: () => Promise<{ success: boolean; error?: string }>;
    browserNavigate: (url: string) => Promise<{ success: boolean; url?: string; error?: string }>;
    browserGetState: () => Promise<{ success: boolean; state?: any; error?: string }>;
    browserClick: (elementId: string) => Promise<{ success: boolean; error?: string }>;
    browserType: (elementId: string, text: string, submit: boolean) => Promise<{ success: boolean; error?: string }>;
    browserScroll: (direction: 'up' | 'down' | 'top' | 'bottom') => Promise<{ success: boolean; error?: string }>;
    browserRunScript: (script: string) => Promise<{ success: boolean; data?: any; error?: string }>;
    browserExtract: () => Promise<{ success: boolean; text?: string; error?: string }>;
    browserScreenshot: () => Promise<{ success: boolean; data?: string; error?: string }>;

    // Computer Use / Control
    computerMouseMove: (x: number, y: number) => Promise<{ success: boolean; error?: string }>;
    computerMouseClick: (params: { button?: 'left' | 'right' | 'middle' }) => Promise<{ success: boolean; error?: string }>;
    computerKeyboardType: (params: { text: string }) => Promise<{ success: boolean; error?: string }>;
    computerScreenCapture: () => Promise<{ success: boolean; data?: string; error?: string }>;
    computerGetPCState: () => Promise<{ success: boolean; result?: any; error?: string }>;

    // WhatsApp integration
    whatsappConnect: (options: any) => Promise<{ success: boolean; error?: string }>;
    whatsappDisconnect: () => Promise<{ success: boolean; error?: string }>;
    whatsappLogout: (config: any) => Promise<{ success: boolean; error?: string }>;
    whatsappSend: (to: string, text: string) => Promise<{ success: boolean; error?: string }>;
    whatsappSendMedia: (
        to: string,
        filePath: string,
        options?: { caption?: string; filename?: string; mimetype?: string }
    ) => Promise<{ success: boolean; error?: string; messageId?: string; timestamp?: number }>;
    whatsappStatus: () => Promise<any>;
    whatsappCheckNumber: (phoneNumber: string) => Promise<any>;
    whatsappGetChats: () => Promise<any>;
    onWhatsappQr: (callback: (qr: string) => void) => () => void;
    onWhatsappConnected: (callback: () => void) => () => void;
    onWhatsappMessage: (callback: (msg: any) => void) => () => void;
    onWhatsappStatus: (callback: (status: any) => void) => () => void;
    onWhatsappError: (callback: (error: any) => void) => () => void;
    onWhatsappPairingCode: (callback: (data: any) => void) => () => void;

    // NPM Packages
    getNpmPackages: () => Promise<{ success: boolean; packages?: Record<string, { version: string; path: string }> }>;

    // Document Parsing
    documentParse: (filePath: string, fileType: string, options?: any) => Promise<{ success: boolean; document?: any; error?: string }>;

    // Secure Storage
    secureStorageSet: (key: string, value: string) => Promise<boolean>;
    secureStorageGet: (key: string) => Promise<string | null>;
    secureStorageDelete: (key: string) => Promise<boolean>;
    secureStorageHas: (key: string) => Promise<boolean>;
    secureStorageIsAvailable: () => Promise<boolean>;

    // Image Store
    imageStore: {
        store: (options: any) => Promise<any>;
        get: (id: string) => Promise<any>;
        query: (query: any) => Promise<any>;
        update: (id: string, updates: any) => Promise<any>;
        delete: (id: string) => Promise<any>;
        stats: () => Promise<any>;
        clear: () => Promise<any>;
        export: () => Promise<any>;
        import: (jsonData: string) => Promise<any>;
    };
    imageStoreScreenshot: (base64Data: string, options?: any) => Promise<any>;
    imageStoreRecent: (limit: number) => Promise<any>;

    // Attachment Store
    attachmentStore: {
        store: (attachment: any, messageId?: string) => Promise<any>;
        get: (id: string) => Promise<any>;
        getContent: (id: string) => Promise<any>;
        delete: (id: string) => Promise<any>;
        getMessageAttachments: (messageId: string) => Promise<any>;
        list: (options?: any) => Promise<any>;
        stats: () => Promise<any>;
        cleanup: (daysToKeep: number) => Promise<any>;
        export: () => Promise<any>;
        import: (jsonData: string) => Promise<any>;
    };
    attachmentUpload: (fileData: any) => Promise<any>;
    attachmentReadBinary: (filePath: string) => Promise<any>;
}

interface Window {
    electronAPI: ElectronAPI;
}
