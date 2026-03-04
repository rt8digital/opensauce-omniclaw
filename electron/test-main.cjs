/**
 * Simple Electron Main Process Test
 * Testing direct access to electron APIs
 */

// Don't use require('electron') - it returns the path to the executable
// Instead, let's see what's available in the global scope

console.log('=== Electron Main Process Test ===');
console.log('global keys:', Object.keys(global).filter(k => k.toLowerCase().includes('electron') || k.toLowerCase().includes('app') || k.toLowerCase().includes('window')).join(', '));
console.log('process keys:', Object.keys(process).filter(k => k.toLowerCase().includes('electron') || k.toLowerCase().includes('app') || k.toLowerCase().includes('bind')).join(', '));

// Check if there's a way to access electron modules
const Module = require('module');
console.log('Module._resolveFilename:', typeof Module._resolveFilename);

try {
  const resolved = Module._resolveFilename('electron', module);
  console.log('Resolved electron to:', resolved);
} catch (e) {
  console.log('Could not resolve electron:', e.message);
}

// Try accessing via the mainModule
console.log('process.mainModule:', process.mainModule ? process.mainModule.filename : 'N/A');

// Exit
setTimeout(() => process.exit(0), 500);
