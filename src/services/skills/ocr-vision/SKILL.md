---
name: ocr-vision
version: 1.0.0
description: Optical Character Recognition and Image Analysis for extracting text, tables, and data from images
author: Omniclaw Team
category: image-processing
tags: [ocr, vision, image, text-extraction, document, analysis, automation]
---

# OCR & Vision Skills

This skill provides comprehensive optical character recognition (OCR) and image analysis capabilities for OmniClaw. It enables non-vision AI models to process and understand visual content including scanned documents, screenshots, photos, charts, and tables.

## Capabilities

### 1. Text Extraction (OCR)
Extract text from images using advanced OCR technology powered by Tesseract.

**Use Cases:**
- Scanned PDF documents
- Screenshots with text
- Photos of signs, labels, documents
- Receipts and invoices
- Business cards
- Historical documents

### 2. Image Analysis
Analyze image metadata, dimensions, colors, and detect image types.

**Use Cases:**
- Identify screenshots vs photographs
- Detect document images
- Extract color palettes
- Get image dimensions and format

### 3. Table Extraction
Extract structured table data from images containing spreadsheets, data tables, or grids.

**Use Cases:**
- Financial statements in images
- Data tables in screenshots
- Spreadsheet exports as images
- Forms with grid layouts

### 4. AI Image Description
Generate detailed text descriptions of images using vision-capable AI models.

**Use Cases:**
- Enable non-vision models to understand images
- Describe charts and graphs
- Identify objects and scenes
- Analyze complex visual content

## Tools

### `ocrExtractText`

Extract text from an image using OCR.

**Parameters:**
- `imagePath` (string, required): Path to the image file
- `language` (string, optional): OCR language code (default: 'eng')
- `preprocess` (boolean, optional): Apply image preprocessing to improve accuracy
- `getBlocks` (boolean, optional): Return text blocks with bounding box positions

**Example:**
```json
{
  "tool": "ocrExtractText",
  "args": {
    "imagePath": "C:/Documents/scanned_contract.png",
    "preprocess": true,
    "getBlocks": false
  }
}
```

**Returns:**
```json
{
  "text": "Extracted text content...",
  "language": "eng",
  "confidence": 0.95,
  "blocks": [
    {
      "text": "Line of text",
      "boundingBox": { "x": 100, "y": 50, "width": 200, "height": 20 },
      "confidence": 0.98
    }
  ]
}
```

### `imageAnalyze`

Analyze image metadata and characteristics.

**Parameters:**
- `imagePath` (string, required): Path to the image file

**Example:**
```json
{
  "tool": "imageAnalyze",
  "args": {
    "imagePath": "C:/Screenshots/app_screenshot.png"
  }
}
```

**Returns:**
```json
{
  "description": "Image: PNG format, RGBA color mode",
  "dimensions": { "width": 1920, "height": 1080 },
  "fileType": "png",
  "fileSize": 245678,
  "colors": ["rgb(255,255,255)", "rgb(0,0,0)", "rgb(41,128,185)"],
  "isScreenshot": true,
  "isDocument": false,
  "detectedObjects": []
}
```

### `extractTableFromImage`

Extract structured table data from an image.

**Parameters:**
- `imagePath` (string, required): Path to the image containing a table

**Example:**
```json
{
  "tool": "extractTableFromImage",
  "args": {
    "imagePath": "C:/Documents/financial_table.jpg"
  }
}
```

**Returns:**
```json
{
  "headers": ["Quarter", "Revenue", "Expenses", "Profit"],
  "rows": [
    ["Q1 2024", "$1.2M", "$800K", "$400K"],
    ["Q2 2024", "$1.5M", "$900K", "$600K"]
  ],
  "confidence": 0.87,
  "sourceImage": "C:/Documents/financial_table.jpg"
}
```

### `describeImage`

Generate AI-powered description of image content.

**Parameters:**
- `imagePath` (string, required): Path to the image file
- `detailLevel` (string, optional): 'low' or 'high' (default: 'low')
- `focusOn` (string, optional): What to focus on - 'general', 'text', 'data', or 'objects'

**Example:**
```json
{
  "tool": "describeImage",
  "args": {
    "imagePath": "C:/Research/chart_analysis.png",
    "detailLevel": "high",
    "focusOn": "data"
  }
}
```

**Returns:**
```json
{
  "imageData": "data:image/png;base64,...",
  "prompt": "Analyze this image for any charts, graphs, tables, or data visualizations...",
  "instructions": "Send this image data to a vision-capable AI model..."
}
```

## Installation Requirements

This skill requires Python with the following packages:

```bash
pip install pytesseract pillow opencv-python pandas numpy
```

Also requires Tesseract OCR engine installed on the system:
- **Windows**: Download from https://github.com/UB-Mannheim/tesseract/wiki
- **macOS**: `brew install tesseract`
- **Linux**: `sudo apt-get install tesseract-ocr`

## Usage Examples

### Example 1: Extract Text from Scanned Document

**User:** "Extract all the text from this scanned contract I uploaded."

**Agent:** (uses ocrExtractText)
```python
# Agent calls:
ocrExtractText(imagePath="C:/Users/.../contract_scan.png", preprocess=True)
```

### Example 2: Analyze Screenshot

**User:** "What kind of image is this? Is it a screenshot?"

**Agent:** (uses imageAnalyze)
```python
# Agent calls:
imageAnalyze(imagePath="C:/Screenshots/.../app.png")
```

### Example 3: Extract Data Table

**User:** "Get the data from this financial table image."

**Agent:** (uses extractTableFromImage)
```python
# Agent calls:
extractTableFromImage(imagePath="C:/Documents/.../table.png")
```

### Example 4: Describe Complex Image

**User:** "Describe what's shown in this chart for my presentation notes."

**Agent:** (uses describeImage with vision AI)
```python
# Agent calls:
describeImage(
  imagePath="C:/Presentations/.../chart.png",
  detailLevel="high",
  focusOn="data"
)
```

## Integration with Computer Use

This skill works seamlessly with the `computer-use` skill for automated workflows:

1. **Capture** → Use `screenCapture` to take a screenshot
2. **Analyze** → Use `ocrExtractText` to read text from the screenshot
3. **Act** → Use `mouseMove`/`keyboardType` based on extracted information

**Example Workflow:**
```
1. Capture screen: screenCapture()
2. Read error message: ocrExtractText(screenshot_path)
3. Type solution: keyboardType("error resolution steps...")
```

## Best Practices

1. **Image Quality**: Higher resolution images produce better OCR results
2. **Preprocessing**: Enable preprocessing for low-quality or noisy images
3. **Language**: Specify the correct language for non-English text
4. **Tables**: Use `extractTableFromImage` instead of generic OCR for tabular data
5. **Complex Images**: Use `describeImage` for charts, graphs, or complex visuals

## Error Handling

The skill provides detailed error messages for common issues:

- **Missing Dependencies**: Lists required Python packages to install
- **File Not Found**: Clear path validation errors
- **Unsupported Format**: Lists supported image formats
- **Low Confidence**: Warns when OCR confidence is below threshold

## Limitations

- Handwritten text recognition is limited
- Very low resolution images may produce poor results
- Complex layouts may require manual review
- Table extraction works best with clear grid lines
- Non-Latin scripts may have lower accuracy

## Performance

- Typical OCR processing time: 1-3 seconds per page
- Table extraction: 2-5 seconds depending on complexity
- Image analysis: <1 second
- AI description: Depends on vision model response time

## Security Notes

- Images are processed locally using Python
- No external API calls for OCR (Tesseract is local)
- AI description sends image to configured vision provider
- Temporary files are cleaned up after processing

## Troubleshooting

### "Missing Python library" error
Install required packages:
```bash
pip install pytesseract pillow opencv-python pandas numpy
```

### "Tesseract not found" error
Install Tesseract OCR engine for your OS (see Installation Requirements above).

### Poor OCR accuracy
Try enabling preprocessing:
```json
{ "preprocess": true }
```

### Table extraction fails
Ensure the image has clear table borders and good contrast. Consider using `ocrExtractText` as fallback.

## Future Enhancements

- [ ] Support for handwritten text recognition
- [ ] Multi-language OCR in single image
- [ ] QR code and barcode detection
- [ ] Form field extraction
- [ ] Signature detection
- [ ] Improved table structure recognition
- [ ] Chart/graph data extraction

---

**Related Skills:**
- `computer-use`: For screenshot capture and automation
- `browser-use`: For web-based image processing
- `document-parser`: For PDF and document handling
