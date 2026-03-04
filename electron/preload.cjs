const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Window management
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  maximizeWindow: () => ipcRenderer.invoke('maximize-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),

  // Gateway / Omniclaw
  gatewayGetInfo: () => ipcRenderer.invoke('gateway-get-info'),
  gatewayGetToken: () => ipcRenderer.invoke('gateway-get-token'),

  // Skills
  skillsList: () => ipcRenderer.invoke('skills-list'),
  skillsExecute: (skillName, toolName, args) =>
    ipcRenderer.invoke('skills-execute', skillName, toolName, args),

  // Security
  securityAudit: () => ipcRenderer.invoke('security-audit'),
  securityGetConfig: () => ipcRenderer.invoke('security-get-config'),

  // File System - Directory permissions
  fsAllowDirectory: () => ipcRenderer.invoke('fs-allow-directory'),
  fsGetAllowedDirectories: () => ipcRenderer.invoke('fs-get-allowed-directories'),
  fsRemoveAllowedDirectory: (dirPath) => ipcRenderer.invoke('fs-remove-allowed-directory', dirPath),
  fsGetDeniedDirectories: () => ipcRenderer.invoke('fs-get-denied-directories'),
  fsCheckPath: (filePath) => ipcRenderer.invoke('fs-check-path', filePath),

  // File System - Basic operations
  fsReadFile: (filePath) => ipcRenderer.invoke('fs-read-file', filePath),
  fsWriteFile: (filePath, content) => ipcRenderer.invoke('fs-write-file', filePath, content),
  fsReadDirectory: (dirPath) => ipcRenderer.invoke('fs-read-directory', dirPath),
  fsExists: (filePath) => ipcRenderer.invoke('fs-exists', filePath),
  fsGetInfo: (filePath) => ipcRenderer.invoke('fs-get-info', filePath),
  fsWatch: async (filePath, callback) => {
    // Set up listener for watch events
    const listener = (_event, data) => {
      if (data.filePath === filePath) {
        callback(data.eventType);
      }
    };
    ipcRenderer.on('fs-watch-event', listener);

    // Start watching
    await ipcRenderer.invoke('fs-watch', filePath);

    // Return cleanup function
    return () => {
      ipcRenderer.removeListener('fs-watch-event', listener);
      ipcRenderer.send('fs-unwatch', filePath);
    };
  },

  // File System - Modify operations
  fsCreateDirectory: (dirPath) => ipcRenderer.invoke('fs-create-directory', dirPath),
  fsDelete: (filePath) => ipcRenderer.invoke('fs-delete', filePath),
  fsRename: (oldPath, newPath) => ipcRenderer.invoke('fs-rename', oldPath, newPath),

  // File System - Advanced operations
  fsSearch: (dirPath, pattern, maxResults) =>
    ipcRenderer.invoke('fs-search', dirPath, pattern, maxResults),
  fsShowInFolder: (filePath) => ipcRenderer.invoke('fs-show-in-folder', filePath),

  // AI Browser
  browserLaunch: (options) => ipcRenderer.invoke('browser-launch', options),
  browserClose: () => ipcRenderer.invoke('browser-close'),
  browserNavigate: (url) => ipcRenderer.invoke('browser-navigate', url),
  browserGetState: () => ipcRenderer.invoke('browser-get-state'),
  browserClick: (elementId) => ipcRenderer.invoke('browser-click', elementId),
  browserType: (elementId, text, submit) => ipcRenderer.invoke('browser-type', elementId, text, submit),
  browserScroll: (direction) => ipcRenderer.invoke('browser-scroll', direction),
  browserRunScript: (script) => ipcRenderer.invoke('browser-run-script', script),
  browserExtract: () => ipcRenderer.invoke('browser-extract'),
  browserScreenshot: () => ipcRenderer.invoke('browser-screenshot'),

  // CLI Integration
  cliSpawn: (config) =>
    ipcRenderer.invoke('cli-spawn', config),
  cliSend: (config) =>
    ipcRenderer.invoke('cli-send', config),
  cliGetOutput: (id) => ipcRenderer.invoke('cli-get-output', id),
  cliKill: (id) => ipcRenderer.invoke('cli-kill', id),
  cliList: () => ipcRenderer.invoke('cli-list'),
  cliCheckCommand: (command) => ipcRenderer.invoke('cli-check-command', command),

  // Computer Use
  computerMouseMove: (x, y) => ipcRenderer.invoke('computer:mouseMove', x, y),
  computerMouseClick: (params) => ipcRenderer.invoke('computer:mouseClick', params),
  computerKeyboardType: (params) => ipcRenderer.invoke('computer:keyboardType', params),
  computerScreenCapture: () => ipcRenderer.invoke('computer:screenCapture'),
  computerGetPCState: () => ipcRenderer.invoke('computer:getPCState'),

  // CLI event listeners
  onCliOutput: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('cli-output', listener);
    return () => ipcRenderer.removeListener('cli-output', listener);
  },
  onCliExit: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('cli-exit', listener);
    return () => ipcRenderer.removeListener('cli-exit', listener);
  },
  onCliError: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('cli-error', listener);
    return () => ipcRenderer.removeListener('cli-error', listener);
  },

  // Document Parsing
  documentParse: (filePath, fileType, options) =>
    ipcRenderer.invoke('document-parse', filePath, fileType, options),
  fsReadFileBinary: (filePath) =>
    ipcRenderer.invoke('fs-read-file-binary', filePath),

  // MCP (Model Context Protocol)
  mcpSpawn: (config) => ipcRenderer.invoke('mcp-spawn', config),
  mcpSendAndReceive: (processId, message, timeout) =>
    ipcRenderer.invoke('mcp-send-and-receive', processId, message, timeout),
  mcpSend: (processId, message) =>
    ipcRenderer.invoke('mcp-send', processId, message),
  mcpKill: (processId) => ipcRenderer.invoke('mcp-kill', processId),

  // WhatsApp
  whatsappConnect: (config) => ipcRenderer.invoke('whatsapp-connect', config),
  whatsappDisconnect: () => ipcRenderer.invoke('whatsapp-disconnect'),
  whatsappLogout: (config) => ipcRenderer.invoke('whatsapp-logout', config),
  whatsappSend: (to, text) => ipcRenderer.invoke('whatsapp-send', to, text),
  whatsappSendMedia: (to, filePath, options) => ipcRenderer.invoke('whatsapp-send-media', to, filePath, options),
  whatsappStatus: () => ipcRenderer.invoke('whatsapp-status'),
  whatsappCheckNumber: (phoneNumber) => ipcRenderer.invoke('whatsapp-check-number', phoneNumber),
  whatsappGetChats: () => ipcRenderer.invoke('whatsapp-get-chats'),
  onWhatsappQr: (callback) => {
    const listener = (_event, qr) => callback(qr);
    ipcRenderer.on('whatsapp-qr', listener);
    return () => ipcRenderer.removeListener('whatsapp-qr', listener);
  },
  onWhatsappConnected: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('whatsapp-connected', listener);
    return () => ipcRenderer.removeListener('whatsapp-connected', listener);
  },
  onWhatsappMessage: (callback) => {
    const listener = (_event, msg) => callback(msg);
    ipcRenderer.on('whatsapp-message', listener);
    return () => ipcRenderer.removeListener('whatsapp-message', listener);
  },
  onWhatsappStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('whatsapp-status', listener);
    return () => ipcRenderer.removeListener('whatsapp-status', listener);
  },
  onWhatsappError: (callback) => {
    const listener = (_event, error) => callback(error);
    ipcRenderer.on('whatsapp-error', listener);
    return () => ipcRenderer.removeListener('whatsapp-error', listener);
  },
  onWhatsappPairingCode: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('whatsapp-pairing-code', listener);
    return () => ipcRenderer.removeListener('whatsapp-pairing-code', listener);
  },

  // ─── Shell Executor ────────────────────────────────────────────────────
  shellExec: (options) => ipcRenderer.invoke('shell-exec', options),

  // ─── Process Manager ───────────────────────────────────────────────────
  processSpawn: (options) => ipcRenderer.invoke('process-spawn', options),
  processPoll: (processId) => ipcRenderer.invoke('process-poll', processId),
  processLog: (processId, offset, limit) =>
    ipcRenderer.invoke('process-log', processId, offset, limit),
  processWrite: (processId, data) =>
    ipcRenderer.invoke('process-write', processId, data),
  processKill: (processId, signal) =>
    ipcRenderer.invoke('process-kill', processId, signal),
  processList: () => ipcRenderer.invoke('process-list'),

  // Process event listeners
  onProcessOutput: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('process-output', listener);
    return () => ipcRenderer.removeListener('process-output', listener);
  },
  onProcessExit: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('process-exit', listener);
    return () => ipcRenderer.removeListener('process-exit', listener);
  },

  // Secure Storage for API Keys
  secureStorageSet: (key, value) => ipcRenderer.invoke('secure-storage-set', key, value),
  secureStorageGet: (key) => ipcRenderer.invoke('secure-storage-get', key),
  secureStorageDelete: (key) => ipcRenderer.invoke('secure-storage-delete', key),
  secureStorageHas: (key) => ipcRenderer.invoke('secure-storage-has', key),
  secureStorageIsAvailable: () => ipcRenderer.invoke('secure-storage-is-available'),

  // Email IMAP/SMTP
  emailImapConnect: (config) => ipcRenderer.invoke('email-imap-connect', config),
  emailImapDisconnect: (email) => ipcRenderer.invoke('email-imap-disconnect', email),
  emailImapStatus: (email) => ipcRenderer.invoke('email-imap-status', email),
  emailSmtpSend: (config) => ipcRenderer.invoke('email-smtp-send', config),
  emailGetFolders: (email) => ipcRenderer.invoke('email-get-folders', email),
  emailGetMessageCount: (email, folder) => ipcRenderer.invoke('email-get-message-count', email, folder),
  onEmailMessage: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('email:message', listener);
    return () => ipcRenderer.removeListener('email:message', listener);
  },

  // NPM Packages
  getNpmPackages: () => ipcRenderer.invoke('get-npm-packages'),

  // QR Code Generation
  generateQRCode: (data, options) => ipcRenderer.invoke('generate-qr-code', data, options),

  // Image Storage
  imageStore: {
    store: (options) => ipcRenderer.invoke('image-store', 'store', options),
    get: (id) => ipcRenderer.invoke('image-store', 'get', id),
    query: (query) => ipcRenderer.invoke('image-store', 'query', query),
    update: (id, updates) => ipcRenderer.invoke('image-store', 'update', id, updates),
    delete: (id) => ipcRenderer.invoke('image-store', 'delete', id),
    stats: () => ipcRenderer.invoke('image-store', 'stats'),
    clear: () => ipcRenderer.invoke('image-store', 'clear'),
    export: () => ipcRenderer.invoke('image-store', 'export'),
    import: (jsonData) => ipcRenderer.invoke('image-store', 'import', jsonData),
  },
  imageStoreScreenshot: (base64Data, options) =>
    ipcRenderer.invoke('image-store-screenshot', base64Data, options),
  imageStoreRecent: (limit) => ipcRenderer.invoke('image-store-recent', limit),

  // Attachment Storage
  attachmentStore: {
    store: (attachment, messageId) => ipcRenderer.invoke('attachment-store', 'store', attachment, messageId),
    get: (id) => ipcRenderer.invoke('attachment-store', 'get', id),
    getContent: (id) => ipcRenderer.invoke('attachment-store', 'getContent', id),
    delete: (id) => ipcRenderer.invoke('attachment-store', 'delete', id),
    getMessageAttachments: (messageId) => ipcRenderer.invoke('attachment-store', 'getMessageAttachments', messageId),
    list: (options) => ipcRenderer.invoke('attachment-store', 'list', options),
    stats: () => ipcRenderer.invoke('attachment-store', 'stats'),
    cleanup: (daysToKeep) => ipcRenderer.invoke('attachment-store', 'cleanup', daysToKeep),
    export: () => ipcRenderer.invoke('attachment-store', 'export'),
    import: (jsonData) => ipcRenderer.invoke('attachment-store', 'import', jsonData),
  },
  attachmentUpload: (fileData) => ipcRenderer.invoke('attachment-upload', fileData),
  attachmentReadBinary: (filePath) => ipcRenderer.invoke('attachment-read-binary', filePath),

  // Auto Updater
  updaterCheck: () => ipcRenderer.invoke('updater:check'),
  updaterGetVersion: () => ipcRenderer.invoke('updater:getVersion'),
  updaterGetStatus: () => ipcRenderer.invoke('updater:getStatus'),
  updaterInstall: () => ipcRenderer.invoke('updater:install'),
  onUpdateChecking: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('update-checking', listener);
    return () => ipcRenderer.removeListener('update-checking', listener);
  },
  onUpdateAvailable: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('update-available', listener);
    return () => ipcRenderer.removeListener('update-available', listener);
  },
  onUpdateDownloading: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('update-downloading', listener);
    return () => ipcRenderer.removeListener('update-downloading', listener);
  },
  onUpdateProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('update-progress', listener);
    return () => ipcRenderer.removeListener('update-progress', listener);
  },
  onUpdateDownloaded: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('update-downloaded', listener);
    return () => ipcRenderer.removeListener('update-downloaded', listener);
  },
  onUpdateError: (callback) => {
    const listener = (_event, error) => callback(error);
    ipcRenderer.on('update-error', listener);
    return () => ipcRenderer.removeListener('update-error', listener);
  },
});
