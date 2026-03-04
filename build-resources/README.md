# Build Resources

This directory contains scripts and resources for building OmniClaw with bundled dependencies.

## Scripts

### `setup-tesseract.js`
Downloads or locates Tesseract OCR installation and copies it to the build directory.

**Usage:**
```bash
node build-resources/setup-tesseract.js
```

**What it does:**
1. Searches for Tesseract in common installation paths
2. Copies tesseract.exe and required DLLs
3. Copies tessdata/ language files
4. Places files in `build-resources/tesseract/` and `dist-electron/tesseract/`

### `copy-tesseract.js` (legacy)
Older script that assumes Tesseract is already installed at a known path.

### `bundle-python-ocr.py`
Installs Python OCR dependencies to a portable location.

**Usage:**
```bash
python build-resources/bundle-python-ocr.py
```

**What it does:**
1. Creates `build-resources/python-ocr/site-packages/`
2. Installs: pytesseract, pillow, opencv-python-headless, pandas, numpy
3. Creates launcher script for OCR execution
4. Copies to `dist-electron/python-ocr/`

## Manual Setup

If the automated scripts don't work, you can manually set up Tesseract:

### Windows

1. Download Tesseract installer:
   - https://github.com/UB-Mannheim/tesseract/releases/download/v5.5.0/tesseract-ocr-w64-setup-5.5.0.20241224.exe

2. Run installer (default location: `C:\Program Files\Tesseract-OCR`)

3. Copy these files to `build-resources/tesseract/`:
   ```
   tesseract.exe
   tesseract.exe.manifest
   *.dll (all DLL files)
   tessdata/ (entire folder)
   ```

### macOS

1. Install via Homebrew:
   ```bash
   brew install tesseract
   ```

2. Update `ocr-tools.ts` to use macOS paths

### Linux

1. Install via package manager:
   ```bash
   sudo apt-get install tesseract-ocr libtesseract-dev
   ```

2. Update build scripts for Linux paths

## Build Process

### Full Build (Recommended)

```bash
# Clean previous builds
npm run clean

# Bundle all dependencies
npm run bundle-deps

# Build Electron app
npm run electron:build
```

### Development Build

```bash
# Quick build without bundling (uses system Tesseract)
npm run electron:pack
```

### Production Build

```bash
# Full build with all dependencies bundled
npm run electron:build:win  # Windows
npm run electron:build:mac  # macOS
npm run electron:build:linux  # Linux
```

## Troubleshooting

### "Tesseract not found"

Run setup script:
```bash
node build-resources/setup-tesseract.js
```

Or install Tesseract manually (see above).

### "Missing Python library"

Install Python packages:
```bash
python build-resources/bundle-python-ocr.py
```

Or install manually:
```bash
pip install pytesseract pillow opencv-python-headless pandas numpy
```

### Build fails with permission errors

1. Close running instances of the app
2. Clean build directory:
   ```bash
   npm run clean
   ```
3. Re-run build

## File Structure

```
build-resources/
├── README.md                    # This file
├── setup-tesseract.js          # Tesseract setup script
├── copy-tesseract.js           # Legacy copy script
├── bundle-python-ocr.py        # Python bundling script
├── entitlements.mac.plist      # macOS entitlements
├── installer.nsh               # NSIS installer script
├── LICENSE.txt                 # License file
├── tesseract/                  # Bundled Tesseract (after setup)
│   ├── tesseract.exe
│   ├── *.dll
│   └── tessdata/
└── python-ocr/                 # Bundled Python (after bundling)
    └── site-packages/
```

## Environment Variables

Optional environment variables to customize build:

- `TESSERACT_PATH` - Path to Tesseract installation
- `PYTHON_PATH` - Path to Python executable
- `BUILD_RESOURCES_DIR` - Custom build resources directory

## Version Information

- **Tesseract**: v5.5.0
- **Python Packages**: Latest compatible versions
- **Electron**: As specified in package.json

## Next Steps

After running setup scripts:

1. Verify files exist:
   ```bash
   ls build-resources/tesseract/
   ls build-resources/python-ocr/
   ```

2. Build the app:
   ```bash
   npm run electron:build
   ```

3. Test unpackaged build:
   ```bash
   cd dist-electron/win-unpacked
   ./electron.exe
   ```

4. Verify OCR works:
   - Ask: "Verify OCR setup"
   - Test with sample image

---

For more information, see:
- `../ELECTRON_BUILD_GUIDE.md` - Complete build guide
- `../OCR_SETUP.md` - User setup instructions
- `../docs/OCR_VISION_GUIDE.md` - Technical documentation
