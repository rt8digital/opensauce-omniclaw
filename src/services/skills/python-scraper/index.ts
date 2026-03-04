/**
 * Python Web Scraper Skill Implementation
 * Handles web scraping using Python via shell execution
 */

import type { SkillToolResult } from '../types.ts';
import { executeShellCommand } from '../../shell/executor.ts';

export interface ScrapeWebsiteParams {
    url: string;
    extractType: 'text' | 'links' | 'images' | 'tables' | 'numbers' | 'custom';
    selector?: string;
    customCode?: string;
    headers?: Record<string, string>;
    timeout?: number;
}

export interface ScrapeMultipleParams {
    urls: string[];
    extractType: 'text' | 'links' | 'numbers' | 'custom';
    selector?: string;
    maxConcurrency?: number;
}

export interface ExtractNumbersParams {
    url: string;
    numberPattern?: string;
    selector?: string;
    format?: 'integer' | 'float' | 'currency' | 'percentage';
}

export interface RunPythonScraperParams {
    code: string;
    saveResults?: boolean;
    outputFormat?: 'json' | 'csv' | 'txt';
}

/**
 * Generate Python code for website scraping
 */
function generateScrapeCode(params: ScrapeWebsiteParams): string {
    const { url, extractType, selector, timeout = 30 } = params;

    const headers = params.headers || {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    };

    const baseCode = `
import requests
from bs4 import BeautifulSoup
import json
import re
import sys

url = "${url}"
headers = ${JSON.stringify(headers).replace(/"/g, '"')}
timeout = ${timeout}

try:
    response = requests.get(url, headers=headers, timeout=timeout)
    response.raise_for_status()
    soup = BeautifulSoup(response.content, 'html.parser')
    
    result = {}
`;

    let extractionCode = '';

    switch (extractType) {
        case 'text':
            extractionCode = `
    # Extract all text content
    ${selector ? `content = soup.select_one('${selector}')` : `content = soup.find('body')`}
    if content:
        # Remove script and style elements
        for script in content.find_all(["script", "style"]):
            script.decompose()
        text = content.get_text(separator='\\n', strip=True)
        result = {
            "url": url,
            "extracted_text": text[:5000],  # Limit to 5000 chars
            "total_length": len(text),
            "success": True
        }
    else:
        result = {"error": "Content not found with selector", "success": False}
`;
            break;

        case 'links':
            extractionCode = `
    # Extract all links
    ${selector ? `container = soup.select_one('${selector}')` : `container = soup`}
    if container:
        links = []
        for a in container.find_all('a', href=True):
            links.append({
                "text": a.get_text(strip=True)[:100],
                "href": a['href'],
                "title": a.get('title', '')
            })
        result = {
            "url": url,
            "links": links[:50],  # Limit to 50 links
            "total_count": len(links),
            "success": True
        }
    else:
        result = {"error": "Container not found", "success": False}
`;
            break;

        case 'images':
            extractionCode = `
    # Extract all images
    ${selector ? `container = soup.select_one('${selector}')` : `container = soup`}
    if container:
        images = []
        for img in container.find_all('img'):
            images.append({
                "src": img.get('src', ''),
                "alt": img.get('alt', ''),
                "title": img.get('title', '')
            })
        result = {
            "url": url,
            "images": images[:30],
            "total_count": len(images),
            "success": True
        }
    else:
        result = {"error": "Container not found", "success": False}
`;
            break;

        case 'tables':
            extractionCode = `
    # Extract all tables
    tables = []
    ${selector ? `table_elements = soup.select('${selector}')` : `table_elements = soup.find_all('table')`}
    
    for table in table_elements[:5]:  # Limit to 5 tables
        rows = []
        for tr in table.find_all('tr'):
            row = [td.get_text(strip=True) for td in tr.find_all(['td', 'th'])]
            if row:
                rows.append(row)
        if rows:
            tables.append(rows)
    
    result = {
        "url": url,
        "tables": tables,
        "table_count": len(tables),
        "success": True
    }
`;
            break;

        case 'numbers':
            extractionCode = `
    # Extract numbers from the page
    ${selector ? `content = soup.select_one('${selector}')` : `content = soup.find('body')`}
    if content:
        text = content.get_text()
        # Find all numbers (integers, floats, currency, percentages)
        numbers = re.findall(r'[$€£]?\\s*[\\d,]+(?:\\.\\d+)?\\s*%?', text)
        # Clean and convert
        cleaned = []
        for num in numbers[:100]:
            cleaned_num = num.replace(',', '').replace('$', '').replace('€', '').replace('£', '').replace('%', '').strip()
            try:
                if '.' in cleaned_num:
                    cleaned.append(float(cleaned_num))
                else:
                    cleaned.append(int(cleaned_num))
            except:
                pass
        result = {
            "url": url,
            "numbers_found": cleaned,
            "raw_numbers": numbers[:50],
            "count": len(cleaned),
            "success": True
        }
    else:
        result = {"error": "Content not found", "success": False}
`;
            break;

        case 'custom':
            extractionCode = params.customCode || `
    # Custom extraction - implement your logic here
    result = {"message": "Custom extraction not provided", "success": False}
`;
            break;
    }

    const endCode = `
    print(json.dumps(result, indent=2, default=str))
    
except requests.exceptions.RequestException as e:
    print(json.dumps({"error": str(e), "success": False}, indent=2))
except Exception as e:
    print(json.dumps({"error": f"Unexpected error: {str(e)}", "success": False}, indent=2))
`;

    return baseCode + extractionCode + endCode;
}

/**
 * Generate Python code for extracting numbers specifically
 */
function generateNumberExtractionCode(params: ExtractNumbersParams): string {
    const { url, numberPattern = '', selector, format = 'float' } = params;

    let formatRegex = '';
    switch (format) {
        case 'integer':
            formatRegex = 'r"\\b\\d+\\b"';
            break;
        case 'float':
            formatRegex = 'r"\\b\\d+(?:\\.\\d+)?\\b"';
            break;
        case 'currency':
            formatRegex = 'r"[$€£]\\s*[\\d,]+(?:\\.\\d{2})?"';
            break;
        case 'percentage':
            formatRegex = 'r"\\b\\d+(?:\\.\\d+)?\\s*%"';
            break;
        default:
            formatRegex = 'r"[$€£]?\\s*[\\d,]+(?:\\.\\d+)?\\s*%?"';
    }

    return `
import requests
from bs4 import BeautifulSoup
import json
import re

url = "${url}"
number_pattern = "${numberPattern}"

headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
}

try:
    response = requests.get(url, headers=headers, timeout=30)
    response.raise_for_status()
    soup = BeautifulSoup(response.content, 'html.parser')
    
    ${selector ? `content = soup.select_one('${selector}')` : `content = soup.find('body')`}
    
    if content:
        text = content.get_text()
        
        # Extract numbers using regex
        numbers = re.findall(${formatRegex}, text)
        
        # Clean the numbers
        cleaned_numbers = []
        for num in numbers:
            # Remove currency symbols and %
            clean = num.replace('$', '').replace('€', '').replace('£', '').replace('%', '').replace(',', '').strip()
            try:
                if '.' in clean:
                    cleaned_numbers.append(float(clean))
                else:
                    cleaned_numbers.append(int(clean))
            except:
                pass
        
        # If pattern specified, try to find context
        context = []
        if number_pattern:
            # Look for the pattern near numbers
            lines = text.split('\\n')
            for line in lines:
                if number_pattern.lower() in line.lower():
                    nums_in_line = re.findall(${formatRegex}, line)
                    if nums_in_line:
                        context.append({
                            "line": line.strip()[:200],
                            "numbers": nums_in_line[:5]
                        })
        
        result = {
            "url": url,
            "format": "${format}",
            "numbers_found": cleaned_numbers[:100],
            "unique_count": len(set(cleaned_numbers)),
            "context_matches": context[:10],
            "success": True
        }
    else:
        result = {"error": "Content not found with selector", "success": False}
    
    print(json.dumps(result, indent=2, default=str))
    
except Exception as e:
    print(json.dumps({"error": str(e), "success": False}, indent=2))
`;
}

/**
 * Scrape a single website
 */
export async function scrapeWebsite(params: ScrapeWebsiteParams): Promise<SkillToolResult> {
    try {
        const pythonCode = generateScrapeCode(params);

        // Execute Python code via shell
        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeoutMs: 60000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || 'Failed to execute Python scraper',
            };
        }

        // Parse the JSON output
        try {
            const output = result.result?.stdout || '';
            const jsonMatch = output.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                return {
                    success: parsed.success !== false,
                    result: parsed,
                    error: parsed.error,
                };
            }
            return {
                success: true,
                result: { raw_output: output },
            };
        } catch (parseError) {
            return {
                success: true,
                result: { raw_output: result.result?.stdout },
            };
        }
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Unknown error during scraping',
        };
    }
}

/**
 * Scrape multiple URLs
 */
export async function scrapeMultiple(params: ScrapeMultipleParams): Promise<SkillToolResult> {
    try {
        const { urls, extractType, selector, maxConcurrency = 5 } = params;

        const pythonCode = `
import requests
from bs4 import BeautifulSoup
import json
import concurrent.futures
import re

urls = ${JSON.stringify(urls)}
extract_type = "${extractType}"
selector = ${selector ? `"${selector}"` : 'None'}
max_workers = ${maxConcurrency}

def scrape_single(url):
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
        response = requests.get(url, headers=headers, timeout=30)
        response.raise_for_status()
        soup = BeautifulSoup(response.content, 'html.parser')
        
        result = {"url": url, "success": True}
        
        if extract_type == "text":
            content = soup.find('body')
            if content:
                for script in content.find_all(["script", "style"]):
                    script.decompose()
                result["text"] = content.get_text(separator='\\n', strip=True)[:3000]
        
        elif extract_type == "links":
            links = []
            for a in soup.find_all('a', href=True):
                links.append({"text": a.get_text(strip=True)[:50], "href": a['href']})
            result["links"] = links[:20]
        
        elif extract_type == "numbers":
            text = soup.get_text()
            numbers = re.findall(r'\\d+(?:\\.\\d+)?', text)
            result["numbers"] = [float(n) if '.' in n else int(n) for n in numbers[:50]]
        
        return result
        
    except Exception as e:
        return {"url": url, "success": False, "error": str(e)}

results = []
with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
    future_to_url = {executor.submit(scrape_single, url): url for url in urls}
    for future in concurrent.futures.as_completed(future_to_url):
        results.append(future.result())

print(json.dumps({
    "results": results,
    "total": len(urls),
    "successful": sum(1 for r in results if r.get("success")),
    "failed": sum(1 for r in results if not r.get("success"))
}, indent=2))
`;

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeoutMs: 120000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error,
            };
        }

        try {
            const output = result.result?.stdout || '';
            const jsonMatch = output.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                return {
                    success: true,
                    result: parsed,
                };
            }
        } catch (e) {
            // Fallback to raw output
        }

        return {
            success: true,
            result: { raw_output: result.result?.stdout },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}

/**
 * Extract numbers from a website
 */
export async function extractNumbers(params: ExtractNumbersParams): Promise<SkillToolResult> {
    try {
        const pythonCode = generateNumberExtractionCode(params);

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', pythonCode],
            timeoutMs: 60000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error,
            };
        }

        try {
            const output = result.result?.stdout || '';
            const jsonMatch = output.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                return {
                    success: parsed.success !== false,
                    result: parsed,
                    error: parsed.error,
                };
            }
        } catch (e) {
            // Fallback
        }

        return {
            success: true,
            result: { raw_output: result.result?.stdout },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}

/**
 * Run a custom Python scraping script
 */
export async function runPythonScraper(params: RunPythonScraperParams): Promise<SkillToolResult> {
    try {
        const { code, saveResults = false, outputFormat = 'json' } = params;

        // Wrap user code with common imports and error handling
        const wrappedCode = `
import requests
    from bs4 import BeautifulSoup
import json
import re
import sys
import os

# User's custom code
${code}
`;

        const result = await executeShellCommand('exec', {
            command: 'python',
            args: ['-c', wrappedCode],
            timeoutMs: 120000,
        });

        if (!result.success) {
            return {
                success: false,
                result: null,
                error: result.error || result.result?.stderr,
            };
        }

        return {
            success: true,
            result: {
                stdout: result.result?.stdout,
                stderr: result.result?.stderr,
                exitCode: result.result?.exitCode,
                saved: saveResults,
                format: outputFormat,
            },
        };
    } catch (error) {
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}
