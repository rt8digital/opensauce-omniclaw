/**
 * Auto Updater Module for Omniclaw
 * Handles automatic updates via electron-updater
 */

const { autoUpdater } = require('electron-updater');
const { dialog, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

// Configuration
const UPDATE_CHECK_INTERVAL = 60 * 60 * 1000; // Check every hour
const UPDATE_LOG_FILE = path.join(require('electron').app.getPath('userData'), 'update-logs.txt');

let mainWindow = null;
let updateCheckTimer = null;
let isUpdateDownloaded = false;

/**
 * Log update events to file
 */
function logUpdate(message) {
    const timestamp = new Date().toISOString();
    const logLine = `[${timestamp}] ${message}\n`;
    fs.appendFileSync(UPDATE_LOG_FILE, logLine);
    console.log(`[AutoUpdater] ${message}`);
}

/**
 * Initialize auto-updater
 * @param {BrowserWindow} window - Main browser window
 */
function initializeAutoUpdater(window) {
    mainWindow = window;

    // Disable auto download - we'll prompt user first
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // Set up event handlers
    setupEventHandlers();

    // Set up IPC handlers for renderer communication
    setupIPCHandlers();

    // Check for updates on startup (after a delay)
    setTimeout(() => {
        checkForUpdates();
    }, 5000);

    // Set up periodic update checks
    updateCheckTimer = setInterval(() => {
        checkForUpdates();
    }, UPDATE_CHECK_INTERVAL);

    logUpdate('Auto-updater initialized');
}

/**
 * Set up auto-updater event handlers
 */
function setupEventHandlers() {
    // Update available
    autoUpdater.on('update-available', (info) => {
        logUpdate(`Update available: ${info.version}`);

        dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Update Available',
            message: `A new version of Omniclaw is available (${info.version}).`,
            detail: 'Would you like to download and install it now?',
            buttons: ['Download & Install', 'Later'],
            defaultId: 0,
            cancelId: 1
        }).then((result) => {
            if (result.response === 0) {
                logUpdate('User chose to download update');
                autoUpdater.downloadUpdate();

                // Show download progress
                mainWindow.webContents.send('update-downloading', { version: info.version });
            } else {
                logUpdate('User postponed update');
            }
        });
    });

    // No update available
    autoUpdater.on('update-not-available', () => {
        logUpdate('No update available');
    });

    // Download progress
    autoUpdater.on('download-progress', (progressObj) => {
        const percent = Math.round(progressObj.percent);
        logUpdate(`Download progress: ${percent}%`);

        mainWindow.webContents.send('update-progress', {
            percent: percent,
            bytesPerSecond: progressObj.bytesPerSecond,
            transferred: progressObj.transferred,
            total: progressObj.total
        });
    });

    // Update downloaded
    autoUpdater.on('update-downloaded', (info) => {
        isUpdateDownloaded = true;
        logUpdate(`Update downloaded: ${info.version}`);

        mainWindow.webContents.send('update-downloaded', { version: info.version });

        dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Update Ready',
            message: `Omniclaw ${info.version} has been downloaded.`,
            detail: 'The update will be installed when you restart the application.',
            buttons: ['Restart Now', 'Later'],
            defaultId: 0,
            cancelId: 1
        }).then((result) => {
            if (result.response === 0) {
                logUpdate('User chose to restart and install update');
                autoUpdater.quitAndInstall(false, true);
            } else {
                logUpdate('User chose to install update later');
            }
        });
    });

    // Error handling
    autoUpdater.on('error', (error) => {
        logUpdate(`Update error: ${error.message}`);

        mainWindow.webContents.send('update-error', {
            message: error.message
        });

        // Only show dialog for significant errors (not network issues)
        if (!error.message.includes('net::ERR_INTERNET_DISCONNECTED')) {
            dialog.showErrorBox(
                'Update Error',
                `An error occurred while checking for updates:\n${error.message}`
            );
        }
    });

    // Checking for update
    autoUpdater.on('checking-for-update', () => {
        logUpdate('Checking for updates...');
        mainWindow.webContents.send('update-checking');
    });
}

/**
 * Set up IPC handlers for renderer process communication
 */
function setupIPCHandlers() {
    // Manual update check
    ipcMain.handle('updater:check', async () => {
        logUpdate('Manual update check requested');
        return await checkForUpdates();
    });

    // Get current version
    ipcMain.handle('updater:getVersion', () => {
        return require('electron').app.getVersion();
    });

    // Get update status
    ipcMain.handle('updater:getStatus', () => {
        return {
            version: require('electron').app.getVersion(),
            isUpdateDownloaded: isUpdateDownloaded
        };
    });

    // Install update
    ipcMain.handle('updater:install', () => {
        if (isUpdateDownloaded) {
            autoUpdater.quitAndInstall(false, true);
            return { success: true };
        }
        return { success: false, error: 'No update downloaded' };
    });
}

/**
 * Check for updates
 */
async function checkForUpdates() {
    try {
        // Don't check in development
        if (process.env.NODE_ENV === 'development') {
            logUpdate('Skipping update check in development mode');
            return { checked: false, reason: 'development' };
        }

        const result = await autoUpdater.checkForUpdates();
        return { checked: true, result };
    } catch (error) {
        logUpdate(`Failed to check for updates: ${error.message}`);
        return { checked: false, error: error.message };
    }
}

/**
 * Stop auto-update checks
 */
function stopUpdateChecks() {
    if (updateCheckTimer) {
        clearInterval(updateCheckTimer);
        updateCheckTimer = null;
        logUpdate('Update checks stopped');
    }
}

/**
 * Resume auto-update checks
 */
function resumeUpdateChecks() {
    if (!updateCheckTimer) {
        updateCheckTimer = setInterval(() => {
            checkForUpdates();
        }, UPDATE_CHECK_INTERVAL);
        logUpdate('Update checks resumed');
    }
}

/**
 * Force check for updates
 */
function forceCheckForUpdates() {
    return checkForUpdates();
}

/**
 * Get update logs
 */
function getUpdateLogs() {
    try {
        if (fs.existsSync(UPDATE_LOG_FILE)) {
            return fs.readFileSync(UPDATE_LOG_FILE, 'utf8');
        }
        return 'No update logs found';
    } catch (error) {
        return `Error reading logs: ${error.message}`;
    }
}

/**
 * Clear update logs
 */
function clearUpdateLogs() {
    try {
        if (fs.existsSync(UPDATE_LOG_FILE)) {
            fs.unlinkSync(UPDATE_LOG_FILE);
            return true;
        }
        return false;
    } catch (error) {
        logUpdate(`Error clearing logs: ${error.message}`);
        return false;
    }
}

module.exports = {
    initializeAutoUpdater,
    stopUpdateChecks,
    resumeUpdateChecks,
    forceCheckForUpdates,
    getUpdateLogs,
    clearUpdateLogs,
    checkForUpdates
};
