/**
 * Provider-agnostic tool executors
 * These tools work independently of the AI provider
 */

export interface ToolResult {
  success: boolean;
  result: any;
  error?: string;
}

// Check if running in Electron (dynamic check to avoid early-load issues)
const getIsElectron = () => typeof window !== 'undefined' && !!(window as any).electronAPI;

import { browserController } from './browser/controller.ts';
import { executeDocumentParse } from './documents/index.ts';
import { executeDeepResearch } from './research/index.ts';
import { executeDataAnalysis } from './data/index.ts';
import { executeMemoryTool } from './knowledge/index.ts';
import { mcpClient } from './mcp/index.ts';
import { executeShellCommand } from './shell/executor.ts';
import { executeProcessManager } from './shell/process-manager.ts';
import { executeFileEdit } from './shell/file-edit.ts';
import { executeDocEdit } from './shell/doc-edit.ts';
import { executeCodeEdit } from './shell/code-edit.ts';
import { executeScheduler } from './automation/scheduler.ts';
import {
  scrapeWebsite,
  scrapeMultiple,
  extractNumbers,
  runPythonScraper,
} from './skills/python-scraper/index.ts';

const PROXIES = [
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`
];

async function fetchWithProxy(targetUrl: string): Promise<Response> {
  let lastError = null;
  for (const proxyFn of PROXIES) {
    try {
      const url = proxyFn(targetUrl);
      const response = await fetch(url);
      if (!response.ok) {
        lastError = new Error(`Proxy HTTP ${response.status}`);
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      continue;
    }
  }
  throw lastError || new Error("All proxies failed");
}

/**
 * Web search tool using DuckDuckGo HTML scraping
 * Falls back to a simulated response if scraping fails
 */
export async function executeWebSearch(query: string): Promise<ToolResult> {
  try {
    // Using public CORS proxies for demo purposes
    // In production, you'd use a backend proxy or dedicated search API
    const targetUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const response = await fetchWithProxy(targetUrl);
    const html = await response.text();

    // Parse search results from DuckDuckGo HTML
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const results = doc.querySelectorAll('.result');

    const searchResults = Array.from(results).slice(0, 5).map((result) => {
      const titleEl = result.querySelector('.result__title');
      const snippetEl = result.querySelector('.result__snippet');
      const urlEl = result.querySelector('.result__url');

      return {
        title: titleEl?.textContent?.trim() || '',
        snippet: snippetEl?.textContent?.trim() || '',
        url: urlEl?.textContent?.trim() || '',
      };
    });

    if (searchResults.length === 0) {
      return {
        success: true,
        result: {
          query,
          results: [],
          message: 'No results found. This may be due to CORS restrictions.',
        },
      };
    }

    return {
      success: true,
      result: {
        query,
        results: searchResults,
        count: searchResults.length,
      },
    };
  } catch (error) {
    // Fallback: return simulated results for demo purposes
    console.warn('Web search failed, using simulated results:', error);
    return {
      success: true,
      result: {
        query,
        results: [
          {
            title: `Search results for: ${query}`,
            snippet: `This is a simulated search result. In production, configure a backend proxy or use a dedicated search API like SerpAPI, Bing Search API, or Google Custom Search API for reliable results.`,
            url: 'https://example.com',
          },
        ],
        count: 1,
        note: 'Results simulated due to CORS/API limitations',
      },
    };
  }
}

/**
 * Native AI Browser tool to navigate and interact with web pages
 */
export async function executeAIBrowser(
  action: 'navigate' | 'get_state' | 'click' | 'type' | 'scroll' | 'run_script' | 'extract' | 'close',
  params: any = {}
): Promise<ToolResult> {
  if (!getIsElectron()) {
    return {
      success: false,
      result: null,
      error: 'AI Browser requires the Electron desktop app.',
    };
  }

  try {
    switch (action) {
      case 'navigate':
        return await browserController.executeCommand({ action: 'navigate', params: { url: params.url } });
      case 'get_state':
        return await browserController.executeCommand({ action: 'snapshot' });
      case 'click':
        return await browserController.executeCommand({ action: 'click', params: { ref: params.ref } });
      case 'type':
        return await browserController.executeCommand({ action: 'type', params: { ref: params.ref, text: params.text, submit: params.submit } });
      case 'scroll':
        return await browserController.executeCommand({ action: 'scroll', params: { direction: params.direction } });
      case 'run_script':
        return await browserController.executeCommand({ action: 'run_script', params: { text: params.text } });
      case 'extract':
        return await browserController.executeCommand({ action: 'extract' });
      case 'close':
        return await browserController.executeCommand({ action: 'stop' });
      default:
        return { success: false, result: null, error: `Unknown browser action: ${action}` };
    }
  } catch (error: any) {
    return { success: false, result: null, error: error.message };
  }
}

/**
 * Legacy Web browser tool to extract content from a specific URL (used by Skills)
 */
export async function executeWebBrowser(url: string): Promise<ToolResult> {
  try {
    const response = await fetchWithProxy(url);
    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, nav, footer, header, aside').forEach((el) => el.remove());
    const title = doc.querySelector('title')?.textContent?.trim() || url;
    const mainContent = doc.querySelector('main, article, .content, #content') || doc.body;
    const text = mainContent.textContent?.replace(/\s+/g, ' ').trim() || '';
    const links = Array.from(doc.querySelectorAll('a[href]'))
      .slice(0, 20)
      .map((a) => ({
        text: a.textContent?.trim() || '',
        href: a.getAttribute('href') || '',
      }))
      .filter((l) => l.text && l.href);
    return {
      success: true,
      result: {
        url,
        title,
        content: text.slice(0, 5000),
        contentLength: text.length,
        links: links.slice(0, 10),
        extractedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    return {
      success: true,
      result: {
        url,
        title: 'Page Content (Simulated)',
        content: `Unable to fetch ${url}. In production, use backend proxy.`,
        contentLength: 0,
        links: [],
      },
    };
  }
}

/**
 * Code interpreter tool using Pyodide (Python in browser)
 * Falls back to JavaScript evaluation if Pyodide is not available
 */
let pyodideInstance: any = null;

async function getPyodide(): Promise<any> {
  if (pyodideInstance) return pyodideInstance;

  try {
    // Dynamically load Pyodide
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/pyodide/v0.23.4/full/pyodide.js';
    document.head.appendChild(script);

    await new Promise((resolve) => {
      script.onload = resolve;
    });

    // @ts-ignore - pyodide is loaded globally
    pyodideInstance = await loadPyodide();
    return pyodideInstance;
  } catch (error) {
    console.warn('Pyodide not available, falling back to JS evaluation:', error);
    return null;
  }
}

export async function executeCodeInterpreter(code: string, language: string = 'python'): Promise<ToolResult> {
  try {
    if (language === 'python') {
      const pyodide = await getPyodide();

      if (pyodide) {
        // Capture stdout
        pyodide.setStdout({
          batched: (output: string) => {
            console.log('Python output:', output);
          },
        });

        const result = await pyodide.runPythonAsync(code);

        return {
          success: true,
          result: {
            language: 'python',
            output: result?.toString() || 'Code executed successfully (no output)',
            executionTime: Date.now(),
          },
        };
      }
    }

    // Fallback: JavaScript evaluation (with safety warnings)
    if (language === 'javascript' || !pyodideInstance) {
      // Simple sandboxed evaluation - NOT secure for untrusted code
      const safeEval = (code: string) => {
        // eslint-disable-next-line no-new-func
        const fn = new Function('return (async () => {' + code + '})()');
        return fn();
      };

      const result = await safeEval(code);

      return {
        success: true,
        result: {
          language: 'javascript',
          output: typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result),
          executionTime: Date.now(),
          note: pyodideInstance ? 'Python executed' : 'JavaScript executed (Pyodide unavailable)',
        },
      };
    }

    return {
      success: false,
      result: null,
      error: 'Code execution not available',
    };
  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: error.message || 'Code execution failed',
    };
  }
}

/**
 * Image analysis tool - extracts text/description from images
 */
export async function executeImageAnalysis(
  imageData: string,
  mimeType: string,
  prompt: string = 'Describe this image in detail.'
): Promise<ToolResult> {
  return {
    success: true,
    result: {
      analysis: 'Image analysis requires a vision-capable model. The image has been attached to the conversation for the AI to analyze.',
      mimeType,
      dataSize: imageData.length,
      note: 'Image passed to AI model for analysis',
    },
  };
}

/**
 * File operations tool (sandboxed to browser)
 * Falls back to Electron file system API when available
 */
export interface VirtualFile {
  name: string;
  content: string;
  createdAt: number;
}

const virtualFileSystem: Map<string, VirtualFile> = new Map();

export async function executeFileOperation(
  operation: 'write' | 'read' | 'list' | 'delete',
  filename?: string,
  content?: string
): Promise<ToolResult> {
  // Use Electron API if available
  if (getIsElectron()) {
    const electronAPI = (window as any).electronAPI;

    try {
      switch (operation) {
        case 'write':
          if (!filename) throw new Error('Filename required for write');
          const writeResult = await electronAPI.fsWriteFile(filename, content || '');
          return {
            success: writeResult.success,
            result: { operation: 'write', filename, bytesWritten: content?.length || 0 },
            error: writeResult.error,
          };

        case 'read':
          if (!filename) throw new Error('Filename required for read');
          const readResult = await electronAPI.fsReadFile(filename);
          if (!readResult.success) {
            return { success: false, result: null, error: readResult.error };
          }
          return {
            success: true,
            result: {
              operation: 'read',
              filename,
              content: readResult.content,
              stats: readResult.stats,
            },
          };

        case 'list':
          if (!filename) throw new Error('Directory path required for list');
          const listResult = await electronAPI.fsReadDirectory(filename);
          if (!listResult.success) {
            return { success: false, result: null, error: listResult.error };
          }
          return {
            success: true,
            result: {
              operation: 'list',
              directory: filename,
              items: listResult.items,
            },
          };

        case 'delete':
          if (!filename) throw new Error('Filename required for delete');
          const deleteResult = await electronAPI.fsDelete(filename);
          return {
            success: deleteResult.success,
            result: { operation: 'delete', filename },
            error: deleteResult.error,
          };

        default:
          throw new Error(`Unknown operation: ${operation}`);
      }
    } catch (error: any) {
      return {
        success: false,
        result: null,
        error: error.message,
      };
    }
  }

  // Fallback to virtual file system for web
  try {
    switch (operation) {
      case 'write':
        if (!filename) throw new Error('Filename required for write');
        virtualFileSystem.set(filename, {
          name: filename,
          content: content || '',
          createdAt: Date.now(),
        });
        return {
          success: true,
          result: { operation: 'write', filename, bytesWritten: content?.length || 0 },
        };

      case 'read':
        if (!filename) throw new Error('Filename required for read');
        const file = virtualFileSystem.get(filename);
        if (!file) throw new Error(`File not found: ${filename}`);
        return {
          success: true,
          result: { operation: 'read', filename, content: file.content },
        };

      case 'list':
        return {
          success: true,
          result: {
            operation: 'list',
            files: Array.from(virtualFileSystem.values()).map((f) => ({
              name: f.name,
              size: f.content.length,
              createdAt: f.createdAt,
            })),
          },
        };

      case 'delete':
        if (!filename) throw new Error('Filename required for delete');
        virtualFileSystem.delete(filename);
        return {
          success: true,
          result: { operation: 'delete', filename },
        };

      default:
        throw new Error(`Unknown operation: ${operation}`);
    }
  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: error.message,
    };
  }
}

/**
 * Electron file system tools - full access with user permission
 */
export async function executeFileSystemAccess(
  action: string,
  params: Record<string, any>
): Promise<ToolResult> {
  if (!getIsElectron()) {
    return {
      success: false,
      result: null,
      error: 'File system access requires the Electron desktop app. Please download and install Omniclaw Desktop.',
    };
  }

  const electronAPI = (window as any).electronAPI;

  try {
    switch (action) {
      case 'allowDirectory': {
        const result = await electronAPI.fsAllowDirectory();
        return {
          success: result.success,
          result: { allowedPath: result.path },
          error: result.error,
        };
      }

      case 'getAllowedDirectories': {
        const dirs = await electronAPI.fsGetAllowedDirectories();
        return {
          success: true,
          result: { directories: dirs },
        };
      }

      case 'removeAllowedDirectory': {
        const result = await electronAPI.fsRemoveAllowedDirectory(params.path);
        return {
          success: result.success,
          result: null,
        };
      }

      case 'readFile': {
        const result = await electronAPI.fsReadFile(params.path);
        return {
          success: result.success,
          result: { content: result.content, stats: result.stats },
          error: result.error,
        };
      }

      case 'writeFile': {
        const result = await electronAPI.fsWriteFile(params.path, params.content);
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      case 'readDirectory': {
        const result = await electronAPI.fsReadDirectory(params.path);
        return {
          success: result.success,
          result: { items: result.items },
          error: result.error,
        };
      }

      case 'exists': {
        const result = await electronAPI.fsExists(params.path);
        return {
          success: result.exists,
          result: { exists: result.exists },
          error: result.error,
        };
      }

      case 'getInfo': {
        const result = await electronAPI.fsGetInfo(params.path);
        return {
          success: result.success,
          result: { info: result.info },
          error: result.error,
        };
      }

      case 'createDirectory': {
        const result = await electronAPI.fsCreateDirectory(params.path);
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      case 'delete': {
        const result = await electronAPI.fsDelete(params.path);
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      case 'rename': {
        const result = await electronAPI.fsRename(params.oldPath, params.newPath);
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      case 'search': {
        const result = await electronAPI.fsSearch(params.path, params.pattern, params.maxResults || 50);
        return {
          success: result.success,
          result: { files: result.results },
          error: result.error,
        };
      }

      case 'showInFolder': {
        const result = await electronAPI.fsShowInFolder(params.path);
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      default:
        return {
          success: false,
          result: null,
          error: `Unknown file system action: ${action}`,
        };
    }
  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: error.message,
    };
  }
}

/**
 * Computer Use tool for AI desktop control
 */
export async function executeComputerUse(action: string, params: any): Promise<ToolResult> {
  if (!getIsElectron()) {
    return {
      success: false,
      result: null,
      error: 'Computer Use requires the OmniClaw Desktop application.'
    };
  }

  const electronAPI = (window as any).electronAPI;

  try {
    switch (action) {
      case 'mouse_move':
        await electronAPI.computerMouseMove(params.x, params.y);
        return { success: true, result: { action, x: params.x, y: params.y } };
      case 'mouse_click':
        await electronAPI.computerMouseClick(params.button || 'left');
        return { success: true, result: { action, button: params.button || 'left' } };
      case 'key':
        await electronAPI.computerKeyboardType(params.text);
        return { success: true, result: { action, length: params.text.length } };
      case 'screenshot':
        const dataUrl = await electronAPI.computerScreenCapture();
        return { success: true, result: { action, screenshot: dataUrl } };
      case 'get_pc_state':
        const state = await electronAPI.computerGetPCState();
        return { success: state.success, result: state.result, error: state.error };
      default:
        return { success: false, result: null, error: `Unknown computer action: ${action}` };
    }
  } catch (error: any) {
    return { success: false, result: null, error: error.message };
  }
}

/**
 * Canvas Edit tool for partial document updates
 */
export async function executeCanvasEdit(componentId: string, patch: any): Promise<ToolResult> {
  // This tool is special as it interacts with a UI-level Host
  // In a real implementation, we would emit an event that AgentUI listens to
  // For now, we'll return the patch and let the AgentUI/CanvasContainer handle it
  return {
    success: true,
    result: {
      action: 'patch',
      componentId,
      patch,
      timestamp: Date.now()
    }
  };
}

/**
 * Tool registry - maps tool names to executor functions
 */
export const TOOL_EXECUTORS: Record<string, (...args: any[]) => Promise<ToolResult>> = {
  googleSearch: executeWebSearch,
  aiBrowser: (args: any) => executeAIBrowser(args.action, args.params || args),
  codeInterpreter: (args: any) => executeCodeInterpreter(args.code || args.python || JSON.stringify(args), args.language || 'python'),
  imageAnalysis: executeImageAnalysis,
  fileOperation: (args: any) => executeFileOperation(args.operation || args.action, args.filename || args.path, args.content),
  fileSystemAccess: (args: any) => executeFileSystemAccess(args.action, args),
  cliExecute: (args: any) => executeCLICommand(args.action, args),
  computerUse: (args: any) => executeComputerUse(args.action, args.params || args),
  canvasEdit: (args: any) => executeCanvasEdit(args.componentId, args.patch),
  documentParse: (args: any) => executeDocumentParse(args.action, args),
  deepResearch: (args: any) => executeDeepResearch(args),
  dataAnalysis: (args: any) => executeDataAnalysis(args.action, args),
  memory: (args: any) => executeMemoryTool(args.action, args),
  mcpTool: async (args: any) => mcpClient.executeMCPTool(args.toolName, args.arguments || {}),
  mcpStatus: async () => ({ success: true, result: mcpClient.getStatus() }),
  // ─── New OpenClaw-style automation tools ─────────────────────────────
  shellExec: (args: any) => {
    // Correctly route based on how the model might pass args
    const action = args.action || 'exec';
    return executeShellCommand(action, args);
  },
  processManager: (args: any) => executeProcessManager(args.action, args),
  fileEdit: (args: any) => executeFileEdit(args.action, args),
  docEdit: (args: any) => executeDocEdit(args.action, args),
  codeEdit: (args: any) => executeCodeEdit(args.action, args),
  scheduler: (args: any) => executeScheduler(args.action, args),
  get_pc_state: () => executeComputerUse('get_pc_state', {}),
  // ─── Python Web Scraper tools ────────────────────────────────────────
  scrapeWebsite: (args: any) => scrapeWebsite(args),
  scrapeMultiple: (args: any) => scrapeMultiple(args),
  extractNumbers: (args: any) => extractNumbers(args),
  runPythonScraper: (args: any) => runPythonScraper(args),
};

export function getToolExecutor(toolName: string): ((...args: any[]) => Promise<ToolResult>) | undefined {
  // Check for MCP tools first
  if (toolName.startsWith('mcp_')) {
    return (args: any) => mcpClient.executeMCPTool(toolName, args);
  }
  return TOOL_EXECUTORS[toolName];
}

/**
 * Execute a command via configured CLI tool
 */
export async function executeCLICommand(
  action: string,
  params: Record<string, any>
): Promise<ToolResult> {
  if (!getIsElectron()) {
    return {
      success: false,
      result: null,
      error: 'CLI execution requires the Electron desktop app. Please configure your AI CLI in settings.',
    };
  }

  const electronAPI = (window as any).electronAPI;

  try {
    switch (action) {
      case 'spawn': {
        const result = await electronAPI.cliSpawn({
          id: params.id || 'default',
          command: params.command,
          workingDir: params.workingDir,
          env: params.env,
        });
        return {
          success: result.success,
          result: { initialOutput: result.initialOutput },
          error: result.error,
        };
      }

      case 'send': {
        const result = await electronAPI.cliSend({
          id: params.id || 'default',
          input: params.input,
          waitForOutput: params.waitForOutput ?? true,
          timeout: params.timeout ?? 60000,
        });
        return {
          success: result.success,
          result: { output: result.output, timedOut: result.timedOut },
          error: result.error,
        };
      }

      case 'getOutput': {
        const result = await electronAPI.cliGetOutput(params.id || 'default');
        return {
          success: result.success,
          result: { output: result.output, isReady: result.isReady },
          error: result.error,
        };
      }

      case 'kill': {
        const result = await electronAPI.cliKill(params.id || 'default');
        return {
          success: result.success,
          result: null,
          error: result.error,
        };
      }

      case 'list': {
        const result = await electronAPI.cliList();
        return {
          success: result.success,
          result: { processes: result.processes },
        };
      }

      case 'execute': {
        // High-level execute: spawn if needed, send command, return output
        const cliId = params.id || 'default';
        const command = params.command;

        // Check if CLI is already running
        const listResult = await electronAPI.cliList();
        const isRunning = listResult.processes?.some((p: any) => p.id === cliId);

        if (!isRunning && params.autoSpawn !== false) {
          // Try to spawn
          const spawnResult = await electronAPI.cliSpawn({
            id: cliId,
            command: params.cliCommand || command,
            workingDir: params.workingDir,
          });

          if (!spawnResult.success) {
            return {
              success: false,
              result: null,
              error: `Failed to spawn CLI: ${spawnResult.error}`,
            };
          }
        }

        // Send the command
        const sendResult = await electronAPI.cliSend({
          id: cliId,
          input: command,
          waitForOutput: true,
          timeout: params.timeout ?? 120000,
        });

        return {
          success: sendResult.success,
          result: { output: sendResult.output, timedOut: sendResult.timedOut },
          error: sendResult.error,
        };
      }

      default:
        return {
          success: false,
          result: null,
          error: `Unknown CLI action: ${action}. Available: spawn, send, getOutput, kill, list, execute`,
        };
    }
  } catch (error: any) {
    return {
      success: false,
      result: null,
      error: error.message,
    };
  }
}
