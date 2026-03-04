const electron = require('electron');
require('tsx/cjs');
const nodePath = require('path');
const fsSync = require('fs');
const { urlToHttpOptions } = require('url');

const logFile = nodePath.join(process.cwd(), 'omniclaw_debug.log');
function debugLog(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  console.log(msg);
  fsSync.appendFileSync(logFile, line);
}

debugLog('--- Main process starting ---');
debugLog(`Working directory: ${process.cwd()}`);
debugLog(`__dirname: ${__dirname}`);

if (!electron || !electron.app) {
  console.error('Failed to load Electron module via standard require');
  process.exit(1);
}

const { app, BrowserWindow, ipcMain, dialog, shell } = electron;

const url = require('url');
const fs = require('fs/promises');
const { spawn, exec, execSync } = require('child_process');
const util = require('util');
const execAsync = util.promisify(exec);

// Import Omniclaw services (CommonJS modules)
let gateway = null;
let skillRegistry = null;
let securityManager = null;

async function loadOmniclawServices() {
  if (!gateway) {
    try {
      const { pathToFileURL } = require('url');
      const gatewayPath = pathToFileURL(nodePath.join(__dirname, '../src/services/gateway/server.ts')).href;
      debugLog(`Loading gateway from: ${gatewayPath}`);
      const gatewayModule = await import(gatewayPath);
      gateway = gatewayModule.gateway;

      const skillsPath = pathToFileURL(nodePath.join(__dirname, '../src/services/skills/registry.ts')).href;
      debugLog(`Loading skills from: ${skillsPath}`);
      const skillsModule = await import(skillsPath);
      skillRegistry = skillsModule.skillRegistry;

      const securityPath = pathToFileURL(nodePath.join(__dirname, '../src/services/security/manager.ts')).href;
      debugLog(`Loading security from: ${securityPath}`);
      const securityModule = await import(securityPath);
      securityManager = securityModule.securityManager;

      debugLog('Omniclaw services loaded successfully');
    } catch (error) {
      debugLog(`[Electron] Failed to load Omniclaw services: ${error.stack || error}`);
    }
  }
}

// WebPreferences configuration
const webPreferences = {
  nodeIntegration: false,
  contextIsolation: true,
  preload: nodePath.join(__dirname, 'preload.cjs'),
};

let mainWindow = null;
let aiBrowserWindow = null;
let gatewayStarted = false;

// Store allowed directories for security
const allowedDirectories = new Set();

// Default working directory for CLI operations
const DEFAULT_WORKING_DIR = 'C:\\Users\\Ilyas Shamoon\\Desktop\\Omniclaw';

// Add default working directory to allowed list
allowedDirectories.add(DEFAULT_WORKING_DIR);

// Denied directories - NEVER allow access to these
const deniedDirectories = [
  // Protect the omniclaw development folder
  nodePath.resolve('e:/Code/Code/omniclaw'),
  nodePath.resolve('e:/Code/Code/omniclaw/v1'),
  nodePath.resolve(process.cwd()), // Current working directory
  // System directories
  'C:\\Windows',
  'C:\\Program Files',
  'C:\\Program Files (x86)',
  '/etc',
  '/usr/bin',
  '/bin',
  '/sbin',
  '/system',
  '/proc',
];

// Store active CLI processes
const cliProcesses = new Map();
const cliDeadProcesses = new Map(); // Store buffers for processes that exited (for one-shot tools)
const cliDeadTimeout = 5 * 60 * 1000; // Keep dead process history for 5 minutes

function createWindow() {
  // Create the browser window
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences,
    icon: nodePath.join(__dirname, 'logo.png'),
  });

  // Load the Vite dev server in development, or the built app in production
  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    const devUrl = 'http://localhost:3000';
    console.log(`[Electron] Development mode detected. Loading ${devUrl}...`);

    const loadWithRetry = (url, retryCount = 0) => {
      mainWindow.loadURL(url).catch((err) => {
        if (retryCount < 20) {
          console.log(`[Electron] Dev server not ready, retrying in 1s... (${retryCount + 1}/20)`);
          setTimeout(() => loadWithRetry(url, retryCount + 1), 1000);
        } else {
          console.error('[Electron] Failed to connect to dev server after 20 retries:', err);
          mainWindow.loadFile(nodePath.join(__dirname, '../dist/index.html'));
        }
      });
    };

    loadWithRetry(devUrl);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL(
      url.format({
        pathname: nodePath.join(__dirname, '../dist/index.html'),
        protocol: 'file:',
        slashes: true,
      })
    );
  }

  // Handle window closed
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// This method will be called when Electron has finished initialization
app.whenReady().then(async () => {
  // Create default working directory if it doesn't exist
  try {
    if (!fsSync.existsSync(DEFAULT_WORKING_DIR)) {
      fsSync.mkdirSync(DEFAULT_WORKING_DIR, { recursive: true });
      console.log('[Electron] Created default working directory:', DEFAULT_WORKING_DIR);
    }
  } catch (error) {
    console.error('[Electron] Failed to create default working directory:', error);
  }

  // Load Omniclaw services
  await loadOmniclawServices();

  // Initialize Omniclaw services
  try {
    debugLog('[Omniclaw] Starting Gateway server...');
    if (gateway) {
      await gateway.start();
      gatewayStarted = true;
      debugLog('[Omniclaw] Gateway started on port 18789');
    } else {
      debugLog('[Omniclaw] Gateway not loaded, skipping start');
    }

    console.log('[Omniclaw] Initializing skill registry...');
    if (skillRegistry) {
      await skillRegistry.initialize();
      console.log('[Omniclaw] Skill registry initialized with', skillRegistry.listSkills().length, 'skills');
    } else {
      console.warn('[Omniclaw] Skill registry not found, skipping initialization');
    }

    console.log('[Omniclaw] Configuring security...');
    if (securityManager) {
      securityManager.updateConfig({
        dmPolicy: {},
        sandbox: {},
        audit: {},
      });
      console.log('[Omniclaw] Security configured');

      const audit = await securityManager.runAudit();
      if (!audit.passed) {
        console.warn('[Omniclaw] Security audit warnings:', audit.warnings);
      }
    } else {
      console.warn('[Omniclaw] Security manager not found, skipping configuration');
    }
  } catch (error) {
    console.error('[Omniclaw] Failed to initialize services:', error);
  }

  createWindow();

  app.on('activate', () => {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Computer Control IPC Handlers (OpenClaw Fork)
ipcMain.handle('computer:mouseMove', async (event, x, y) => {
  try {
    if (process.platform === 'win32') {
      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x}, ${y})`;
      await execAsync(`powershell -ExecutionPolicy Bypass -WindowStyle Hidden -Command "${ps}"`);
    } else {
      console.log(`[Computer] Mouse Move (Simulated non-win): ${x}, ${y}`);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('computer:mouseClick', async (event, params) => {
  try {
    if (process.platform === 'win32') {
      const buttonMap = { left: 0x02, right: 0x08, middle: 0x20 };
      const upMap = { left: 0x04, right: 0x10, middle: 0x40 };
      const down = buttonMap[params.button || 'left'];
      const up = upMap[params.button || 'left'];

      // Use Add-Type with inline C# code (no here-string to avoid syntax issues)
      const signature = `[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)] public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);`;
      const ps = `Add-Type -MemberDefinition '${signature}' -Name "MouseClick" -Namespace "Win32" -PassThru; [Win32.MouseClick]::mouse_event(${down}, 0, 0, 0, 0); [Win32.MouseClick]::mouse_event(${up}, 0, 0, 0, 0)`;
      const cmd = `powershell -ExecutionPolicy Bypass -WindowStyle Hidden -Command "${ps}"`;
      await execAsync(cmd);
    } else {
      console.log(`[Computer] Mouse Click (Simulated non-win):`, params);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('computer:keyboardType', async (event, params) => {
  try {
    if (process.platform === 'win32') {
      if (!params.text) return { success: false, error: "Text is undefined" };
      // Escape Powershell chars and SendKeys special chars
      const text = String(params.text)
        .replace(/'/g, "''")
        .replace(/([+^%~()[\]{}])/g, '{$1}'); // SendKeys escape

      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${text}')`;
      await execAsync(`powershell -ExecutionPolicy Bypass -WindowStyle Hidden -Command "${ps}"`);
    } else {
      console.log(`[Computer] Keyboard Type (Simulated non-win): ${params.text}`);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('computer:screenCapture', async (event) => {
  try {
    const { desktopCapturer, screen } = electron;
    const primaryDisplay = screen.getPrimaryDisplay();
    // Get screen sources natively
    const size = { width: primaryDisplay.bounds.width, height: primaryDisplay.bounds.height };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });

    if (sources && sources.length > 0) {
      return { success: true, data: sources[0].thumbnail.toDataURL() };
    }
    return { success: false, error: 'No screen capture source found' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('computer:getPCState', async (event) => {
  try {
    const { screen } = electron;
    const primaryDisplay = screen.getPrimaryDisplay();
    const resolution = {
      width: primaryDisplay.bounds.width,
      height: primaryDisplay.bounds.height,
      scaleFactor: primaryDisplay.scaleFactor
    };

    let activeWindows = [];
    let focusedWindow = "Unknown";

    if (process.platform === 'win32') {
      // Get all windows with titles
      const psWindowList = `Get-Process | Where-Object {$_.MainWindowTitle} | Select-Object MainWindowTitle, Name | ConvertTo-Json`;
      const winListResult = await execAsync(`powershell -ExecutionPolicy Bypass -WindowStyle Hidden -Command "${psWindowList}"`);
      if (winListResult.stdout) {
        try {
          const parsed = JSON.parse(winListResult.stdout);
          activeWindows = Array.isArray(parsed) ? parsed : [parsed];
        } catch (e) {
          console.warn('[Computer] Failed to parse window list JSON');
        }
      }

      // Get focused window
      const psFocused = `
        $signature = @'
        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
'@
        $type = Add-Type -MemberDefinition $signature -Name "Win32Utils" -Namespace "Omniclaw" -PassThru
        $hWnd = $type::GetForegroundWindow()
        $text = New-Object System.Text.StringBuilder 512
        $null = $type::GetWindowText($hWnd, $text, 512)
        $text.ToString()
      `;
      const focusedResult = await execAsync(`powershell -ExecutionPolicy Bypass -WindowStyle Hidden -Command "${psFocused.replace(/\n/g, ';')}"`);
      focusedWindow = focusedResult.stdout.trim();
    } else {
      activeWindows = [{ MainWindowTitle: "Simulation Mode", Name: "omniclaw" }];
      focusedWindow = "Omniclaw (Linux/Mac Simulation)";
    }

    return {
      success: true,
      result: {
        resolution,
        focusedWindow,
        activeWindows: activeWindows.map(w => ({ title: w.MainWindowTitle, process: w.Name })),
        timestamp: Date.now(),
        os: process.platform,
        // Text-based "OCR" fallback: simple description of the desktop based on windows
        textState: `The user is on ${process.platform}. Current focused window is "${focusedWindow}". Open applications include: ${activeWindows.map(w => w.Name).join(', ')}.`
      }
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// --- AI Browser Automation IPC Handlers ---

ipcMain.handle('browser-launch', async (event, options = {}) => {
  try {
    if (aiBrowserWindow) {
      return { success: true, message: 'Browser already running' };
    }

    aiBrowserWindow = new BrowserWindow({
      width: options.width || 1280,
      height: options.height || 800,
      show: options.headless !== true, // show by default unless headless=true
      icon: nodePath.join(__dirname, 'logo.png'),
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      }
    });

    aiBrowserWindow.on('closed', () => {
      aiBrowserWindow = null;
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-close', async () => {
  try {
    if (aiBrowserWindow) {
      aiBrowserWindow.close();
      aiBrowserWindow = null;
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-navigate', async (event, url) => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');
    await aiBrowserWindow.loadURL(url);
    return { success: true, url: aiBrowserWindow.webContents.getURL() };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-get-state', async () => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');

    // Inject script to map interactive elements
    const script = `
      (function() {
        let elements = [];
        let counter = 1;
        
        // Find visible interactive elements
        const interactiveSelectors = 'a, button, input, select, textarea, [role="button"], [role="link"], [tabindex]';
        const nodes = document.querySelectorAll(interactiveSelectors);
        
        nodes.forEach(node => {
          // Check visibility loosely
          const style = window.getComputedStyle(node);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
          const rect = node.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          
          const aiId = 'ai-el-' + counter++;
          node.setAttribute('data-ai-id', aiId);
          
          let text = node.innerText || node.value || node.getAttribute('aria-label') || node.getAttribute('alt') || '';
          text = text.trim().substring(0, 50);
          
          elements.push({
            id: aiId,
            tag: node.tagName.toLowerCase(),
            type: node.type || undefined,
            text: text,
            href: node.href || undefined,
            bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          });
        });
        
        return {
          title: document.title,
          url: window.location.href,
          elements: elements
        };
      })();
    `;

    const state = await aiBrowserWindow.webContents.executeJavaScript(script);
    return { success: true, state };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-click', async (event, elementId) => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');

    const script = `
      (function() {
        const el = document.querySelector('[data-ai-id="${elementId}"]');
        if (el) {
          el.scrollIntoView({ block: 'center' });
          el.click();
          return true;
        }
        return false;
      })();
    `;
    const clicked = await aiBrowserWindow.webContents.executeJavaScript(script);
    if (!clicked) throw new Error("Element " + elementId + " not found");
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-type', async (event, elementId, text, submit) => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');

    // We pass submit as a boolean, but stringify it for the injected script
    const submitBool = submit ? 'true' : 'false';
    const textSafe = JSON.stringify(text);

    const script = `
      (function() {
        const el = document.querySelector('[data-ai-id="${elementId}"]');
        if (el) {
          el.scrollIntoView({ block: 'center' });
          el.focus();
          el.value = ${textSafe};
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          
          if (${submitBool}) {
            if (el.form) {
              el.form.submit();
            } else {
              el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
              el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
            }
          }
          return true;
        }
        return false;
      })();
    `;
    const typed = await aiBrowserWindow.webContents.executeJavaScript(script);
    if (!typed) throw new Error("Element " + elementId + " not found");
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-extract', async () => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');
    const script = `document.body.innerText`;
    const text = await aiBrowserWindow.webContents.executeJavaScript(script);
    return { success: true, text };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-screenshot', async () => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');
    const image = await aiBrowserWindow.webContents.capturePage();
    return { success: true, data: image.toDataURL() };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-scroll', async (event, direction) => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');
    const dirMap = {
      up: 'window.scrollBy(0, -window.innerHeight / 2)',
      down: 'window.scrollBy(0, window.innerHeight / 2)',
      top: 'window.scrollTo(0, 0)',
      bottom: 'window.scrollTo(0, document.body.scrollHeight)'
    };
    const code = dirMap[direction] || dirMap['down'];
    await aiBrowserWindow.webContents.executeJavaScript(code);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('browser-run-script', async (event, scriptStr) => {
  try {
    if (!aiBrowserWindow) throw new Error('Browser not running');
    const data = await aiBrowserWindow.webContents.executeJavaScript(scriptStr);
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// IPC handlers for communication between main and renderer processes
ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

/**
 * Get Gateway connection info
 */
ipcMain.handle('gateway-get-info', () => {
  if (!gateway) {
    return {
      url: `ws://localhost:18789`,
      token: null,
      running: false,
    };
  }
  return {
    url: `ws://localhost:18789`,
    token: gateway.getAuthToken(),
    running: gatewayStarted,
  };
});

/**
 * Get Gateway auth token
 */
ipcMain.handle('gateway-get-token', () => {
  return gateway ? gateway.getAuthToken() : null;
});

/**
 * List registered skills
 */
ipcMain.handle('skills-list', () => {
  if (!skillRegistry) return [];
  return skillRegistry.listSkills().map(skill => ({
    name: skill.manifest.name,
    version: skill.manifest.version,
    description: skill.manifest.description,
    tools: Array.from(skill.tools.keys()),
    enabled: skill.enabled,
  }));
});

/**
 * Execute a skill tool
 */
ipcMain.handle('skills-execute', async (event, skillName, toolName, args) => {
  if (!skillRegistry) throw new Error('Skill registry not loaded');
  return await skillRegistry.executeTool(toolName, args);
});

/**
 * Run security audit
 */
ipcMain.handle('security-audit', async () => {
  if (!securityManager) return { passed: false, errors: ['Security manager not loaded'] };
  return await securityManager.runAudit();
});

/**
 * Get security config
 */
ipcMain.handle('security-get-config', () => {
  if (!securityManager) return null;
  return securityManager.getConfig();
});

ipcMain.handle('minimize-window', () => {
  if (mainWindow) {
    mainWindow.minimize();
  }
});

ipcMain.handle('maximize-window', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.handle('close-window', () => {
  if (mainWindow) {
    mainWindow.close();
  }
});

// File System IPC Handlers

/**
 * Show directory picker dialog and store allowed directory
 */
ipcMain.handle('fs-allow-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Select Directory to Allow Access',
  });

  if (!result.canceled && result.filePaths.length > 0) {
    const dirPath = result.filePaths[0];
    allowedDirectories.add(dirPath);
    return { success: true, path: dirPath };
  }
  return { success: false, error: 'Directory selection cancelled' };
});

/**
 * Get list of allowed directories
 */
ipcMain.handle('fs-get-allowed-directories', () => {
  return Array.from(allowedDirectories);
});

/**
 * Get denied directories (for security transparency)
 */
ipcMain.handle('fs-get-denied-directories', () => {
  return deniedDirectories;
});

/**
 * Check if a path would be allowed (without actually accessing it)
 */
ipcMain.handle('fs-check-path', (event, filePath) => {
  return isPathAllowed(filePath);
});

/**
 * Remove an allowed directory
 */
ipcMain.handle('fs-remove-allowed-directory', (event, dirPath) => {
  allowedDirectories.delete(dirPath);
  return { success: true };
});

/**
 * Check if a path is within an allowed directory
 * Also checks against denied directories for security
 */
function isPathAllowed(filePath) {
  const resolvedPath = nodePath.resolve(filePath);

  // First check if path is in denied directories
  for (const deniedDir of deniedDirectories) {
    if (resolvedPath.startsWith(deniedDir) || resolvedPath === deniedDir) {
      return {
        allowed: false,
        error: `Access denied. Path is in protected directory: ${deniedDir}`
      };
    }
  }

  // Then check if path is in allowed directories
  for (const allowedDir of allowedDirectories) {
    if (resolvedPath.startsWith(allowedDir)) {
      return { allowed: true };
    }
  }

  return {
    allowed: false,
    error: `Access denied. Directory not in allowed list. Allowed: ${Array.from(allowedDirectories).join(', ')}`
  };
}

/**
 * Read file contents
 */
ipcMain.handle('fs-read-file', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const content = await fs.readFile(filePath, 'utf-8');
    const stats = await fs.stat(filePath);

    return {
      success: true,
      content,
      stats,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Write file contents
 */
ipcMain.handle('fs-write-file', async (event, filePath, content) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    await fs.writeFile(filePath, content, 'utf-8');
    return { success: true, message: 'File written successfully' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Read directory contents
 */
ipcMain.handle('fs-read-directory', async (event, dirPath) => {
  try {
    const permission = isPathAllowed(dirPath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const items = await Promise.all(
      entries.map(async (entry) => {
        const fullPath = nodePath.join(dirPath, entry.name);
        let stats;
        try {
          stats = await fs.stat(fullPath);
        } catch {
          stats = null;
        }

        return {
          name: entry.name,
          path: fullPath,
          isDirectory: entry.isDirectory(),
          isDir: entry.isDirectory(),
          isFile: entry.isFile(),
          isSymlink: entry.isSymbolicLink(),
          size: stats?.size || 0,
          modified: stats?.mtime || null,
        };
      })
    );

    return { success: true, items };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Check if file/directory exists
 */
ipcMain.handle('fs-exists', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { exists: false, error: permission.error };
    }

    const exists = await fs.access(filePath).then(() => true).catch(() => false);
    return { exists, error: null };
  } catch (error) {
    return { exists: false, error: error.message };
  }
});

/**
 * Watch file for changes
 * Returns a cleanup function that can be called to stop watching
 */
const fileWatchers = new Map();
ipcMain.handle('fs-watch', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const watchKey = `${event.sender.id}-${filePath}`;

    // Clean up existing watcher
    if (fileWatchers.has(watchKey)) {
      fileWatchers.get(watchKey).close();
      fileWatchers.delete(watchKey);
    }

    // Create new watcher
    const watcher = fsSync.watch(filePath, (eventType) => {
      event.sender.send('fs-watch-event', { filePath, eventType });
    });

    fileWatchers.set(watchKey, watcher);

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Clean up watchers when window closes
ipcMain.on('fs-unwatch', (event, filePath) => {
  const watchKey = `${event.sender.id}-${filePath}`;
  if (fileWatchers.has(watchKey)) {
    fileWatchers.get(watchKey).close();
    fileWatchers.delete(watchKey);
  }
});

/**
 * Create directory
 */
ipcMain.handle('fs-create-directory', async (event, dirPath) => {
  try {
    const permission = isPathAllowed(dirPath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    await fs.mkdir(dirPath, { recursive: true });
    return { success: true, message: 'Directory created' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Delete file or directory
 */
ipcMain.handle('fs-delete', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const stats = await fs.stat(filePath);
    if (stats.isDirectory()) {
      await fs.rm(filePath, { recursive: true, force: true });
    } else {
      await fs.unlink(filePath);
    }

    return { success: true, message: 'Deleted successfully' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Rename/move file or directory
 */
ipcMain.handle('fs-rename', async (event, oldPath, newPath) => {
  try {
    const oldPermission = isPathAllowed(oldPath);
    const newPermission = isPathAllowed(newPath);

    if (!oldPermission.allowed || !newPermission.allowed) {
      return { success: false, error: 'Access denied for source or destination path' };
    }

    await fs.rename(oldPath, newPath);
    return { success: true, message: 'Renamed successfully' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Search files by pattern
 */
ipcMain.handle('fs-search', async (event, dirPath, pattern, maxResults = 50) => {
  try {
    const permission = isPathAllowed(dirPath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const results = [];
    const regex = new RegExp(pattern, 'i');

    async function searchDir(currentPath) {
      if (results.length >= maxResults) return;

      const entries = await fs.readdir(currentPath, { withFileTypes: true });

      for (const entry of entries) {
        if (results.length >= maxResults) break;

        const fullPath = nodePath.join(currentPath, entry.name);

        // Check permission for nested paths
        if (!isPathAllowed(fullPath).allowed) continue;

        if (entry.isFile() && regex.test(entry.name)) {
          try {
            const stats = await fs.stat(fullPath);
            results.push({
              path: fullPath,
              name: entry.name,
              isFile: true,
              size: stats.size,
            });
          } catch {
            // Skip files we can't stat
          }
        } else if (entry.isDirectory() && !entry.name.startsWith('.')) {
          await searchDir(fullPath);
        }
      }
    }

    await searchDir(dirPath);
    return { success: true, results };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Get file info
 */
ipcMain.handle('fs-get-info', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const stats = await fs.stat(filePath);
    return {
      success: true,
      stats,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Open file/folder in system explorer
 */
ipcMain.handle('fs-show-in-folder', async (event, filePath) => {
  try {
    shell.showItemInFolder(filePath);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// CLI Integration IPC Handlers

/**
 * Spawn a new CLI process
 */
ipcMain.handle('cli-spawn', async (event, config) => {
  try {
    const { id, command, args = [], workingDir, env = {} } = config;

    // Check if already running
    if (cliProcesses.has(id)) {
      return { success: false, error: `CLI process "${id}" already running` };
    }

    console.log(`[CLI] Spawning "${id}": ${command.slice(0, 100)}...`);

    const fullEnv = { ...process.env, ...env };

    // For better Windows path handling with shell:true
    // We can just pass the whole command string if cmd doesn't have an args array
    // Or we can be more explicit
    let proc;
    if (args.length === 0) {
      // If we only have the raw command string from the config
      proc = spawn(command, {
        cwd: workingDir || process.cwd(),
        env: fullEnv,
        shell: true,
      });
    } else {
      // If we have explicit args
      const [cmd, ...cmdArgs] = command.split(' ');
      const allArgs = [...cmdArgs, ...args];
      proc = spawn(cmd, allArgs, {
        cwd: workingDir || process.cwd(),
        env: fullEnv,
        shell: true,
      });
    }

    // Initial state object
    const procInfo = {
      process: proc,
      command,
      workingDir: workingDir || process.cwd(),
      outputBuffer: '',
      isReady: false,
      lastActivity: Date.now(),
    };
    cliProcesses.set(id, procInfo);

    proc.stdout?.on('data', (data) => {
      const text = data.toString();
      procInfo.outputBuffer += text;
      procInfo.lastActivity = Date.now();

      // Notify renderer of new output
      mainWindow?.webContents.send('cli-output', { id, output: text, isError: false });

      // Mark as ready if we see a prompt indicator
      const readyMarkers = ['>', '$', '#', '?', 'user:', 'input:', 'Type your', 'assistant:'];
      if (readyMarkers.some(marker => text.toLowerCase().includes(marker.toLowerCase()))) {
        procInfo.isReady = true;
      }
    });

    proc.stderr?.on('data', (data) => {
      const text = data.toString();
      procInfo.outputBuffer += text;
      procInfo.lastActivity = Date.now();
      mainWindow?.webContents.send('cli-output', { id, output: text, isError: true });
    });

    proc.on('close', (code) => {
      const info = cliProcesses.get(id);
      if (info) {
        cliDeadProcesses.set(id, {
          outputBuffer: info.outputBuffer,
          exitCode: code,
          at: Date.now()
        });
        // Cleanup old dead processes
        setTimeout(() => cliDeadProcesses.delete(id), cliDeadTimeout);
      }
      cliProcesses.delete(id);
      mainWindow?.webContents.send('cli-exit', { id, code });
    });

    proc.on('error', (err) => {
      const info = cliProcesses.get(id);
      if (info) {
        cliDeadProcesses.set(id, {
          outputBuffer: info.outputBuffer + `\n[ERROR]: ${err.message}`,
          error: err.message,
          at: Date.now()
        });
        setTimeout(() => cliDeadProcesses.delete(id), cliDeadTimeout);
      }
      cliProcesses.delete(id);
      mainWindow?.webContents.send('cli-error', { id, error: err.message });
    });

    // Wait a bit for initial output
    await new Promise(resolve => setTimeout(resolve, 500));

    return {
      success: true,
      message: `CLI "${id}" spawned successfully`,
      initialOutput: procInfo.outputBuffer,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Send input to CLI process
 */
ipcMain.handle('cli-send', async (event, config) => {
  try {
    const { id, input, waitForOutput = true, timeout = 60000 } = config;

    const procInfo = cliProcesses.get(id);
    if (!procInfo) {
      return { success: false, error: `CLI process "${id}" not found` };
    }

    const { process: proc } = procInfo;
    // Don't clear the entire buffer, just track where this response starts
    const responseStartIndex = procInfo.outputBuffer.length;
    procInfo.isReady = false;
    procInfo.lastActivity = Date.now();

    // Send input with proper line endings
    const lineEnding = process.platform === 'win32' ? '\r\n' : '\n';
    console.log(`[CLI] Sending input to "${id}": ${input.slice(0, 30)}...`);

    const writeToStdin = (text) => {
      return new Promise((res) => {
        if (!proc.stdin?.writable) return res(false);
        const success = proc.stdin.write(text, () => res(success));
      });
    };

    await writeToStdin(input + lineEnding);
    if (config.sendEof) {
      proc.stdin?.end();
    }

    // Track when we sent the input
    const sendTime = Date.now();

    if (!waitForOutput) {
      return { success: true, message: 'Input sent' };
    }

    // Wait for output completion
    return new Promise((resolve) => {
      let resolved = false;
      const RESPONSE_IDLE_TIMEOUT = 4000; // Wait 4s of silence to assume done
      const TOTAL_TIMEOUT = timeout || 120000;

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          console.log(`[CLI] Overall timeout for "${id}"`);
          resolve({
            success: true,
            output: procInfo.outputBuffer.slice(responseStartIndex).trim(),
            fullOutput: procInfo.outputBuffer,
            timedOut: true,
          });
        }
      }, TOTAL_TIMEOUT);

      let lastTotalLength = procInfo.outputBuffer.length;
      let idleTime = 0;
      let hasSeenNonEchoOutput = false;

      const checkInterval = setInterval(() => {
        if (resolved) {
          clearInterval(checkInterval);
          return;
        }

        const currentTotalOutput = procInfo.outputBuffer;
        const currentTotalLength = currentTotalOutput.length;
        const now = Date.now();
        const elapsedSinceSend = now - sendTime;

        if (currentTotalLength > lastTotalLength) {
          // New data arrived
          lastTotalLength = currentTotalLength;
          idleTime = 0;

          // If output arrives > 1s after send, it's likely model response
          if (elapsedSinceSend > 1200) hasSeenNonEchoOutput = true;
        } else if (currentTotalLength > responseStartIndex) {
          idleTime += 200;
        }

        // TERMINATION CRITERIA
        const isIdle = idleTime >= RESPONSE_IDLE_TIMEOUT;
        const isReadyMarker = procInfo.isReady && elapsedSinceSend > 2000;

        if (currentTotalLength > responseStartIndex && (isIdle || isReadyMarker)) {
          if (isIdle || hasSeenNonEchoOutput) {
            resolved = true;
            clearTimeout(timer);
            clearInterval(checkInterval);
            console.log(`[CLI] Response complete for "${id}"`);
            resolve({
              success: true,
              output: currentTotalOutput.slice(responseStartIndex).trim(),
              fullOutput: currentTotalOutput,
              timedOut: false,
            });
          }
        }
      }, 200);

      // Also resolve if process exits
      proc.on('close', () => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          clearInterval(checkInterval);
          resolve({
            success: true,
            output: procInfo.outputBuffer,
            exited: true,
          });
        }
      });
    });
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Get current output buffer
 */
ipcMain.handle('cli-get-output', async (event, id) => {
  const procInfo = cliProcesses.get(id) || cliDeadProcesses.get(id);
  if (!procInfo) {
    return { success: false, error: `CLI process "${id}" not found (active or dead cache)` };
  }
  return {
    success: true,
    output: procInfo.outputBuffer,
    isReady: procInfo.isReady || true,
    isExited: !cliProcesses.has(id)
  };
});

/**
 * Kill CLI process
 */
ipcMain.handle('cli-kill', async (event, id) => {
  const procInfo = cliProcesses.get(id);
  if (!procInfo) {
    return { success: false, error: `CLI process "${id}" not found` };
  }

  try {
    procInfo.process.kill('SIGTERM');
    cliProcesses.delete(id);
    return { success: true, message: `CLI "${id}" terminated` };
  } catch (error) {
    // Force kill if SIGTERM fails
    try {
      procInfo.process.kill('SIGKILL');
      cliProcesses.delete(id);
      return { success: true, message: `CLI "${id}" force killed` };
    } catch (error2) {
      return { success: false, error: `Failed to kill process: ${error2.message}` };
    }
  }
});

/**
 * List active CLI processes
 */
ipcMain.handle('cli-list', async () => {
  const list = Array.from(cliProcesses.entries()).map(([id, info]) => ({
    id,
    command: info.command,
    workingDir: info.workingDir,
    isReady: info.isReady,
    outputLength: info.outputBuffer.length,
    lastActivity: info.lastActivity,
  }));

  return { success: true, processes: list };
});

/**
 * Check if CLI command exists
 */
ipcMain.handle('cli-check-command', async (event, command) => {
  try {
    const [cmd] = command.split(' ');

    // Try to find the command
    const checkProc = spawn(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      shell: true,
    });

    return new Promise((resolve) => {
      let output = '';
      checkProc.stdout?.on('data', (data) => {
        output += data.toString();
      });

      checkProc.on('close', (code) => {
        resolve({
          success: code === 0,
          exists: code === 0,
          path: output.trim() || undefined,
        });
      });

      checkProc.on('error', () => {
        resolve({ success: false, exists: false });
      });
    });
  } catch (error) {
    return { success: false, exists: false, error: error.message };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Document Parsing IPC Handlers (PDF, DOCX, XLSX, CSV)
// ─────────────────────────────────────────────────────────────────────────────

ipcMain.handle('document-parse', async (event, filePath, fileType, options = {}) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    let document = {
      filePath,
      fileType,
      text: '',
      metadata: { wordCount: 0, characterCount: 0 },
      tables: [],
      parsedAt: Date.now(),
    };

    switch (fileType) {
      case 'pdf': {
        try {
          const pdfParse = require('pdf-parse');
          const buffer = await fs.readFile(filePath);
          const data = await pdfParse(buffer);
          document.text = data.text || '';
          document.pageCount = data.numpages;
          document.metadata = {
            ...document.metadata,
            title: data.info?.Title || '',
            author: data.info?.Author || '',
            pageCount: data.numpages,
            wordCount: (data.text || '').split(/\s+/).filter(w => w.length > 0).length,
            characterCount: (data.text || '').length,
          };
        } catch (err) {
          document.text = `PDF parsing failed: ${err.message}. Ensure pdf-parse is installed.`;
        }
        break;
      }

      case 'docx': {
        try {
          const mammoth = require('mammoth');
          const buffer = await fs.readFile(filePath);
          const result = await mammoth.extractRawText({ buffer });
          document.text = result.value || '';
          document.html = (await mammoth.convertToHtml({ buffer })).value;
          const words = document.text.split(/\s+/).filter(w => w.length > 0);
          document.metadata.wordCount = words.length;
          document.metadata.characterCount = document.text.length;
        } catch (err) {
          document.text = `DOCX parsing failed: ${err.message}. Ensure mammoth is installed.`;
        }
        break;
      }

      case 'xlsx': {
        try {
          const XLSX = require('xlsx');
          const buffer = await fs.readFile(filePath);
          const workbook = XLSX.read(buffer, { type: 'buffer' });
          const sheetNames = workbook.SheetNames;

          document.metadata.sheetNames = sheetNames;
          let allText = '';

          const targetSheets = options.sheetName
            ? sheetNames.filter(s => s === options.sheetName)
            : sheetNames;

          for (const sheetName of targetSheets) {
            const sheet = workbook.Sheets[sheetName];
            const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1 });

            if (jsonData.length > 0) {
              const headers = (jsonData[0] || []).map(h => String(h || ''));
              const rows = jsonData.slice(1).map(row =>
                headers.reduce((obj, h, i) => {
                  obj[h] = row[i] !== undefined ? row[i] : '';
                  return obj;
                }, {})
              );

              document.tables.push({
                name: sheetName,
                headers,
                rows: rows.slice(0, options.maxRows || 500),
                sheetIndex: sheetNames.indexOf(sheetName),
              });

              allText += `Sheet: ${sheetName}\n`;
              allText += `Headers: ${headers.join(', ')}\n`;
              allText += rows.slice(0, 50).map(r => Object.values(r).join(' | ')).join('\n');
              allText += '\n\n';
            }
          }

          document.text = allText;
          document.metadata.wordCount = allText.split(/\s+/).length;
          document.metadata.characterCount = allText.length;
        } catch (err) {
          document.text = `XLSX parsing failed: ${err.message}. Ensure xlsx is installed.`;
        }
        break;
      }

      case 'csv': {
        try {
          const Papa = require('papaparse');
          const content = await fs.readFile(filePath, 'utf-8');
          const result = Papa.parse(content, { header: true, skipEmptyLines: true });

          const headers = result.meta.fields || [];
          document.tables.push({
            name: 'Sheet1',
            headers,
            rows: result.data.slice(0, options.maxRows || 500),
          });

          let text = `CSV Data (${result.data.length} rows, ${headers.length} columns)\n`;
          text += `Headers: ${headers.join(', ')}\n\n`;
          text += result.data.slice(0, 50).map(r => Object.values(r).join(' | ')).join('\n');

          document.text = text;
          document.metadata.wordCount = text.split(/\s+/).length;
          document.metadata.characterCount = text.length;
          document.metadata.sheetNames = ['Sheet1'];
        } catch (err) {
          document.text = `CSV parsing failed: ${err.message}`;
        }
        break;
      }

      default: {
        // Read as text
        try {
          const content = await fs.readFile(filePath, 'utf-8');
          document.text = content;
          document.metadata.wordCount = content.split(/\s+/).filter(w => w.length > 0).length;
          document.metadata.characterCount = content.length;
        } catch (err) {
          document.text = `File read failed: ${err.message}`;
        }
      }
    }

    return { success: true, document };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Read file as binary buffer (for document parsing frontend fallback)
 */
ipcMain.handle('fs-read-file-binary', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const buffer = await fs.readFile(filePath);
    return {
      success: true,
      buffer: buffer.toString('base64'),
      size: buffer.length,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// MCP (Model Context Protocol) IPC Handlers
// ─────────────────────────────────────────────────────────────────────────────

const mcpProcesses = new Map();

/**
 * Spawn an MCP server process
 */
ipcMain.handle('mcp-spawn', async (event, config) => {
  try {
    const { command, args = [], env = {} } = config;

    const [cmd, ...cmdArgs] = command.split(' ');
    const allArgs = [...cmdArgs, ...args];
    const fullEnv = { ...process.env, ...env };

    const proc = spawn(cmd, allArgs, {
      cwd: process.cwd(),
      env: fullEnv,
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const processId = `mcp-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const procInfo = {
      process: proc,
      outputBuffer: '',
      pendingResponses: new Map(),
    };

    mcpProcesses.set(processId, procInfo);

    proc.stdout?.on('data', (data) => {
      procInfo.outputBuffer += data.toString();
    });

    proc.stderr?.on('data', (data) => {
      console.error(`[MCP:${processId}] stderr:`, data.toString());
    });

    proc.on('close', () => {
      mcpProcesses.delete(processId);
    });

    proc.on('error', (err) => {
      console.error(`[MCP:${processId}] error:`, err);
      mcpProcesses.delete(processId);
    });

    return { success: true, processId };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Send a JSON-RPC message to MCP server and wait for response
 */
ipcMain.handle('mcp-send-and-receive', async (event, processId, message, timeout = 30000) => {
  try {
    const procInfo = mcpProcesses.get(processId);
    if (!procInfo) {
      return { error: `MCP process not found: ${processId}` };
    }

    // Clear output buffer
    procInfo.outputBuffer = '';

    // Send message
    procInfo.process.stdin.write(message + '\n');

    // Wait for response
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ error: 'MCP response timeout', response: procInfo.outputBuffer });
      }, timeout);

      const checkInterval = setInterval(() => {
        const output = procInfo.outputBuffer;
        // Try to parse as JSON-RPC response
        const lines = output.split('\n').filter(l => l.trim());
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.jsonrpc === '2.0' && parsed.id !== undefined) {
              clearTimeout(timer);
              clearInterval(checkInterval);
              resolve({ response: line });
              return;
            }
          } catch { /* not valid JSON yet */ }
        }
      }, 50);
    });
  } catch (error) {
    return { error: error.message };
  }
});

/**
 * Send a message to MCP server (no response expected)
 */
ipcMain.handle('mcp-send', async (event, processId, message) => {
  try {
    const procInfo = mcpProcesses.get(processId);
    if (!procInfo) {
      return { success: false, error: `MCP process not found: ${processId}` };
    }

    procInfo.process.stdin.write(message + '\n');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Kill an MCP server process
 */
ipcMain.handle('mcp-kill', async (event, processId) => {
  try {
    const procInfo = mcpProcesses.get(processId);
    if (procInfo) {
      procInfo.process.kill('SIGTERM');
      mcpProcesses.delete(processId);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Shell Executor IPC Handlers (OpenClaw-style exec)
// ─────────────────────────────────────────────────────────────────────────────

const crypto = require('crypto');

/**
 * Resolve a command for Windows compatibility (npm → npm.cmd, etc.)
 */
function resolveShellCommand(command) {
  if (process.platform !== 'win32') return command;
  const basename = nodePath.basename(command).toLowerCase();
  const ext = nodePath.extname(basename);
  if (ext) return command;
  const cmdCommands = ['npm', 'pnpm', 'yarn', 'npx', 'node'];
  if (cmdCommands.includes(basename)) return `${command}.cmd`;
  return command;
}

/**
 * Execute a shell command with timeout and return structured result
 * SECURITY: Checks against denied directories to protect project files
 */
ipcMain.handle('shell-exec', async (event, options) => {
  try {
    const {
      command,
      args = [],
      cwd,
      env = {},
      timeoutMs = 30000,
      shell = true,
    } = options;

    // Security: Check if working directory is in denied list
    const workingDir = cwd || process.cwd();
    for (const deniedDir of deniedDirectories) {
      if (workingDir.startsWith(deniedDir) || workingDir === deniedDir) {
        return {
          success: false,
          result: null,
          error: `Security: Cannot execute commands in protected directory: ${deniedDir}`,
        };
      }
    }

    // Security: Check if command references denied directories
    const fullCommand = args.length > 0 ? `${command} ${args.join(' ')}` : command;
    for (const deniedDir of deniedDirectories) {
      if (fullCommand.includes(deniedDir)) {
        return {
          success: false,
          result: null,
          error: `Security: Command references protected directory: ${deniedDir}`,
        };
      }
    }

    const fullEnv = { ...process.env, ...env };
    const startTime = Date.now();

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      let timedOut = false;

      let proc;
      if (shell) {
        // Shell mode: pass command as a string
        const fullCommand = args.length > 0 ? `${command} ${args.join(' ')}` : command;
        proc = spawn(fullCommand, {
          cwd: cwd || DEFAULT_WORKING_DIR,
          env: fullEnv,
          shell: true,
          windowsHide: true,
        });
      } else {
        // Direct mode: command + args
        const resolved = resolveShellCommand(command);
        proc = spawn(resolved, args, {
          cwd: cwd || DEFAULT_WORKING_DIR,
          env: fullEnv,
          shell: false,
          windowsHide: true,
        });
      }

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          proc.kill('SIGKILL');
        } catch { }
      }, Math.max(1000, timeoutMs));

      proc.stdout?.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr?.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          success: false,
          result: null,
          error: `Spawn error: ${err.message}`,
        });
      });

      proc.on('close', (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          success: true,
          result: {
            stdout,
            stderr,
            exitCode: code,
            signal,
            timedOut,
            durationMs: Date.now() - startTime,
          },
        });
      });
    });
  } catch (error) {
    return { success: false, result: null, error: error.message };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Process Manager IPC Handlers (OpenClaw-style process supervisor)
// ─────────────────────────────────────────────────────────────────────────────

const managedProcesses = new Map(); // processId → { process, stdout, stderr, state, ... }

/**
 * Spawn a background process
 */
ipcMain.handle('process-spawn', async (event, options) => {
  try {
    const {
      command,
      cwd,
      env = {},
      timeoutMs,
      noOutputTimeoutMs,
      label,
    } = options;

    const processId = `proc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const fullEnv = { ...process.env, ...env };
    const startTime = Date.now();

    const proc = spawn(command, {
      cwd: cwd || process.cwd(),
      env: fullEnv,
      shell: true,
      windowsHide: true,
    });

    const info = {
      process: proc,
      command,
      cwd: cwd || process.cwd(),
      label: label || command.slice(0, 60),
      stdout: '',
      stderr: '',
      state: 'running', // running, exited, killed, timed-out
      pid: proc.pid,
      startTime,
      exitCode: null,
      signal: null,
      lastOutputAt: startTime,
    };
    managedProcesses.set(processId, info);

    // Overall timeout
    let overallTimer = null;
    if (timeoutMs && timeoutMs > 0) {
      overallTimer = setTimeout(() => {
        if (info.state === 'running') {
          info.state = 'timed-out';
          try { proc.kill('SIGKILL'); } catch { }
        }
      }, timeoutMs);
    }

    // No-output timeout
    let noOutputTimer = null;
    const armNoOutputTimer = () => {
      if (!noOutputTimeoutMs || noOutputTimeoutMs <= 0) return;
      if (noOutputTimer) clearTimeout(noOutputTimer);
      noOutputTimer = setTimeout(() => {
        if (info.state === 'running') {
          info.state = 'timed-out';
          try { proc.kill('SIGKILL'); } catch { }
        }
      }, noOutputTimeoutMs);
    };
    armNoOutputTimer();

    proc.stdout?.on('data', (data) => {
      info.stdout += data.toString();
      info.lastOutputAt = Date.now();
      armNoOutputTimer();
      // Stream to renderer
      mainWindow?.webContents.send('process-output', {
        processId,
        type: 'stdout',
        data: data.toString(),
      });
    });

    proc.stderr?.on('data', (data) => {
      info.stderr += data.toString();
      info.lastOutputAt = Date.now();
      armNoOutputTimer();
      mainWindow?.webContents.send('process-output', {
        processId,
        type: 'stderr',
        data: data.toString(),
      });
    });

    proc.on('close', (code, signal) => {
      if (overallTimer) clearTimeout(overallTimer);
      if (noOutputTimer) clearTimeout(noOutputTimer);
      if (info.state === 'running') info.state = 'exited';
      info.exitCode = code;
      info.signal = signal;
      mainWindow?.webContents.send('process-exit', {
        processId,
        exitCode: code,
        signal,
        state: info.state,
      });
    });

    proc.on('error', (err) => {
      if (overallTimer) clearTimeout(overallTimer);
      if (noOutputTimer) clearTimeout(noOutputTimer);
      info.state = 'exited';
      info.stderr += `\n[SPAWN ERROR]: ${err.message}`;
    });

    console.log(`[ProcessManager] Spawned "${processId}" (pid ${proc.pid}): ${command.slice(0, 80)}`);

    return {
      success: true,
      processId,
      pid: proc.pid,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Poll a process for its current state
 */
ipcMain.handle('process-poll', async (event, processId) => {
  const info = managedProcesses.get(processId);
  if (!info) return { success: false, error: `Process not found: ${processId}` };

  return {
    success: true,
    state: info.state,
    pid: info.pid,
    exitCode: info.exitCode,
    signal: info.signal,
    durationMs: Date.now() - info.startTime,
    stdoutLength: info.stdout.length,
    stderrLength: info.stderr.length,
  };
});

/**
 * Get process output (with optional offset and limit)
 */
ipcMain.handle('process-log', async (event, processId, offset = 0, limit = 5000) => {
  const info = managedProcesses.get(processId);
  if (!info) return { success: false, error: `Process not found: ${processId}` };

  const combined = info.stdout + (info.stderr ? '\n[stderr]:\n' + info.stderr : '');
  const output = combined.slice(offset, offset + limit);

  return {
    success: true,
    output,
    totalLength: combined.length,
    state: info.state,
  };
});

/**
 * Write data to process stdin
 */
ipcMain.handle('process-write', async (event, processId, data) => {
  const info = managedProcesses.get(processId);
  if (!info) return { success: false, error: `Process not found: ${processId}` };
  if (info.state !== 'running') return { success: false, error: `Process not running (state: ${info.state})` };

  try {
    if (info.process.stdin?.writable) {
      info.process.stdin.write(data);
      return { success: true };
    }
    return { success: false, error: 'stdin not writable' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Kill a managed process
 */
ipcMain.handle('process-kill', async (event, processId, signal = 'SIGTERM') => {
  const info = managedProcesses.get(processId);
  if (!info) return { success: false, error: `Process not found: ${processId}` };

  try {
    info.state = 'killed';
    info.process.kill(signal);
    return { success: true };
  } catch (error) {
    // Try force kill
    try {
      info.process.kill('SIGKILL');
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
});

/**
 * List all managed processes
 */
ipcMain.handle('process-list', async () => {
  const list = Array.from(managedProcesses.entries()).map(([id, info]) => ({
    processId: id,
    pid: info.pid,
    command: info.command.slice(0, 80),
    label: info.label,
    cwd: info.cwd,
    state: info.state,
    exitCode: info.exitCode,
    durationMs: Date.now() - info.startTime,
    stdoutLength: info.stdout.length,
    stderrLength: info.stderr.length,
    lastOutputAt: info.lastOutputAt,
  }));

  return { success: true, processes: list };
});

// Clean up old exited processes periodically (keep last 30 min)
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [id, info] of managedProcesses.entries()) {
    if (info.state !== 'running' && info.startTime < cutoff) {
      managedProcesses.delete(id);
    }
  }
}, 5 * 60 * 1000);

// --- WhatsApp Baileys Integration (Enhanced) ---
const { WhatsAppBaileysManager } = require('./whatsapp-baileys.cjs');
const whatsappManager = new WhatsAppBaileysManager();

ipcMain.handle('whatsapp-connect', async (event, config) => {
  try {
    const result = await whatsappManager.initialize(mainWindow, config);
    return result;
  } catch (error) {
    console.error('[WhatsApp] Connection error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-disconnect', async () => {
  try {
    await whatsappManager.disconnect(false);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-logout', async (event, config) => {
  try {
    await whatsappManager.disconnect(true);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-send', async (event, to, text) => {
  try {
    const result = await whatsappManager.sendMessage(to, text);
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-send-media', async (event, to, filePath, options) => {
  try {
    const result = await whatsappManager.sendMedia(to, filePath, options);
    return result;
  } catch (error) {
    console.error('[WhatsApp] Send media error:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-status', async () => {
  return whatsappManager.getStatus();
});

ipcMain.handle('whatsapp-check-number', async (event, phoneNumber) => {
  try {
    const result = await whatsappManager.checkNumber(phoneNumber);
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('whatsapp-get-chats', async () => {
  try {
    const chats = await whatsappManager.getChats();
    return { success: true, chats };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// --- Secure Storage for API Keys ---
const { secureStorage } = require('./secure-storage.cjs');

ipcMain.handle('secure-storage-set', async (event, key, value) => {
  try {
    const success = secureStorage.set(key, value);
    return { success };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('secure-storage-get', async (event, key) => {
  try {
    const value = secureStorage.get(key);
    return { success: true, value };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('secure-storage-delete', async (event, key) => {
  try {
    const success = secureStorage.delete(key);
    return { success };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('secure-storage-has', async (event, key) => {
  try {
    const exists = secureStorage.has(key);
    return { success: true, exists };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('secure-storage-is-available', async () => {
  return {
    available: secureStorage.isEncryptionAvailable(),
  };
});

// --- Email IMAP/SMTP Integration ---
const { EmailImapSmtpConnector } = require('./email-imap.cjs');
const emailConnector = new EmailImapSmtpConnector();

// Store message handlers from renderer
const emailMessageHandlers = new Map();

ipcMain.handle('email-imap-connect', async (event, config) => {
  try {
    const result = await emailConnector.connectIMAP(config);

    // Set up message handler that forwards to renderer
    emailConnector.onMessage(config.email, (message) => {
      event.sender.send('email:message', { email: config.email, message });
    });

    return result;
  } catch (error) {
    return { success: false, error: error.message || error };
  }
});

ipcMain.handle('email-imap-disconnect', async (event, email) => {
  try {
    return await emailConnector.disconnect(email);
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('email-imap-status', async (event, email) => {
  return {
    connected: emailConnector.isConnected(email),
  };
});

ipcMain.handle('email-smtp-send', async (event, config) => {
  try {
    return await emailConnector.sendEmail(config);
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('email-get-folders', async (event, email) => {
  try {
    const folders = await emailConnector.getFolders(email);
    return { success: true, folders };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('email-get-message-count', async (event, email, folder) => {
  try {
    const count = await emailConnector.getMessageCount(email, folder);
    return { success: true, count };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

/**
 * Get list of installed npm packages
 */
ipcMain.handle('get-npm-packages', async () => {
  try {
    const { execSync } = await import('child_process');
    const output = execSync('npm list --json --depth=0', {
      encoding: 'utf-8',
      cwd: process.cwd(),
    });
    const npmList = JSON.parse(output);

    const packages = {};
    if (npmList.dependencies) {
      for (const [name, info] of Object.entries(npmList.dependencies)) {
        const dep = info;
        packages[name] = {
          version: dep.version,
          path: dep.path || '',
        };
      }
    }

    return { success: true, packages };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// --- QR Code Generation (Local) ---
const QRCode = require('qrcode');

ipcMain.handle('generate-qr-code', async (event, data, options = {}) => {
  try {
    const defaultOptions = {
      width: 256,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff'
      },
      ...options
    };

    // Generate QR code as data URL
    const dataUrl = await QRCode.toDataURL(data, defaultOptions);

    return {
      success: true,
      dataUrl,
      size: defaultOptions.width
    };
  } catch (error) {
    console.error('[QR Code] Generation error:', error);
    return {
      success: false,
      error: error.message
    };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Image Storage IPC Handlers
// ─────────────────────────────────────────────────────────────────────────────

const imageStore = require('../src/services/storage/image-store.ts');

ipcMain.handle('image-store', async (event, action, ...args) => {
  try {
    switch (action) {
      case 'store': {
        const [options] = args;
        const result = await imageStore.storeImage(options);
        return { success: true, image: result };
      }

      case 'get': {
        const [id] = args;
        const result = imageStore.getImage(id);
        return { success: true, image: result };
      }

      case 'query': {
        const [query] = args;
        const result = imageStore.queryImages(query);
        return { success: true, images: result };
      }

      case 'update': {
        const [id, updates] = args;
        const result = imageStore.updateImage(id, updates);
        return { success: true, image: result };
      }

      case 'delete': {
        const [id] = args;
        const result = imageStore.deleteImage(id);
        return { success: true, deleted: result };
      }

      case 'stats': {
        const result = imageStore.getStats();
        return { success: true, stats: result };
      }

      case 'clear': {
        imageStore.clearAll();
        return { success: true };
      }

      case 'export': {
        const result = imageStore.exportStore();
        return { success: true, data: result };
      }

      case 'import': {
        const [jsonData] = args;
        const count = imageStore.importStore(jsonData);
        return { success: true, count };
      }

      default:
        return { success: false, error: `Unknown action: ${action}` };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Convenience handlers for common operations
ipcMain.handle('image-store-screenshot', async (event, base64Data, options = {}) => {
  try {
    const result = await imageStore.storeImage({
      base64Data,
      filename: `screenshot-${Date.now()}.png`,
      source: 'screenshot',
      tags: options.tags || [],
      description: options.description,
      metadata: options.metadata || {},
    });
    return { success: true, image: result };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('image-store-recent', async (event, limit = 20) => {
  try {
    const result = imageStore.queryImages({ limit });
    return { success: true, images: result };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Attachment Storage IPC Handlers
// ─────────────────────────────────────────────────────────────────────────────

const attachmentStore = require('../src/services/storage/attachment-store.ts');

ipcMain.handle('attachment-store', async (event, action, ...args) => {
  try {
    switch (action) {
      case 'store': {
        const [attachment, messageId] = args;
        const result = await attachmentStore.storeAttachment(attachment, messageId);
        return { success: true, attachment: result };
      }

      case 'get': {
        const [id] = args;
        const result = await attachmentStore.getAttachment(id);
        return { success: true, attachment: result };
      }

      case 'getContent': {
        const [id] = args;
        const result = await attachmentStore.getAttachmentContent(id);
        return { success: true, content: result };
      }

      case 'delete': {
        const [id] = args;
        const deleted = await attachmentStore.deleteAttachment(id);
        return { success: true, deleted };
      }

      case 'getMessageAttachments': {
        const [messageId] = args;
        const result = await attachmentStore.getMessageAttachments(messageId);
        return { success: true, attachments: result };
      }

      case 'list': {
        const [options] = args;
        const result = await attachmentStore.listAttachments(options);
        return { success: true, attachments: result };
      }

      case 'stats': {
        const result = attachmentStore.getStats();
        return { success: true, stats: result };
      }

      case 'cleanup': {
        const [daysToKeep] = args;
        const count = await attachmentStore.cleanupOldAttachments(daysToKeep || 30);
        return { success: true, deletedCount: count };
      }

      case 'export': {
        const data = attachmentStore.exportMetadata();
        return { success: true, data };
      }

      case 'import': {
        const [jsonData] = args;
        const count = attachmentStore.importMetadata(jsonData);
        return { success: true, count };
      }

      default:
        return { success: false, error: `Unknown action: ${action}` };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// File upload helper - writes file from base64 or text
ipcMain.handle('attachment-upload', async (event, fileData) => {
  try {
    const { name, type, size, data, encoding = 'utf-8' } = fileData;

    // Validate file size (10MB limit)
    if (size > 10 * 1024 * 1024) {
      return {
        success: false,
        error: 'File too large. Maximum size is 10MB.'
      };
    }

    // Generate unique filename
    const ext = name.split('.').pop() || '';
    const id = require('crypto').randomUUID();
    const filename = `${id}.${ext}`;

    // Determine type directory
    let typeDir = 'documents';
    if (type.startsWith('image/')) typeDir = 'images';
    else if (type.includes('pdf')) typeDir = 'pdfs';
    else if (type.includes('spreadsheet') || type.includes('excel')) typeDir = 'spreadsheets';
    else if (type.startsWith('text/') || type.includes('javascript')) typeDir = 'code';

    const filePath = `attachments/${typeDir}/${filename}`;

    // Write file
    await fs.writeFile(filePath, data, encoding);

    return {
      success: true,
      filePath,
      filename,
      size,
      type,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Read file as binary for sending to remote channels
ipcMain.handle('attachment-read-binary', async (event, filePath) => {
  try {
    const permission = isPathAllowed(filePath);
    if (!permission.allowed) {
      return { success: false, error: permission.error };
    }

    const buffer = await fs.readFile(filePath);
    return {
      success: true,
      buffer: buffer.toString('base64'),
      size: buffer.length,
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});
