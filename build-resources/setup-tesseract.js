/**
 * Setup Tesseract OCR for Electron bundling
 * Downloads or locates compiled Tesseract binary
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import { execSync } from 'child_process';
import zlib from 'zlib';
import tar from 'tar';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_RESOURCES = path.join(ROOT_DIR, 'build-resources', 'tesseract');
const DIST_TESSERACT = path.join(ROOT_DIR, 'dist-electron', 'tesseract');

// Tesseract v5.5.0 Windows binary URLs
const TESSERACT_URLS = {
    zip: 'https://github.com/UB-Mannheim/tesseract/releases/download/v5.5.0/tesseract-ocr-w64-setup-5.5.0.20241224.exe',
    // Alternative: Direct download from Mannheim
    mannheim: 'https://digi.bib.uni-mannheim.de/tesseract/tesseract-ocr-w64-setup-5.5.0.20241224.exe'
};

async function downloadFile(url, dest) {
    return new Promise((resolve, reject) => {
        console.log(`📥 Downloading from ${url}...`);
        
        const file = fs.createWriteStream(dest);
        
        https.get(url, (response) => {
            if (response.statusCode === 302 || response.statusCode === 301) {
                // Follow redirect
                downloadFile(response.headers.location, dest).then(resolve).catch(reject);
                return;
            }
            
            response.pipe(file);
            
            file.on('finish', () => {
                file.close();
                resolve();
            });
        }).on('error', (err) => {
            fs.unlink(dest, () => {});
            reject(err);
        });
    });
}

async function extractTesseract() {
    console.log('🔍 Looking for Tesseract installation...');
    
    // Check common installation paths
    const possiblePaths = [
        'C:\\Program Files\\Tesseract-OCR',
        'C:\\Program Files (x86)\\Tesseract-OCR',
        'E:\\Code\\Code\\tesseract-5.5.2',
    ];
    
    let foundPath = null;
    
    for (const p of possiblePaths) {
        try {
            await fs.access(path.join(p, 'tesseract.exe'));
            foundPath = p;
            console.log(`✓ Found Tesseract at: ${p}`);
            break;
        } catch {
            // Not found, try next
        }
    }
    
    if (!foundPath) {
        console.log('⚠️  Tesseract not found locally.');
        console.log('');
        console.log('Please install Tesseract OCR:');
        console.log('1. Download from: https://github.com/UB-Mannheim/tesseract/releases');
        console.log('2. Run installer: tesseract-ocr-w64-setup-5.5.0.20241224.exe');
        console.log('3. Re-run this script');
        console.log('');
        console.log('Or set TESSERACT_PATH environment variable to your installation.');
        process.exit(1);
    }
    
    // Create output directories
    await fs.mkdir(BUILD_RESOURCES, { recursive: true });
    await fs.mkdir(DIST_TESSERACT, { recursive: true });
    
    console.log('\n📦 Copying Tesseract files...');
    
    // Copy essential files
    const filesToCopy = [
        'tesseract.exe',
        'tesseract.exe.manifest',
    ];
    
    const dllsToCopy = [
        'leptonica-1.84.1.dll',
        'libarchive-22.dll',
        'libcurl-x64.dll',
        'libffi-8.dll',
        'libgcc_s_seh-1.dll',
        'libiconv-2.dll',
        'liblzma-5.dll',
        'libpcre2-16-0.dll',
        'libstdc++-6.dll',
        'libwinpthread-1.dll',
        'zlib1.dll',
    ];
    
    // Copy main files
    for (const file of filesToCopy) {
        const src = path.join(foundPath, file);
        const dest = path.join(BUILD_RESOURCES, file);
        try {
            await fs.copyFile(src, dest);
            console.log(`  ✓ Copied ${file}`);
        } catch (err) {
            console.log(`  ⚠️  Skipped ${file} (not found)`);
        }
    }
    
    // Copy DLLs
    for (const dll of dllsToCopy) {
        const src = path.join(foundPath, dll);
        const destBuild = path.join(BUILD_RESOURCES, dll);
        const destDist = path.join(DIST_TESSERACT, dll);
        try {
            await fs.copyFile(src, destBuild);
            await fs.copyFile(src, destDist);
            console.log(`  ✓ Copied ${dll}`);
        } catch (err) {
            // Optional DLL, skip if not found
        }
    }
    
    // Copy tessdata directory (language data)
    const tessdataSource = path.join(foundPath, 'tessdata');
    const tessdataDest = path.join(BUILD_RESOURCES, 'tessdata');
    const tessdataDist = path.join(DIST_TESSERACT, 'tessdata');
    
    try {
        console.log('\n📦 Copying language data (this may take a moment)...');
        await copyDir(tessdataSource, tessdataDest);
        await copyDir(tessdataSource, tessdataDist);
        console.log('  ✓ Copied tessdata/');
    } catch (err) {
        console.error('❌ Error copying tessdata:', err.message);
    }
    
    console.log('\n✅ Tesseract setup complete!');
    console.log(`   Build resources: ${BUILD_RESOURCES}`);
    console.log(`   Dist: ${DIST_TESSERACT}`);
}

async function copyDir(src, dest) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });

    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            // Skip unnecessary folders
            if (entry.name.startsWith('.') || entry.name === '__pycache__') continue;
            await copyDir(srcPath, destPath);
        } else {
            // Only copy essential files
            if (entry.name.endsWith('.traineddata') || 
                entry.name.endsWith('.bin') ||
                entry.name.endsWith('.params') ||
                entry.name.endsWith('.inttemp') ||
                entry.name.endsWith('.unicharset')) {
                await fs.copyFile(srcPath, destPath);
            }
        }
    }
}

// Run setup
extractTesseract().catch((error) => {
    console.error('❌ Setup failed:', error);
    process.exit(1);
});
