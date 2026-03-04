// Test script to find available electron bindings
console.log('Testing Electron bindings...');

// Try using _linkedBinding safely with try-catch
const modules = {};

try {
  console.log('Trying to load app...');
  modules.app = process._linkedBinding('electron_browser_app');
  console.log('✓ app loaded:', typeof modules.app);
  console.log('  app.whenReady:', typeof modules.app.whenReady);
} catch (e) {
  console.log('✗ app failed:', e.message);
}

try {
  console.log('Trying to load BrowserWindow...');
  modules.BrowserWindow = process._linkedBinding('electron_browser_window');
  console.log('✓ BrowserWindow loaded:', typeof modules.BrowserWindow);
} catch (e) {
  console.log('✗ BrowserWindow failed:', e.message);
}

try {
  console.log('Trying to load ipcMain...');
  modules.ipcMain = process._linkedBinding('electron_browser_ipc_main');
  console.log('✓ ipcMain loaded:', typeof modules.ipcMain);
} catch (e) {
  console.log('✗ ipcMain failed:', e.message);
}

// Exit after a short delay to allow output
setTimeout(() => process.exit(0), 100);
