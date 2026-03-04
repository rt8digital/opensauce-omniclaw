/**
 * Copy Tesseract OCR to build directory for Electron bundling
 * This script runs before electron-builder to ensure Tesseract is included
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const TESSERACT_SOURCE = 'E:/Code/Code/tesseract-5.5.2';
const BUILD_RESOURCES = path.join(ROOT_DIR, 'build-resources', 'tesseract');
const DIST_TESSERACT = path.join(ROOT_DIR, 'dist-electron', 'tesseract');

async function copyTesseract() {
    console.log('🔍 Checking Tesseract source...');
    
    try {
        await fs.access(TESSERACT_SOURCE);
    } catch {
        console.error('❌ Tesseract not found at:', TESSERACT_SOURCE);
        console.error('Please ensure Tesseract is installed or update the path in copy-tesseract.js');
        process.exit(1);
    }

    console.log('✓ Tesseract source found');

    // Create build resources directory
    await fs.mkdir(BUILD_RESOURCES, { recursive: true });
    console.log('✓ Created build resources directory');

    // Copy Tesseract files
    console.log('📦 Copying Tesseract files...');
    
    const filesToCopy = [
        'tesseract.exe',
        'tesseract.exe.manifest',
    ];

    const foldersToCopy = [
        'tessdata',
    ];

    try {
        // Copy individual files
        for (const file of filesToCopy) {
            const src = path.join(TESSERACT_SOURCE, file);
            const dest = path.join(BUILD_RESOURCES, file);
            await fs.copyFile(src, dest);
            console.log(`  ✓ Copied ${file}`);
        }

        // Copy tessdata folder recursively
        for (const folder of foldersToCopy) {
            const src = path.join(TESSERACT_SOURCE, folder);
            const dest = path.join(BUILD_RESOURCES, folder);
            await copyDir(src, dest);
            console.log(`  ✓ Copied ${folder}/`);
        }

        console.log('✓ Tesseract copied to build-resources/');
        
        // Also copy to dist-electron for unpackaged builds
        await fs.mkdir(DIST_TESSERACT, { recursive: true });
        await copyDir(TESSERACT_SOURCE, DIST_TESSERACT);
        console.log('✓ Tesseract copied to dist-electron/');

    } catch (error) {
        console.error('❌ Error copying Tesseract:', error.message);
        process.exit(1);
    }
}

async function copyDir(src, dest) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            // Skip large unnecessary folders
            if (entry.name === '__pycache__' || entry.name.startsWith('.')) continue;
            await copyDir(srcPath, destPath);
        } else {
            // Only copy necessary files
            if (entry.name.endsWith('.exe') || 
                entry.name.endsWith('.dll') || 
                entry.name.endsWith('.traineddata') ||
                entry.name.endsWith('.bin') ||
                entry.name.endsWith('.params')) {
                await fs.copyFile(srcPath, destPath);
            }
        }
    }
}

// Run the copy operation
copyTesseract().then(() => {
    console.log('✅ Tesseract bundling complete!');
}).catch((error) => {
    console.error('❌ Failed:', error);
    process.exit(1);
});
