/**
 * Omniclaw Skill Registry
 * Manages skill discovery, loading, and hot-reloading
 */

import type {
  LoadedSkill,
  SkillTool,
  SkillRegistry,
  SkillEvent,
  SkillListener,
  SkillManifest,
} from './types.ts';
import { parseSkillMarkdown, skillToolToProviderFormat } from './loader.ts';
import { searchCaseLaw, searchStatutes, searchRegulations, findCitations, getCaseByDocket } from './legal-research.ts';
import { analyzeContract, detectClauses, compareVersions, generateRedline } from './contract-review.ts';
import { mouseMove, mouseClick, keyboardType, screenCapture, getComputerState, keyCombination, scroll, wait } from './computer-use.ts';
import {
  browserLaunch,
  browserClose,
  browserNavigate,
  browserGetState,
  browserClick,
  browserType,
  browserScroll,
  browserRunScript,
  browserExtract,
  browserScreenshot,
} from './browser-use.ts';
import {
  scrapeWebsite,
  scrapeMultiple,
  extractNumbers,
  runPythonScraper,
} from './python-scraper/index.ts';
import {
  extractTextFromImage,
  analyzeImage,
  extractTableFromImage,
  describeImageWithAI,
  verifyOcrSetup,
} from './ocr-tools.ts';
import {
  verifyPythonSetup,
  installPythonPackages,
  whatsappSendMessage,
  whatsappRespond,
  whatsappGetStatus,
  browserLaunch as pythonBrowserLaunch,
  browserNavigate as pythonBrowserNavigate,
  browserType as pythonBrowserType,
  browserScreenshot as pythonBrowserScreenshot,
  browserExecuteStep,
  browserClose as pythonBrowserClose,
  executePythonScript,
} from './python-executor.ts';
import { skillErrorBoundary } from './error-boundary.ts';
import { skillDependencyValidator, type DependencyValidationResult } from './dependency-validator.ts';
import { createApiSkillTools, executeApiSkillTool } from './api-handler.ts';

// Default skills directory
const DEFAULT_SKILLS_DIR = '~/.omniclaw/skills';
const OPENCLAW_SKILLS_DIR = 'e:/Code/Code/omniclaw/openclaw/skills';

/**
 * Skill Registry Class
 */
export class SkillRegistryManager {
  private registry: SkillRegistry = {
    skills: new Map(),
    tools: new Map(),
  };

  private listeners: SkillListener[] = [];
  private watchHandles: Map<string, any> = new Map();
  private executionCounts: Map<string, { count: number; resetAt: number }> = new Map();
  private skillsDir: string;
  private dependencyResults: Map<string, DependencyValidationResult> = new Map();

  constructor(skillsDir: string = DEFAULT_SKILLS_DIR) {
    this.skillsDir = skillsDir;
  }

  /**
   * Initialize the registry
   */
  async initialize(): Promise<void> {
    // In Electron, use actual file system
    // In browser, use virtual skills
    await this.discoverSkills();
  }

  /**
   * Discover skills in the skills directory
   */
  async discoverSkills(): Promise<void> {
    console.log('[SkillRegistry] Discovering skills...');

    // 1. Register built-in skills
    await this.registerBuiltInSkills();

    // 2. Register local skills from DEFAULT_SKILLS_DIR and OPENCLAW_SKILLS_DIR
    if (typeof window !== 'undefined' && window.electronAPI) {
      const paths = [this.skillsDir, OPENCLAW_SKILLS_DIR];
      for (const p of paths) {
        try {
          await this.loadSkillsFromDir(p);
        } catch (error) {
          console.warn(`[SkillRegistry] Failed to load skills from ${p}:`, error);
        }
      }
    }
  }

  /**
   * Load skills from a directory using Electron FS API
   */
  private async loadSkillsFromDir(dirPath: string): Promise<void> {
    const electronAPI = window.electronAPI;

    // Check if directory exists
    const existsResult = await electronAPI.fsExists(dirPath);
    if (!existsResult.exists) return;

    console.log('[SkillRegistry] Scanning directory:', dirPath);
    const entriesResult = await electronAPI.fsReadDirectory(dirPath);

    // Ensure entries is an array
    const entriesArray = entriesResult && Array.isArray(entriesResult.items) ? entriesResult.items : [];

    for (const entry of entriesArray) {
      if (!entry || !entry.isDir) continue;
      const skillFolderPath = `${dirPath}/${entry.name}`;
      const skillMdPath = `${skillFolderPath}/SKILL.md`;

      const hasSkillMd = await electronAPI.fsExists(skillMdPath);
      if (hasSkillMd) {
        try {
          const fileResult = await electronAPI.fsReadFile(skillMdPath);
          if (!fileResult.success || !fileResult.content) continue;

          const { manifest } = parseSkillMarkdown(fileResult.content);

          // Create tools - use API handlers for OpenClaw skills, empty for instruction-based
          const tools = this.isApiBasedSkill(manifest)
            ? createApiSkillTools(manifest)
            : new Map(); // Instruction-based skills might not have direct handlers

          await this.registerSkill({
            manifest,
            path: skillFolderPath,
            tools,
            enabled: true,
            loadedAt: Date.now(),
          });
        } catch (error) {
          console.error(`[SkillRegistry] Failed to load skill at ${skillFolderPath}:`, error);
        }
      }
    }
  }

  /**
   * Check if a skill is API-based (OpenClaw skill)
   * API-based skills have metadata indicating they call external APIs
   */
  private isApiBasedSkill(manifest: SkillManifest): boolean {
    // Check for API metadata indicators
    if (manifest.metadata?.api?.baseUrl) return true;
    if (manifest.metadata?.baseUrl) return true;
    if (manifest.homepage?.includes('api.')) return true;

    // Check if it's from the OpenClaw skills directory
    if (manifest.tags?.includes('openclaw')) return true;

    // Default: assume API-based if it has tools but no built-in handler
    return !!(manifest.tools && manifest.tools.length > 0);
  }

  /**
   * Register built-in skills
   */
  private async registerBuiltInSkills(): Promise<void> {
    // Legal Research Skill
    const legalResearchManifest: SkillManifest = {
      name: 'legal-research',
      version: '1.0.0',
      description: 'Comprehensive legal research across case law, statutes, and regulations',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'searchCaseLaw',
          description: 'Search federal and state case law databases using CourtListener API',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search query (keywords, case name, citation)' },
              jurisdiction: { type: 'string', description: 'Jurisdiction filter (e.g., "9th Cir.", "CA", "NY")' },
              dateFrom: { type: 'string', description: 'Start date (YYYY-MM-DD)' },
              dateTo: { type: 'string', description: 'End date (YYYY-MM-DD)' },
              court: { type: 'string', description: 'Specific court (e.g., "supreme", "cal Ct. App.")' },
              caseType: { type: 'string', description: 'Type of cases', enum: ['federal', 'state', 'administrative'] },
              maxResults: { type: 'number', description: 'Maximum results (default: 10)' },
            },
            required: ['query'],
          },
        },
        {
          name: 'searchStatutes',
          description: 'Search federal and state statutes using Cornell LII and Google Scholar',
          parameters: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'USC title or state code title' },
              section: { type: 'string', description: 'Section number' },
              keywords: { type: 'string', description: 'Keyword search' },
              jurisdiction: { type: 'string', description: 'Jurisdiction (default: federal)' },
            },
            required: ['keywords'],
          },
        },
        {
          name: 'searchRegulations',
          description: 'Search federal regulations (CFR) using eCFR',
          parameters: {
            type: 'object',
            properties: {
              agency: { type: 'string', description: 'Agency name (e.g., "SEC", "EPA", "FDA")' },
              cfrTitle: { type: 'number', description: 'CFR title number' },
              keywords: { type: 'string', description: 'Keyword search' },
            },
            required: ['keywords'],
          },
        },
        {
          name: 'findCitations',
          description: 'Extract legal citations from text',
          parameters: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Text to analyze for citations' },
              maxCitations: { type: 'number', description: 'Maximum citations to extract (default: 20)' },
            },
            required: ['text'],
          },
        },
        {
          name: 'getCaseByDocket',
          description: 'Get case information by docket number',
          parameters: {
            type: 'object',
            properties: {
              docketNumber: { type: 'string', description: 'Docket number (e.g., "2:21-cv-01234")' },
              court: { type: 'string', description: 'Court identifier (optional)' },
            },
            required: ['docketNumber'],
          },
        },
      ],
      triggers: [
        { keyword: 'research case law' },
        { keyword: 'find cases' },
        { keyword: 'legal research' },
        { keyword: 'search statutes' },
        { keyword: 'find regulations' },
      ],
      constraints: {
        sandbox: false,
        requirePermission: false,
        maxExecutionsPerMinute: 20,
        allowedDomains: ['*.gov', 'courtlistener.com', 'justia.com', 'cornell.edu'],
      },
      tags: ['legal', 'research', 'case-law', 'statutes', 'regulations'],
      category: 'legal-research',
    };

    await this.registerSkill({
      manifest: legalResearchManifest,
      path: 'builtin://legal-research',
      tools: new Map([
        ['searchCaseLaw', { name: 'searchCaseLaw', definition: legalResearchManifest.tools[0], handler: searchCaseLaw }],
        ['searchStatutes', { name: 'searchStatutes', definition: legalResearchManifest.tools[1], handler: searchStatutes }],
        ['searchRegulations', { name: 'searchRegulations', definition: legalResearchManifest.tools[2], handler: searchRegulations }],
        ['findCitations', { name: 'findCitations', definition: legalResearchManifest.tools[3], handler: findCitations }],
        ['getCaseByDocket', { name: 'getCaseByDocket', definition: legalResearchManifest.tools[4], handler: getCaseByDocket }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // Contract Review Skill
    const contractReviewManifest: SkillManifest = {
      name: 'contract-review',
      version: '1.0.0',
      description: 'AI-powered contract review and analysis with clause detection and redlining',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'analyzeContract',
          description: 'Analyze contract for key clauses, risks, and obligations',
          parameters: {
            type: 'object',
            properties: {
              filePath: { type: 'string', description: 'Path to contract file' },
              contractType: { type: 'string', description: 'Type of contract (e.g., "NDA", "MSA", "License")' },
              jurisdiction: { type: 'string', description: 'Governing law jurisdiction' },
            },
            required: ['filePath'],
          },
        },
        {
          name: 'detectClauses',
          description: 'Detect and extract specific contract clauses',
          parameters: {
            type: 'object',
            properties: {
              filePath: { type: 'string', description: 'Path to contract file' },
              clauseTypes: {
                type: 'array',
                items: { type: 'string' },
                description: 'Types of clauses to detect (e.g., "confidentiality", "termination", "indemnification")',
              },
            },
            required: ['filePath', 'clauseTypes'],
          },
        },
        {
          name: 'compareVersions',
          description: 'Compare two versions of a contract and identify changes',
          parameters: {
            type: 'object',
            properties: {
              originalPath: { type: 'string', description: 'Path to original contract' },
              revisedPath: { type: 'string', description: 'Path to revised contract' },
              outputPath: { type: 'string', description: 'Output path for redline document (optional)' },
            },
            required: ['originalPath', 'revisedPath'],
          },
        },
        {
          name: 'generateRedline',
          description: 'Generate redline comparison document',
          parameters: {
            type: 'object',
            properties: {
              originalPath: { type: 'string', description: 'Path to original contract' },
              revisedPath: { type: 'string', description: 'Path to revised contract' },
              outputPath: { type: 'string', description: 'Output path for redline document' },
            },
            required: ['originalPath', 'revisedPath', 'outputPath'],
          },
        },
      ],
      triggers: [
        { keyword: 'review contract' },
        { keyword: 'analyze agreement' },
        { keyword: 'compare versions' },
        { keyword: 'redline' },
        { keyword: 'contract analysis' },
      ],
      constraints: {
        sandbox: true,
        requirePermission: true,
        maxExecutionsPerMinute: 5,
        allowedFileExtensions: ['.pdf', '.docx', '.txt', '.rtf'],
      },
      tags: ['legal', 'contracts', 'review', 'analysis', 'redline'],
      category: 'contract-law',
    };

    await this.registerSkill({
      manifest: contractReviewManifest,
      path: 'builtin://contract-review',
      tools: new Map([
        ['analyzeContract', { name: 'analyzeContract', definition: contractReviewManifest.tools[0], handler: analyzeContract }],
        ['detectClauses', { name: 'detectClauses', definition: contractReviewManifest.tools[1], handler: detectClauses }],
        ['compareVersions', { name: 'compareVersions', definition: contractReviewManifest.tools[2], handler: compareVersions }],
        ['generateRedline', { name: 'generateRedline', definition: contractReviewManifest.tools[3], handler: generateRedline }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // Computer Use Skill
    const computerUseManifest: SkillManifest = {
      name: 'computer-use',
      version: '1.0.0',
      description: 'Control computer mouse, keyboard, and capture screenshots',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'mouseMove',
          description: 'Move mouse cursor to specific screen coordinates (x, y)',
          parameters: {
            type: 'object',
            properties: {
              x: { type: 'number', description: 'X coordinate (pixels from left)' },
              y: { type: 'number', description: 'Y coordinate (pixels from top)' },
            },
            required: ['x', 'y'],
          },
        },
        {
          name: 'mouseClick',
          description: 'Click mouse button at current position',
          parameters: {
            type: 'object',
            properties: {
              button: { type: 'string', description: 'Mouse button', enum: ['left', 'right', 'middle'] },
              double: { type: 'boolean', description: 'Double click' },
            },
          },
        },
        {
          name: 'keyboardType',
          description: 'Type text using keyboard',
          parameters: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Text to type' },
            },
            required: ['text'],
          },
        },
        {
          name: 'keyCombination',
          description: 'Press key combination (e.g., Ctrl+C, Alt+Tab)',
          parameters: {
            type: 'object',
            properties: {
              keys: { type: 'array', description: 'Array of keys to press', items: { type: 'string' } },
            },
            required: ['keys'],
          },
        },
        {
          name: 'screenCapture',
          description: 'Capture screenshot of primary display',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'getComputerState',
          description: 'Get current computer state (mouse position, active window)',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'scroll',
          description: 'Scroll in specified direction',
          parameters: {
            type: 'object',
            properties: {
              direction: { type: 'string', description: 'Scroll direction', enum: ['up', 'down', 'left', 'right'] },
              amount: { type: 'number', description: 'Scroll amount (default: 3)' },
            },
            required: ['direction'],
          },
        },
        {
          name: 'wait',
          description: 'Wait for specified duration',
          parameters: {
            type: 'object',
            properties: {
              durationMs: { type: 'number', description: 'Duration in milliseconds' },
            },
            required: ['durationMs'],
          },
        },
      ],
      triggers: [
        { keyword: 'move mouse' },
        { keyword: 'click' },
        { keyword: 'type' },
        { keyword: 'screenshot' },
        { keyword: 'scroll' },
        { keyword: 'computer control' },
      ],
      constraints: {
        sandbox: false,
        requirePermission: true,
        maxExecutionsPerMinute: 60,
      },
      tags: ['computer', 'automation', 'control', 'mouse', 'keyboard', 'screenshot'],
      category: 'computer-use',
    };

    await this.registerSkill({
      manifest: computerUseManifest,
      path: 'builtin://computer-use',
      tools: new Map([
        ['mouseMove', { name: 'mouseMove', definition: computerUseManifest.tools[0], handler: mouseMove }],
        ['mouseClick', { name: 'mouseClick', definition: computerUseManifest.tools[1], handler: mouseClick }],
        ['keyboardType', { name: 'keyboardType', definition: computerUseManifest.tools[2], handler: keyboardType }],
        ['keyCombination', { name: 'keyCombination', definition: computerUseManifest.tools[3], handler: (args: any) => keyCombination(args.keys) }],
        ['screenCapture', { name: 'screenCapture', definition: computerUseManifest.tools[4], handler: screenCapture }],
        ['getComputerState', { name: 'getComputerState', definition: computerUseManifest.tools[5], handler: getComputerState }],
        ['scroll', { name: 'scroll', definition: computerUseManifest.tools[6], handler: (args: any) => scroll(args.direction, args.amount) }],
        ['wait', { name: 'wait', definition: computerUseManifest.tools[7], handler: (args: any) => wait(args.durationMs) }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // OCR and Image Analysis Skill
    const ocrSkillManifest: SkillManifest = {
      name: 'ocr-vision',
      version: '1.0.0',
      description: 'Optical character recognition (OCR) and image analysis for extracting text, tables, and data from images, screenshots, and scanned documents',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'verifyOcrSetup',
          description: 'Verify OCR setup - checks if Tesseract and required Python packages are installed correctly',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
        {
          name: 'ocrExtractText',
          description: 'Extract text from images using OCR. Works with scanned documents, screenshots, photos of text, signs, labels, etc.',
          parameters: {
            type: 'object',
            properties: {
              imagePath: { type: 'string', description: 'Path to the image file' },
              language: { type: 'string', description: 'OCR language code (default: eng)' },
              preprocess: { type: 'boolean', description: 'Apply image preprocessing to improve accuracy' },
              getBlocks: { type: 'boolean', description: 'Return text blocks with bounding boxes' },
            },
            required: ['imagePath'],
          },
        },
        {
          name: 'imageAnalyze',
          description: 'Analyze image metadata, dimensions, colors, and detect if it\'s a screenshot or document',
          parameters: {
            type: 'object',
            properties: {
              imagePath: { type: 'string', description: 'Path to the image file' },
            },
            required: ['imagePath'],
          },
        },
        {
          name: 'extractTableFromImage',
          description: 'Extract table data from images containing spreadsheets, data tables, charts, or grids. Returns structured rows and columns',
          parameters: {
            type: 'object',
            properties: {
              imagePath: { type: 'string', description: 'Path to the image containing a table' },
            },
            required: ['imagePath'],
          },
        },
        {
          name: 'describeImage',
          description: 'Generate detailed text description of an image using AI vision. Useful for non-vision AI models to understand image content',
          parameters: {
            type: 'object',
            properties: {
              imagePath: { type: 'string', description: 'Path to the image file' },
              detailLevel: { type: 'string', enum: ['low', 'high'], description: 'Level of detail in description' },
              focusOn: { type: 'string', enum: ['general', 'text', 'data', 'objects'], description: 'What to focus on in the analysis' },
            },
            required: ['imagePath'],
          },
        },
      ],
      triggers: [
        { keyword: 'verify ocr setup' },
        { keyword: 'check ocr' },
        { keyword: 'extract text from image' },
        { keyword: 'ocr' },
        { keyword: 'read image' },
        { keyword: 'analyze screenshot' },
        { keyword: 'extract table from image' },
        { keyword: 'describe image' },
        { keyword: 'what is in this image' },
      ],
      constraints: {
        sandbox: false,
        requirePermission: true,
        maxExecutionsPerMinute: 20,
        allowedFileExtensions: ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.tiff', '.webp'],
      },
      tags: ['ocr', 'vision', 'image', 'text-extraction', 'document', 'analysis'],
      category: 'image-processing',
    };

    await this.registerSkill({
      manifest: ocrSkillManifest,
      path: 'builtin://ocr-vision',
      tools: new Map([
        ['verifyOcrSetup', { name: 'verifyOcrSetup', definition: ocrSkillManifest.tools[0], handler: verifyOcrSetup }],
        ['ocrExtractText', { name: 'ocrExtractText', definition: ocrSkillManifest.tools[1], handler: (args: any) => extractTextFromImage(args.imagePath, { language: args.language, preprocess: args.preprocess, getBlocks: args.getBlocks }) }],
        ['imageAnalyze', { name: 'imageAnalyze', definition: ocrSkillManifest.tools[2], handler: (args: any) => analyzeImage(args.imagePath) }],
        ['extractTableFromImage', { name: 'extractTableFromImage', definition: ocrSkillManifest.tools[3], handler: (args: any) => extractTableFromImage(args.imagePath) }],
        ['describeImage', { name: 'describeImage', definition: ocrSkillManifest.tools[4], handler: (args: any) => describeImageWithAI(args.imagePath, { detailLevel: args.detailLevel, focusOn: args.focusOn }) }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // Browser Use Skill
    const browserUseManifest: SkillManifest = {
      name: 'browser-use',
      version: '1.0.0',
      description: 'Control AI browser for web automation and scraping',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'browserLaunch',
          description: 'Launch AI browser window',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Initial URL to navigate to' },
              width: { type: 'number', description: 'Browser window width' },
              height: { type: 'number', description: 'Browser window height' },
              headless: { type: 'boolean', description: 'Run in headless mode' },
            },
          },
        },
        {
          name: 'browserClose',
          description: 'Close AI browser',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'browserNavigate',
          description: 'Navigate to URL in AI browser',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'URL to navigate to' },
            },
            required: ['url'],
          },
        },
        {
          name: 'browserGetState',
          description: 'Get current browser state and page info',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'browserClick',
          description: 'Click element by ID in browser',
          parameters: {
            type: 'object',
            properties: {
              elementId: { type: 'string', description: 'Element ID to click' },
            },
            required: ['elementId'],
          },
        },
        {
          name: 'browserType',
          description: 'Type text into form element',
          parameters: {
            type: 'object',
            properties: {
              elementId: { type: 'string', description: 'Element ID to type into' },
              text: { type: 'string', description: 'Text to type' },
              submit: { type: 'boolean', description: 'Press Enter after typing' },
            },
            required: ['elementId', 'text'],
          },
        },
        {
          name: 'browserScroll',
          description: 'Scroll page up or down',
          parameters: {
            type: 'object',
            properties: {
              direction: { type: 'string', description: 'Scroll direction', enum: ['up', 'down'] },
            },
            required: ['direction'],
          },
        },
        {
          name: 'browserRunScript',
          description: 'Execute JavaScript in browser context',
          parameters: {
            type: 'object',
            properties: {
              script: { type: 'string', description: 'JavaScript code to execute' },
            },
            required: ['script'],
          },
        },
        {
          name: 'browserExtract',
          description: 'Extract page content as structured text',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
        {
          name: 'browserScreenshot',
          description: 'Take screenshot of browser page',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
      ],
      triggers: [
        { keyword: 'open browser' },
        { keyword: 'navigate to' },
        { keyword: 'click element' },
        { keyword: 'type in browser' },
        { keyword: 'browser screenshot' },
        { keyword: 'scrape website' },
      ],
      constraints: {
        sandbox: false,
        requirePermission: true,
        maxExecutionsPerMinute: 30,
      },
      tags: ['browser', 'automation', 'web', 'scraping', 'ai'],
      category: 'browser-automation',
    };

    await this.registerSkill({
      manifest: browserUseManifest,
      path: 'builtin://browser-use',
      tools: new Map([
        ['browserLaunch', { name: 'browserLaunch', definition: browserUseManifest.tools[0], handler: browserLaunch }],
        ['browserClose', { name: 'browserClose', definition: browserUseManifest.tools[1], handler: browserClose }],
        ['browserNavigate', { name: 'browserNavigate', definition: browserUseManifest.tools[2], handler: browserNavigate }],
        ['browserGetState', { name: 'browserGetState', definition: browserUseManifest.tools[3], handler: browserGetState }],
        ['browserClick', { name: 'browserClick', definition: browserUseManifest.tools[4], handler: browserClick }],
        ['browserType', { name: 'browserType', definition: browserUseManifest.tools[5], handler: browserType }],
        ['browserScroll', { name: 'browserScroll', definition: browserUseManifest.tools[6], handler: browserScroll }],
        ['browserRunScript', { name: 'browserRunScript', definition: browserUseManifest.tools[7], handler: browserRunScript }],
        ['browserExtract', { name: 'browserExtract', definition: browserUseManifest.tools[8], handler: browserExtract }],
        ['browserScreenshot', { name: 'browserScreenshot', definition: browserUseManifest.tools[9], handler: browserScreenshot }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // Python Web Scraper Skill
    const pythonScraperManifest: SkillManifest = {
      name: 'python-scraper',
      version: '1.0.0',
      description: 'Web scraping and data extraction using Python with requests, BeautifulSoup, and other libraries',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'scrapeWebsite',
          description: 'Scrape a website and extract structured data using Python',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'URL of the website to scrape' },
              extractType: {
                type: 'string',
                description: 'Type of data to extract',
                enum: ['text', 'links', 'images', 'tables', 'numbers', 'custom']
              },
              selector: { type: 'string', description: 'CSS selector for custom extraction' },
              customCode: { type: 'string', description: 'Custom Python code for complex extraction' },
              headers: { type: 'object', description: 'Custom HTTP headers' },
              timeout: { type: 'number', description: 'Request timeout in seconds' },
            },
            required: ['url', 'extractType'],
          },
        },
        {
          name: 'scrapeMultiple',
          description: 'Scrape multiple URLs and aggregate results',
          parameters: {
            type: 'object',
            properties: {
              urls: {
                type: 'array',
                items: { type: 'string' },
                description: 'List of URLs to scrape'
              },
              extractType: {
                type: 'string',
                description: 'Type of data to extract',
                enum: ['text', 'links', 'numbers', 'custom']
              },
              selector: { type: 'string', description: 'CSS selector for extraction' },
              maxConcurrency: { type: 'number', description: 'Maximum concurrent requests' },
            },
            required: ['urls', 'extractType'],
          },
        },
        {
          name: 'extractNumbers',
          description: 'Extract numerical data from a webpage (prices, metrics, statistics)',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'URL to extract numbers from' },
              numberPattern: { type: 'string', description: 'Pattern to match (e.g., price, rating)' },
              selector: { type: 'string', description: 'CSS selector to limit search scope' },
              format: {
                type: 'string',
                description: 'Number format expected',
                enum: ['integer', 'float', 'currency', 'percentage']
              },
            },
            required: ['url'],
          },
        },
        {
          name: 'runPythonScraper',
          description: 'Execute a custom Python scraping script with full control',
          parameters: {
            type: 'object',
            properties: {
              code: { type: 'string', description: 'Python code to execute for scraping' },
              saveResults: { type: 'boolean', description: 'Whether to save results to a file' },
              outputFormat: {
                type: 'string',
                description: 'Output format for saved results',
                enum: ['json', 'csv', 'txt']
              },
            },
            required: ['code'],
          },
        },
      ],
      triggers: [
        { pattern: '/scrape\\s+(?:the\\s+)?(?:website|site|page|url)/i', description: 'User wants to scrape a website' },
        { pattern: '/extract\\s+(?:data|numbers|prices|info)/i', description: 'User wants to extract data' },
        { keyword: 'scrape website' },
        { keyword: 'web scraping' },
        { keyword: 'extract data' },
        { keyword: 'get numbers from' },
      ],
      constraints: {
        sandbox: true,
        requirePermission: true,
        maxExecutionsPerMinute: 30,
        allowedDomains: ['*'],
      },
      tags: ['scraping', 'web', 'data-extraction', 'python', 'automation'],
      category: 'data-extraction',
    };

    await this.registerSkill({
      manifest: pythonScraperManifest,
      path: 'builtin://python-scraper',
      tools: new Map([
        ['scrapeWebsite', { name: 'scrapeWebsite', definition: pythonScraperManifest.tools[0], handler: scrapeWebsite }],
        ['scrapeMultiple', { name: 'scrapeMultiple', definition: pythonScraperManifest.tools[1], handler: scrapeMultiple }],
        ['extractNumbers', { name: 'extractNumbers', definition: pythonScraperManifest.tools[2], handler: extractNumbers }],
        ['runPythonScraper', { name: 'runPythonScraper', definition: pythonScraperManifest.tools[3], handler: runPythonScraper }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });

    // Python Automation Skill - WhatsApp & Browser Control
    const pythonAutomationManifest: SkillManifest = {
      name: 'python-automation',
      version: '1.0.0',
      description: 'Python-based automation for WhatsApp messaging and browser control using pyautogui',
      author: 'Omniclaw Team',
      tools: [
        {
          name: 'verifyPythonSetup',
          description: 'Verify Python installation and check for required packages (pyautogui, pillow, keyboard, etc.)',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
        {
          name: 'installPythonPackages',
          description: 'Install required Python packages for automation (pyautogui, pillow, keyboard, pygetwindow, selenium)',
          parameters: {
            type: 'object',
            properties: {
              packages: {
                type: 'array',
                items: { type: 'string' },
                description: 'Specific packages to install (optional, installs defaults if not provided)',
              },
            },
            required: [],
          },
        },
        {
          name: 'whatsappSendMessage',
          description: 'Send WhatsApp message to a contact by name or phone number. Opens WhatsApp Desktop and sends message',
          parameters: {
            type: 'object',
            properties: {
              contact: { type: 'string', description: 'Contact name or phone number (with country code)' },
              message: { type: 'string', description: 'Message text to send' },
            },
            required: ['contact', 'message'],
          },
        },
        {
          name: 'whatsappRespond',
          description: 'Respond to the last message in the currently open WhatsApp chat',
          parameters: {
            type: 'object',
            properties: {
              response: { type: 'string', description: 'Response message to send' },
            },
            required: ['response'],
          },
        },
        {
          name: 'whatsappGetStatus',
          description: 'Get current WhatsApp status and active chat information',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
        {
          name: 'browserLaunch',
          description: 'Launch web browser (Chrome, Firefox, or Edge) with optional URL',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'Initial URL to open' },
              browser: { type: 'string', enum: ['chrome', 'firefox', 'edge'], description: 'Browser to use (default: chrome)' },
            },
            required: [],
          },
        },
        {
          name: 'browserNavigate',
          description: 'Navigate browser to a specific URL',
          parameters: {
            type: 'object',
            properties: {
              url: { type: 'string', description: 'URL to navigate to' },
            },
            required: ['url'],
          },
        },
        {
          name: 'browserType',
          description: 'Type text into the currently focused input field in browser',
          parameters: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Text to type' },
              submit: { type: 'boolean', description: 'Press Enter after typing' },
            },
            required: ['text'],
          },
        },
        {
          name: 'browserScreenshot',
          description: 'Take screenshot of current browser window',
          parameters: {
            type: 'object',
            properties: {
              savePath: { type: 'string', description: 'Optional path to save screenshot' },
            },
            required: [],
          },
        },
        {
          name: 'browserExecuteStep',
          description: 'Execute a browser automation step (navigate, click, type, scroll, screenshot)',
          parameters: {
            type: 'object',
            properties: {
              stepType: { type: 'string', enum: ['navigate', 'click', 'type', 'scroll', 'screenshot', 'info'], description: 'Type of step to execute' },
              params: { type: 'object', description: 'Step-specific parameters' },
            },
            required: ['stepType', 'params'],
          },
        },
        {
          name: 'browserClose',
          description: 'Close the browser',
          parameters: {
            type: 'object',
            properties: {},
            required: [],
          },
        },
        {
          name: 'executePythonScript',
          description: 'Execute a custom Python script from the skills-python directory',
          parameters: {
            type: 'object',
            properties: {
              scriptName: { type: 'string', description: 'Name of the Python script file' },
              args: { type: 'array', items: { type: 'string' }, description: 'Command line arguments' },
              timeout: { type: 'number', description: 'Execution timeout in milliseconds' },
            },
            required: ['scriptName'],
          },
        },
      ],
      triggers: [
        { keyword: 'send whatsapp message' },
        { keyword: 'whatsapp respond' },
        { keyword: 'automate whatsapp' },
        { keyword: 'launch browser' },
        { keyword: 'browser automation' },
        { keyword: 'run python script' },
        { keyword: 'install python packages' },
      ],
      constraints: {
        sandbox: false,
        requirePermission: true,
        maxExecutionsPerMinute: 20,
        allowedApplications: ['WhatsApp', 'Chrome', 'Firefox', 'Edge'],
      },
      tags: ['python', 'automation', 'whatsapp', 'browser', 'pyautogui', 'scripting'],
      category: 'automation',
    };

    await this.registerSkill({
      manifest: pythonAutomationManifest,
      path: 'builtin://python-automation',
      tools: new Map([
        ['verifyPythonSetup', { name: 'verifyPythonSetup', definition: pythonAutomationManifest.tools[0], handler: () => verifyPythonSetup() }],
        ['installPythonPackages', { name: 'installPythonPackages', definition: pythonAutomationManifest.tools[1], handler: (args: any) => installPythonPackages(args.packages) }],
        ['whatsappSendMessage', { name: 'whatsappSendMessage', definition: pythonAutomationManifest.tools[2], handler: (args: any) => whatsappSendMessage(args.contact, args.message) }],
        ['whatsappRespond', { name: 'whatsappRespond', definition: pythonAutomationManifest.tools[3], handler: (args: any) => whatsappRespond(args.response || args.message) }],
        ['whatsappGetStatus', { name: 'whatsappGetStatus', definition: pythonAutomationManifest.tools[4], handler: () => whatsappGetStatus() }],
        ['browserLaunch', { name: 'browserLaunch', definition: pythonAutomationManifest.tools[5], handler: (args: any) => pythonBrowserLaunch(args.url, args.browser) }],
        ['browserNavigate', { name: 'browserNavigate', definition: pythonAutomationManifest.tools[6], handler: (args: any) => pythonBrowserNavigate(args.url) }],
        ['browserType', { name: 'browserType', definition: pythonAutomationManifest.tools[7], handler: (args: any) => pythonBrowserType(args.text, args.submit) }],
        ['browserScreenshot', { name: 'browserScreenshot', definition: pythonAutomationManifest.tools[8], handler: (args: any) => pythonBrowserScreenshot(args.savePath) }],
        ['browserExecuteStep', { name: 'browserExecuteStep', definition: pythonAutomationManifest.tools[9], handler: (args: any) => browserExecuteStep(args.stepType, args.params) }],
        ['browserClose', { name: 'browserClose', definition: pythonAutomationManifest.tools[10], handler: () => pythonBrowserClose() }],
        ['executePythonScript', { name: 'executePythonScript', definition: pythonAutomationManifest.tools[11], handler: (args: any) => executePythonScript(args.scriptName, args.args, args.timeout) }],
      ]),
      enabled: true,
      loadedAt: Date.now(),
    });
  }

  /**
   * Register a skill
   */
  async registerSkill(skill: LoadedSkill): Promise<void> {
    // Validate skill
    if (this.registry.skills.has(skill.manifest.name)) {
      console.warn(`[SkillRegistry] Skill "${skill.manifest.name}" already registered, overwriting`);
    }

    // Validate dependencies before registering
    if (skill.manifest.dependencies) {
      const depResult = await skillDependencyValidator.validate(skill.manifest);
      this.dependencyResults.set(skill.manifest.name, depResult);

      if (!depResult.valid) {
        console.error(`[SkillRegistry] Skill "${skill.manifest.name}" has unmet dependencies:`);
        depResult.errors.forEach((err) => console.error(`  - ${err}`));

        // Emit error event
        this.emitEvent({
          type: 'skill:error',
          skillName: skill.manifest.name,
          timestamp: Date.now(),
          error: {
            skillPath: skill.path,
            error: `Dependency validation failed: ${depResult.errors.join(', ')}`,
            details: depResult,
          },
        });

        // Still register but mark as disabled
        skill.enabled = false;
      } else if (depResult.warnings.length > 0) {
        console.warn(`[SkillRegistry] Skill "${skill.manifest.name}" has warnings:`);
        depResult.warnings.forEach((warn) => console.warn(`  - ${warn}`));
      }
    }

    // Register skill
    this.registry.skills.set(skill.manifest.name, skill);

    // Register tools
    for (const [toolName, tool] of skill.tools) {
      const qualifiedName = `${skill.manifest.name}:${toolName}`;
      this.registry.tools.set(qualifiedName, {
        skillName: skill.manifest.name,
        tool,
      });
      this.registry.tools.set(toolName, {
        skillName: skill.manifest.name,
        tool,
      });
    }

    // Set up hot-reload watcher
    if (!skill.path.startsWith('builtin://')) {
      this.watchSkillForChanges(skill);
    }

    // Emit event
    this.emitEvent({
      type: 'skill:loaded',
      skillName: skill.manifest.name,
      timestamp: Date.now(),
    });

    console.log(`[SkillRegistry] Registered skill: ${skill.manifest.name} v${skill.manifest.version} with ${skill.tools.size} tools`);
  }

  /**
   * Unregister a skill
   */
  async unregisterSkill(skillName: string): Promise<void> {
    const skill = this.registry.skills.get(skillName);
    if (!skill) {
      throw new Error(`Skill not found: ${skillName}`);
    }

    // Remove tools
    for (const tool of skill.tools.keys()) {
      this.registry.tools.delete(`${skillName}:${tool}`);
      this.registry.tools.delete(tool);
    }

    // Remove skill
    this.registry.skills.delete(skillName);

    // Stop watching
    const watchHandle = this.watchHandles.get(skillName);
    if (watchHandle) {
      watchHandle();
      this.watchHandles.delete(skillName);
    }

    // Emit event
    this.emitEvent({
      type: 'skill:unloaded',
      skillName,
      timestamp: Date.now(),
    });

    console.log(`[SkillRegistry] Unregistered skill: ${skillName}`);
  }

  /**
   * Get a skill by name
   */
  getSkill(skillName: string): LoadedSkill | undefined {
    return this.registry.skills.get(skillName);
  }

  /**
   * Get a tool by name
   */
  getTool(toolName: string): { skillName: string; tool: SkillTool } | undefined {
    return this.registry.tools.get(toolName);
  }

  /**
   * List all registered skills
   */
  listSkills(): LoadedSkill[] {
    return Array.from(this.registry.skills.values());
  }

  /**
   * List all registered tools
   */
  listTools(): Array<{ name: string; skillName: string; description: string }> {
    return Array.from(this.registry.tools.entries()).map(([name, { skillName, tool }]) => ({
      name,
      skillName,
      description: tool.definition.description,
    }));
  }

  /**
   * Execute a skill tool with rate limiting and constraints
   */
  async executeTool(
    toolName: string,
    args: any,
    userId?: string
  ): Promise<{ success: boolean; result: any; error?: string }> {
    const toolEntry = this.getTool(toolName);
    if (!toolEntry) {
      return {
        success: false,
        result: null,
        error: `Tool not found: ${toolName}`,
      };
    }

    const { skillName, tool } = toolEntry;
    const skill = this.registry.skills.get(skillName)!;

    // Check if skill is enabled
    if (!skill.enabled) {
      return {
        success: false,
        result: null,
        error: `Skill "${skillName}" is disabled`,
      };
    }

    // Check rate limiting
    if (skill.manifest.constraints?.maxExecutionsPerMinute) {
      const rateKey = `${skillName}:${toolName}:${userId || 'default'}`;
      const now = Date.now();
      let rateInfo = this.executionCounts.get(rateKey);

      if (!rateInfo || now > rateInfo.resetAt) {
        rateInfo = { count: 0, resetAt: now + 60000 };
        this.executionCounts.set(rateKey, rateInfo);
      }

      if (rateInfo.count >= skill.manifest.constraints.maxExecutionsPerMinute) {
        return {
          success: false,
          result: null,
          error: `Rate limit exceeded: ${skill.manifest.constraints.maxExecutionsPerMinute} executions per minute`,
        };
      }

      rateInfo.count++;
    }

    // Check if permission is required
    if (skill.manifest.constraints?.requirePermission) {
      const approved = await this.requestPermission(skillName, toolName, skill.manifest.description, args);
      if (!approved) {
        return {
          success: false,
          result: null,
          error: `Permission denied for tool "${toolName}"`,
        };
      }
    }

    // Check dependencies before execution
    const depResult = this.dependencyResults.get(skillName);
    if (depResult && !depResult.valid) {
      return {
        success: false,
        result: null,
        error: `Cannot execute tool: skill "${skillName}" has unmet dependencies. Run validation to see details.`,
      };
    }

    // Execute with error boundary protection
    return skillErrorBoundary.execute(
      skill,
      toolName,
      () => tool.handler(args),
      30000 // 30 second timeout
    );
  }

  /**
   * Watch skill for changes (hot-reload)
   */
  private watchSkillForChanges(skill: LoadedSkill): void {
    if (skill.path.startsWith('builtin://')) return;
    if (typeof window === 'undefined' || !window.electronAPI?.fsWatch) return;

    console.log(`[SkillRegistry] Watching skill for changes: ${skill.manifest.name}`);

    const skillMdPath = `${skill.path}/SKILL.md`;

    // Use Electron's fsWatch API
    const setupWatcher = async () => {
      try {
        // Check if file exists before watching
        const exists = await window.electronAPI!.fsExists(skillMdPath);
        if (!exists) return;

        // Set up file watcher
        const watcherCleanup = await window.electronAPI!.fsWatch(skillMdPath, (eventType: string) => {
          if (eventType === 'change') {
            console.log(`[SkillRegistry] Skill file changed: ${skill.manifest.name}`);
            this.reloadSkill(skill.manifest.name).catch(console.error);
          }
        });

        // Store cleanup function
        this.watchHandles.set(skill.manifest.name, watcherCleanup);
      } catch (error) {
        console.warn(`[SkillRegistry] Failed to watch skill ${skill.manifest.name}:`, error);
      }
    };

    setupWatcher();
  }

  /**
   * Stop watching a skill
   */
  private unwatchSkill(skillName: string): void {
    const cleanup = this.watchHandles.get(skillName);
    if (cleanup) {
      cleanup();
      this.watchHandles.delete(skillName);
      console.log(`[SkillRegistry] Stopped watching: ${skillName}`);
    }
  }

  /**
   * Reload a skill
   */
  async reloadSkill(skillName: string): Promise<void> {
    const skill = this.registry.skills.get(skillName);
    if (!skill) {
      throw new Error(`Skill not found: ${skillName}`);
    }

    console.log(`[SkillRegistry] Reloading skill: ${skillName}`);

    // In production, re-read the SKILL.md file and re-register
    // For now, just emit a reload event
    this.emitEvent({
      type: 'skill:reloaded',
      skillName,
      timestamp: Date.now(),
    });
  }

  /**
   * Subscribe to skill events
   */
  onEvent(listener: SkillListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  /**
   * Emit skill event
   */
  private emitEvent(event: SkillEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[SkillRegistry] Error in event listener:', error);
      }
    }
  }

  /**
   * Request permission from user to execute a tool
   */
  private async requestPermission(
    skillName: string,
    toolName: string,
    description: string,
    args: any
  ): Promise<boolean> {
    return new Promise((resolve) => {
      // Set a timeout to auto-reject if no response
      const timeout = setTimeout(() => {
        console.warn(`[SkillRegistry] Permission request timed out for ${toolName}`);
        resolve(false);
      }, 30000); // 30 second timeout

      // Emit permission request event
      this.emitEvent({
        type: 'tool:permission_request',
        skillName,
        toolName,
        timestamp: Date.now(),
        permissionRequest: {
          toolName,
          skillName,
          description,
          args,
          resolve: (approved: boolean) => {
            clearTimeout(timeout);
            resolve(approved);
          },
        },
      });
    });
  }

  /**
   * Get tools in provider-compatible format
   */
  getToolsForProvider(provider: string): any[] {
    const tools: any[] = [];

    for (const [qualifiedName, { tool }] of this.registry.tools) {
      // Skip qualified names, use base tool names
      if (qualifiedName.includes(':')) continue;

      tools.push(skillToolToProviderFormat(tool.definition, provider as any));
    }

    return tools;
  }

  /**
   * Get skill health status from error boundary
   */
  getSkillHealth(): ReturnType<typeof skillErrorBoundary.getHealthStatus> {
    return skillErrorBoundary.getHealthStatus();
  }

  /**
   * Get skill execution statistics
   */
  getSkillStats(skillName?: string): ReturnType<typeof skillErrorBoundary.getStats> {
    return skillErrorBoundary.getStats(skillName);
  }

  /**
   * Get dependency validation results for a skill
   */
  getDependencyResults(skillName: string): DependencyValidationResult | undefined {
    return this.dependencyResults.get(skillName);
  }

  /**
   * Get all dependency validation results
   */
  getAllDependencyResults(): Map<string, DependencyValidationResult> {
    return new Map(this.dependencyResults);
  }

  /**
   * Re-validate dependencies for a skill
   */
  async revalidateDependencies(skillName: string): Promise<DependencyValidationResult | null> {
    const skill = this.registry.skills.get(skillName);
    if (!skill || !skill.manifest.dependencies) {
      return null;
    }

    const result = await skillDependencyValidator.validate(skill.manifest);
    this.dependencyResults.set(skillName, result);

    // Auto-enable skill if dependencies now valid
    if (result.valid && !skill.enabled) {
      skill.enabled = true;
      console.log(`[SkillRegistry] Auto-enabled skill "${skillName}" after dependency validation`);
    }

    return result;
  }

  /**
   * Reset circuit breaker for a skill
   */
  resetSkillCircuit(skillName: string): void {
    skillErrorBoundary.resetCircuit(skillName);
  }
}

// Export singleton instance
export const skillRegistry = new SkillRegistryManager();
