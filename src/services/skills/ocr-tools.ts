/**
 * OCR and Image Analysis Tools
 * Provides optical character recognition and visual data extraction for non-vision AI models
 * Uses Python with pytesseract, OpenCV, and PIL for image processing
 */

import type { ToolResult } from '../tools';
import { executeShellCommand } from '../shell/executor.ts';

// Node.js-only modules - these will only be used in main process
let path: typeof import('path');
let fs: typeof import('fs/promises');
let __dirname = '';

// Initialize Node.js modules only if running in Node/Electron main process
const isNode = typeof process !== 'undefined' && process?.versions?.node && typeof process.cwd === 'function';
if (isNode) {
    const _path = await import('path');
    const _fs = await import('fs/promises');
    path = _path;
    fs = _fs;
    // ES module equivalent of __dirname
    __dirname = _path.dirname(new URL('.', import.meta.url).pathname.replace(/^\/([a-zA-Z]:)/, '$1:/'));
}

// Tesseract installation paths (Windows)
const TESSERACT_PATHS = (isNode && path) ? [
    // Bundled Tesseract in Electron app
    (process as any).resourcesPath ? path.join((process as any).resourcesPath, 'tesseract', 'tesseract.exe') : '',
    path.join(__dirname, '..', '..', 'tesseract', 'tesseract.exe'),
    path.join(__dirname, 'tesseract', 'tesseract.exe'),
    // Standard installations
    'E:\\Code\\Code\\tesseract-5.5.2\\tesseract.exe',
    'C:\\Program Files\\Tesseract-OCR\\tesseract.exe',
    'C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe',
].filter(p => p !== '') : [];

export interface OcrResult {
    success: boolean;
    text: string;
    confidence?: number;
    language?: string;
    blocks?: OcrBlock[];
}

export interface OcrBlock {
    text: string;
    boundingBox?: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    confidence?: number;
    type: 'text' | 'number' | 'table' | 'checkbox' | 'signature';
}

export interface ImageAnalysisResult {
    success: boolean;
    description: string;
    colors?: string[];
    dimensions?: { width: number; height: number };
    fileType?: string;
    fileSize?: number;
    detectedObjects?: string[];
    text?: string;
    isDocument?: boolean;
    isScreenshot?: boolean;
}

export interface TableExtractionResult {
    success: boolean;
    headers: string[];
    rows: string[][];
    confidence: number;
    sourceImage: string;
    error?: string;
}

/**
 * Get Python executable path (bundled or system)
 */
async function getPythonPath(): Promise<string> {
    if (!isNode || !path) {
        return 'python'; // Fallback in non-Node environments
    }

    // Try bundled Python first
    const bundledPaths = [
        path.join(process.resourcesPath, 'python-ocr', 'python.exe'),
        path.join(__dirname, '..', '..', 'python-ocr', 'python.exe'),
        path.join(__dirname, 'python-ocr', 'python.exe'),
    ];

    for (const p of bundledPaths) {
        try {
            await fs.access(p);
            return p;
        } catch {
            // Not found, try next
        }
    }

    // Fall back to system Python
    return 'python';
}

/**
 * Find Tesseract executable path
 */
async function findTesseractPath(): Promise<string | null> {
    if (!isNode || !path || !fs) {
        return null; // Cannot find tesseract in browser/renderer
    }

    // Check if tesseract is in PATH first
    try {
        const result = await executeShellCommand('exec', {
            command: (typeof process !== 'undefined' && process.platform === 'win32') ? 'where' : 'which',
            args: ['tesseract'],
            timeout: 5000,
        });

        if (result.success && result.result?.stdout) {
            const lines = result.result.stdout.split('\n');
            if (lines.length > 0 && lines[0].trim()) {
                return lines[0].trim();
            }
        }
    } catch {
        // Not in PATH, continue to check known locations
    }

    // Check known installation paths
    for (const tesseractPath of TESSERACT_PATHS) {
        try {
            await fs.access(tesseractPath);
            return tesseractPath;
        } catch {
            // File doesn't exist, try next path
        }
    }

    return null;
}

/**
 * Extract text from image using OCR (Tesseract)
 */
export async function extractTextFromImage(
    imagePath: string,
    options?: {
        language?: string;
        preprocess?: boolean;
        getBlocks?: boolean;
    }
): Promise<ToolResult> {
    try {
        // Find Tesseract path
        const tesseractPath = await findTesseractPath();
        if (!tesseractPath) {
            return {
                success: false,
                result: null,
                error: 'Tesseract OCR not found. Please install from https://github.com/UB-Mannheim/tesseract/wiki or ensure it\'s in your PATH.',
            };
        }

        const pythonCode = `
import sys
import json
import os

try:
    import pytesseract
    from PIL import Image
    import cv2
    import numpy as np
    
    # Set Tesseract path
    pytesseract.pytesseract.tesseract_cmd = r"${tesseractPath.replace(/\\/g, '\\\\')}"
    
    # Load image
    img_path = "${imagePath.replace(/\\/g, '\\\\')}"
    
    if not os.path.exists(img_path):
        print(json.dumps({
            "success": False,
            "error": f"Image file not found: {img_path}"
        }))
        sys.exit(0)
    
    img = Image.open(img_path)
    
    # Preprocessing if requested
    ${options?.preprocess ? `
    img_array = cv2.imread(img_path)
    gray = cv2.cvtColor(img_array, cv2.COLOR_BGR2GRAY)
    # Apply thresholding to improve OCR accuracy
    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    img = Image.fromarray(thresh)
    ` : ''}
    
    # Set language
    lang = "${options?.language || 'eng'}"
    
    # Get OCR config
    config = '--oem 3 --psm 6'
    
    # Perform OCR
    if ${!!options?.getBlocks}:
        # Get detailed data with bounding boxes
        data = pytesseract.image_to_data(img, lang=lang, config=config, output_type=pytesseract.Output.DICT)
        
        # Process blocks
        blocks = []
        n_boxes = len(data['level'])
        current_text = ""
        current_box = None
        
        for i in range(n_boxes):
            if int(data['conf'][i]) > 0:
                text = data['text'][i].strip()
                if text:
                    block = {
                        "text": text,
                        "boundingBox": {
                            "x": int(data['left'][i]),
                            "y": int(data['top'][i]),
                            "width": int(data['width'][i]),
                            "height": int(data['height'][i])
                        },
                        "confidence": int(data['conf'][i]),
                        "type": "text"
                    }
                    blocks.append(block)
        
        result = {
            "text": pytesseract.image_to_string(img, lang=lang, config=config),
            "blocks": blocks,
            "language": lang,
            "success": True
        }
    else:
        # Simple text extraction
        text = pytesseract.image_to_string(img, lang=lang, config=config)
        result = {
            "text": text.strip(),
            "language": lang,
            "success": True
        }
    
    print(json.dumps(result))
    
except ImportError as e:
    print(json.dumps({
        "success": False,
        "error": f"Missing Python library: {str(e)}. Please install: pip install pytesseract pillow opencv-python",
        "installation": "pip install pytesseract pillow opencv-python numpy"
    }))
except Exception as e:
    print(json.dumps({
        "success": False,
        "error": str(e)
    }))
`;

        const pythonPath = await getPythonPath();
        const result = await executeShellCommand('exec', {
            command: pythonPath,
            args: ['-c', pythonCode],
            timeout: 30000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Python execution failed',
            };
        }

        // Parse the JSON output from stdout
        const output = result.result?.stdout || '';
        const jsonMatch = output.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return {
                success: false,
                result: null,
                error: 'Failed to parse OCR output',
            };
        }

        const ocrResult: OcrResult = JSON.parse(jsonMatch[0]);

        if (!ocrResult.success) {
            return {
                success: false,
                result: null,
                error: ocrResult.text || 'OCR processing failed',
            };
        }

        return {
            success: true,
            result: ocrResult,
            error: undefined,
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to extract text from image',
        };
    }
}

/**
 * Analyze image metadata and content
 */
export async function analyzeImage(imagePath: string): Promise<ToolResult> {
    try {
        const pythonCode = `
import sys
import json

try:
    from PIL import Image
    import os
    
    img_path = "${imagePath.replace(/\\/g, '\\\\')}"
    
    # Check if file exists
    if not os.path.exists(img_path):
        print(json.dumps({
            "success": False,
            "error": f"Image file not found: {img_path}"
        }))
        sys.exit(0)
    
    # Open image
    img = Image.open(img_path)
    
    # Get basic info
    width, height = img.size
    format = img.format
    mode = img.mode
    
    # Get file size
    file_size = os.path.getsize(img_path)
    
    # Analyze colors (dominant colors)
    img_resized = img.resize((50, 50))
    colors = img_resized.getcolors(256)
    if colors:
        sorted_colors = sorted(colors, key=lambda x: x[0], reverse=True)
        dominant_colors = [rgb for count, rgb in sorted_colors[:5]]
    else:
        dominant_colors = []
    
    # Detect if it's likely a screenshot
    is_screenshot = False
    if width >= 1920 or height >= 1080:
        is_screenshot = True
    
    # Detect if it's likely a document
    is_document = False
    aspect_ratio = width / height if height > 0 else 1
    if 0.7 < aspect_ratio < 0.9 and height > width:
        is_document = True
    
    result = {
        "success": True,
        "description": f"Image: {format} format, {mode} color mode",
        "dimensions": {
            "width": width,
            "height": height
        },
        "fileType": format.lower() if format else "unknown",
        "fileSize": file_size,
        "colors": [f"rgb({r},{g},{b})" for r, g, b in dominant_colors],
        "isScreenshot": is_screenshot,
        "isDocument": is_document,
        "detectedObjects": []
    }
    
    print(json.dumps(result))
    
except ImportError as e:
    print(json.dumps({
        "success": False,
        "error": f"Missing Python library: {str(e)}. Please install: pip install pillow",
        "installation": "pip install pillow"
    }))
except Exception as e:
    print(json.dumps({
        "success": False,
        "error": str(e)
    }))
`;

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeout: 30000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Python execution failed',
            };
        }

        const output = result.result?.stdout || '';
        const jsonMatch = output.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return {
                success: false,
                result: null,
                error: 'Failed to parse image analysis output',
            };
        }

        const analysisResult: ImageAnalysisResult = JSON.parse(jsonMatch[0]);

        if (!analysisResult.success) {
            return {
                success: false,
                result: null,
                error: analysisResult.description || 'Image analysis failed',
            };
        }

        return {
            success: true,
            result: analysisResult,
            error: undefined,
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to analyze image',
        };
    }
}

/**
 * Extract table from image
 */
export async function extractTableFromImage(imagePath: string): Promise<ToolResult> {
    try {
        const pythonCode = `
import sys
import json

try:
    import cv2
    import numpy as np
    import pandas as pd
    import pytesseract
    from PIL import Image
    
    img_path = "${imagePath.replace(/\\/g, '\\\\')}"
    
    # Load image
    img = cv2.imread(img_path)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    
    # Threshold to get table structure
    _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    
    # Detect horizontal and vertical lines
    horizontal_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (40, 1))
    vertical_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 40))
    
    horizontal_lines = cv2.morphologyEx(thresh, cv2.MORPH_OPEN, horizontal_kernel, iterations=2)
    vertical_lines = cv2.morphologyEx(thresh, cv2.MORPH_OPEN, vertical_kernel, iterations=2)
    
    # Combine lines
    table_structure = cv2.addWeighted(horizontal_lines, 0.5, vertical_lines, 0.5, 0)
    _, table_structure = cv2.threshold(table_structure, 10, 255, cv2.THRESH_BINARY)
    
    # Find contours to detect cells
    contours, _ = cv2.findContours(table_structure.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    
    # Get bounding boxes of cells
    cells = []
    for cnt in contours:
        x, y, w, h = cv2.boundingRect(cnt)
        if w > 50 and h > 20:  # Filter small contours
            cells.append((x, y, w, h))
    
    # Sort cells top-to-bottom, then left-to-right
    cells.sort(key=lambda k: (k[1] // 50 * 50, k[0]))
    
    # Extract text from each cell
    extracted_data = []
    for x, y, w, h in cells:
        cell_img = gray[y:y+h, x:x+w]
        text = pytesseract.image_to_string(cell_img, config='--psm 7').strip()
        if text:
            extracted_data.append(text)
    
    # Try to organize into rows and columns
    # Simple heuristic: group by y-coordinate
    if len(extracted_data) > 0:
        # Assume first row is headers
        # This is a simplified approach - production would use more sophisticated table detection
        rows = []
        current_row = []
        prev_y = None
        
        for x, y, w, h in cells:
            cell_img = gray[y:y+h, x:x+w]
            text = pytesseract.image_to_string(cell_img, config='--psm 7').strip()
            if text:
                if prev_y is None or abs(y - prev_y) > 10:
                    if current_row:
                        rows.append(current_row)
                    current_row = [text]
                else:
                    current_row.append(text)
                prev_y = y
        
        if current_row:
            rows.append(current_row)
        
        if len(rows) > 0:
            result = {
                "success": True,
                "headers": rows[0] if rows else [],
                "rows": rows[1:] if len(rows) > 1 else [],
                "confidence": 0.75,  # Estimated confidence
                "sourceImage": img_path
            }
        else:
            result = {
                "success": False,
                "error": "No table structure detected in image"
            }
    else:
        result = {
            "success": False,
            "error": "No text detected in table cells"
        }
    
    print(json.dumps(result))
    
except ImportError as e:
    print(json.dumps({
        "success": False,
        "error": f"Missing Python library: {str(e)}. Please install: pip install opencv-python pandas pytesseract pillow numpy",
        "installation": "pip install opencv-python pandas pytesseract pillow numpy"
    }))
except Exception as e:
    print(json.dumps({
        "success": False,
        "error": str(e)
    }))
`;

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeout: 30000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Python execution failed',
            };
        }

        const output = result.result?.stdout || '';
        const jsonMatch = output.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return {
                success: false,
                result: null,
                error: 'Failed to parse table extraction output',
            };
        }

        const tableResult: TableExtractionResult = JSON.parse(jsonMatch[0]);

        if (!tableResult.success) {
            return {
                success: false,
                result: null,
                error: (typeof tableResult.rows === 'string' ? tableResult.rows : tableResult.error) || 'Table extraction failed',
            };
        }

        return {
            success: true,
            result: tableResult,
            error: undefined,
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to extract table from image',
        };
    }
}

/**
 * Verify OCR setup and dependencies
 */
export async function verifyOcrSetup(): Promise<ToolResult> {
    try {
        const tesseractPath = await findTesseractPath();

        if (!tesseractPath) {
            return {
                success: false,
                result: null,
                error: 'Tesseract OCR not found. Please install from https://github.com/UB-Mannheim/tesseract/wiki',
            };
        }

        // Check Python packages
        const pythonCode = `
import json
import sys

try:
    import pytesseract
    from PIL import Image
    import cv2
    import numpy as np
    
    # Get versions
    result = {
        "success": True,
        "tesseractPath": "${tesseractPath.replace(/\\/g, '\\\\')}",
        "pytesseractVersion": pytesseract.__version__,
        "pillowVersion": Image.__version__ if hasattr(Image, '__version__') else "unknown",
        "opencvVersion": cv2.__version__,
        "numpyVersion": np.__version__,
        "tesseractVersion": str(pytesseract.get_tesseract_version())
    }
    print(json.dumps(result))
except ImportError as e:
    print(json.dumps({
        "success": False,
        "error": f"Missing Python library: {str(e)}",
        "installation": "pip install pytesseract pillow opencv-python numpy"
    }))
`;

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeout: 10000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Failed to verify OCR setup',
            };
        }

        const output = result.result?.stdout || '';
        const jsonMatch = output.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return {
                success: false,
                result: null,
                error: 'Failed to parse verification output',
            };
        }

        const setupResult = JSON.parse(jsonMatch[0]);

        return {
            success: setupResult.success,
            result: setupResult,
            error: setupResult.error,
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to verify OCR setup',
        };
    }
}

/**
 * Describe image content using AI vision model (fallback for non-vision models)
 * This uses a vision-capable AI to generate a text description
 */
export async function describeImageWithAI(
    imagePath: string,
    options?: {
        detailLevel?: 'low' | 'high';
        focusOn?: 'general' | 'text' | 'data' | 'objects';
    }
): Promise<ToolResult> {
    try {
        // Read the image file as base64
        if (typeof window === 'undefined' || !window.electronAPI) {
            return {
                success: false,
                result: null,
                error: 'Image description requires Electron environment',
            };
        }

        const fsResult = await window.electronAPI.fsReadFileBinary(imagePath);

        if (!fsResult.success || !fsResult.buffer) {
            return {
                success: false,
                result: null,
                error: fsResult.error || 'Failed to read image file',
            };
        }

        const base64Data = fsResult.buffer;
        const mimeType = imagePath.toLowerCase().endsWith('.png') ? 'image/png' :
            imagePath.toLowerCase().endsWith('.jpg') || imagePath.toLowerCase().endsWith('.jpeg') ? 'image/jpeg' :
                'image/png';

        // Create a prompt for AI vision model
        const focusPrompt = {
            general: 'Describe this image in detail, including objects, people, text, colors, and overall composition.',
            text: 'Focus on extracting and describing any text visible in this image. Transcribe all readable text.',
            data: 'Analyze this image for any charts, graphs, tables, or data visualizations. Describe the data shown.',
            objects: 'Identify and list all objects, elements, and components visible in this image.'
        };

        const detailInstruction = options?.detailLevel === 'high'
            ? 'Provide a very detailed and comprehensive description.'
            : 'Provide a concise but informative description.';

        const aiPrompt = `${focusPrompt[options?.focusOn || 'general']} ${detailInstruction}`;

        // Return the image data and prompt for the AI to process
        // The actual AI call will be made by the agent service
        return {
            success: true,
            result: {
                imageData: `data:${mimeType};base64,${base64Data}`,
                prompt: aiPrompt,
                imagePath,
                instructions: 'Send this image data to a vision-capable AI model (Gemini, GPT-4V, Claude) with the provided prompt to get a description.',
            },
            error: undefined,
        };

    } catch (error: any) {
        return {
            success: false,
            result: null,
            error: error.message || 'Failed to prepare image for AI description',
        };
    }
}
