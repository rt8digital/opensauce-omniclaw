/**
 * Unified Tool Definitions Registry
 * 
 * Each tool is defined ONCE in a neutral format.
 * Format adapters convert to Google or OpenAI/Anthropic schema as needed.
 */

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

interface ParamProperty {
    type: 'string' | 'number' | 'boolean' | 'array' | 'object';
    description: string;
    enum?: string[];
    items?: { type: string };
}

interface ToolDefinition {
    name: string;
    description: string;
    parameters: {
        properties: Record<string, ParamProperty>;
        required: string[];
    };
    /** If true, only available in Electron desktop app */
    electronOnly?: boolean;
}

// ────────────────────────────────────────────────────────────────────
// Canonical Tool Definitions (defined once)
// ────────────────────────────────────────────────────────────────────

export const CORE_TOOLS: ToolDefinition[] = [
    {
        name: 'aiBrowser',
        description: 'Native AI Browser to navigate web pages, get interactive elements, click, type, and extract data.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['navigate', 'get_state', 'click', 'type', 'scroll', 'run_script', 'extract', 'close'], description: 'The browser action to perform' },
                url: { type: 'string', description: 'URL to navigate to (for navigate action)' },
                ref: { type: 'string', description: 'Element ID to interact with (for click and type actions)' },
                text: { type: 'string', description: 'Text to type (for type action) or script to run (for run_script action)' },
                submit: { type: 'boolean', description: 'Whether to press Enter after typing (for type action)' },
                direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'], description: 'Scroll direction (for scroll action)' },
            },
            required: ['action'],
        },
    },
    {
        name: 'codeInterpreter',
        description: 'Execute Python or JavaScript code for calculations, data analysis, or automation.',
        parameters: {
            properties: {
                code: { type: 'string', description: 'The code to execute' },
                language: { type: 'string', enum: ['python', 'javascript'], description: 'Programming language' },
            },
            required: ['code'],
        },
    },
    {
        name: 'documentParse',
        description: 'Parse PDF, DOCX, XLSX, CSV, and text files to extract text, tables, and metadata.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['parse', 'extractTables', 'search', 'chunk', 'metadata'], description: 'Action to perform on the document' },
                filePath: { type: 'string', description: 'Path to the document file' },
                query: { type: 'string', description: 'Search query (for search action)' },
                maxTextLength: { type: 'number', description: 'Max characters to return (default: 8000)' },
                maxRows: { type: 'number', description: 'Max table rows to return (default: 50)' },
                maxResults: { type: 'number', description: 'Max search results (default: 10)' },
                chunkSize: { type: 'number', description: 'Chunk size for splitting (default: 1000)' },
                maxChunks: { type: 'number', description: 'Max chunks to return (default: 20)' },
            },
            required: ['action', 'filePath'],
        },
    },
    {
        name: 'deepResearch',
        description: 'Conduct multi-source in-depth research with citations. Returns synthesized findings with source links.',
        parameters: {
            properties: {
                topic: { type: 'string', description: 'Research topic or question' },
                depth: { type: 'string', enum: ['quick', 'standard', 'comprehensive'], description: 'Research depth (default: standard)' },
                sources: { type: 'string', description: 'Comma-separated sources: web, news, academic, legal' },
                maxSources: { type: 'number', description: 'Maximum sources to analyze (default: 10)' },
                maxBrowsePages: { type: 'number', description: 'Max pages to browse in depth (default: 5)' },
            },
            required: ['topic'],
        },
    },
    {
        name: 'dataAnalysis',
        description: 'Analyze, filter, sort, aggregate, and visualize tabular data.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['analyze', 'filter', 'sort', 'aggregate', 'createChart'], description: 'Analysis action to perform' },
                headers: { type: 'string', description: 'JSON array of column headers' },
                rows: { type: 'string', description: 'JSON 2D array of row data' },
                column: { type: 'string', description: 'Column name for filter/sort' },
                operator: { type: 'string', enum: ['eq', 'neq', 'gt', 'lt', 'gte', 'lte', 'contains', 'startsWith'], description: 'Filter operator' },
                value: { type: 'string', description: 'Filter value' },
                direction: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction' },
                groupBy: { type: 'string', description: 'Column to group by (aggregate)' },
                aggregateColumn: { type: 'string', description: 'Column to aggregate' },
                aggregateFunc: { type: 'string', enum: ['sum', 'avg', 'count', 'min', 'max'], description: 'Aggregation function' },
                chartType: { type: 'string', enum: ['bar', 'line', 'pie', 'scatter', 'doughnut', 'radar'], description: 'Chart type' },
                labelColumn: { type: 'string', description: 'Column for chart labels' },
                dataColumns: { type: 'string', description: 'JSON array of columns for chart data' },
                title: { type: 'string', description: 'Chart title' },
                maxRows: { type: 'number', description: 'Max rows to return' },
            },
            required: ['action'],
        },
    },
    {
        name: 'memory',
        description: 'Long-term knowledge base. Store facts, preferences, and learnings. Search past memories for relevant context.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['store', 'search', 'storePreference', 'list', 'stats', 'delete', 'clear'], description: 'Memory action' },
                content: { type: 'string', description: 'Content to store (for store action)' },
                type: { type: 'string', enum: ['fact', 'task', 'preference', 'conversation', 'document'], description: 'Memory type' },
                query: { type: 'string', description: 'Search query (for search action)' },
                key: { type: 'string', description: 'Preference key (for storePreference)' },
                value: { type: 'string', description: 'Preference value (for storePreference)' },
                tags: { type: 'string', description: 'Comma-separated tags' },
                importance: { type: 'number', description: 'Importance score 0-1 (default: 0.5)' },
                id: { type: 'string', description: 'Memory ID (for delete action)' },
                maxResults: { type: 'number', description: 'Max search results (default: 10)' },
            },
            required: ['action'],
        },
    },
    {
        name: 'mcpStatus',
        description: 'Get the status of all connected MCP servers, including available tools and resources.',
        parameters: {
            properties: {},
            required: [],
        },
    },
    {
        name: 'shellExec',
        description: 'Execute shell commands on the user\'s system with timeout, working directory, and environment support.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['exec', 'which', 'env', 'info'], description: 'The shell action to perform' },
                command: { type: 'string', description: 'Command to execute (for exec and which)' },
                args: { type: 'array', items: { type: 'string' }, description: 'Arguments for the command' },
                cwd: { type: 'string', description: 'Current working directory' },
                env: { type: 'object', description: 'Environment variables' },
                timeout: { type: 'number', description: 'Timeout in milliseconds' },
                shell: { type: 'boolean', description: 'Whether to run in a shell (default: true)' },
            },
            required: ['action', 'command'],
        },
    },
    {
        name: 'processManager',
        description: 'Manage background processes — spawn, monitor, interact, and terminate long-running tasks.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['spawn', 'poll', 'log', 'write', 'submit', 'kill', 'list'], description: 'Process action' },
                processId: { type: 'string', description: 'Process ID (required for most actions)' },
                command: { type: 'string', description: 'Command to spawn' },
                data: { type: 'string', description: 'Data to write to stdin' },
                input: { type: 'string', description: 'Alias for data' },
                cwd: { type: 'string', description: 'Working directory for spawn' },
                label: { type: 'string', description: 'Human-readable label for the process' },
                timeout: { type: 'number', description: 'Overall timeout for the process' },
                offset: { type: 'number', description: 'Log offset' },
                limit: { type: 'number', description: 'Log limit' },
            },
            required: ['action'],
        },
    },
    {
        name: 'fileEdit',
        description: 'Make precise, surgical edits to files (replace, insert, delete) using search-and-replace patterns.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['replace', 'insert', 'delete_lines', 'view', 'grep'], description: 'File edit action' },
                path: { type: 'string', description: 'File path' },
                search: { type: 'string', description: 'Text to search for (replace action)' },
                replacement: { type: 'string', description: 'Replacement text (replace action)' },
                text: { type: 'string', description: 'Text to insert (insert action)' },
                line: { type: 'number', description: 'Line number (insert/delete action)' },
                startLine: { type: 'number', description: 'Start line (delete/view action)' },
                endLine: { type: 'number', description: 'End line (delete/view action)' },
                pattern: { type: 'string', description: 'Search pattern (grep action)' },
                replaceAll: { type: 'boolean', description: 'Replace all occurrences? (default: false)' },
            },
            required: ['action', 'path'],
        },
    },
    {
        name: 'scheduler',
        description: 'Schedule recurring tasks (cron-like automation) with specific intervals.',
        parameters: {
            properties: {
                action: { type: 'string', enum: ['add', 'list', 'remove', 'enable', 'disable', 'run'], description: 'Scheduler action' },
                id: { type: 'string', description: 'Task ID (required for run/remove/enable/disable)' },
                command: { type: 'string', description: 'Command to schedule' },
                schedule: { type: 'string', description: "Schedule (e.g., '1h', '24h', '5m', '30s')" },
                name: { type: 'string', description: 'Friendly name for the task' },
                cwd: { type: 'string', description: 'Working directory for the task' },
            },
            required: ['action'],
        },
    },
    {
        name: 'docEdit',
        description: 'Rich editing for documentation (Markdown). Supports section replacement and insertion.',
        parameters: {
            properties: {
                path: { type: 'string', description: 'Path to the markdown file' },
                action: { type: 'string', enum: ['replaceSection', 'insertAfter', 'applyDiff'], description: 'Editing action' },
                heading: { type: 'string', description: 'Heading name (for replaceSection)' },
                replacement: { type: 'string', description: 'Replacement content' },
                after: { type: 'string', description: 'Pattern to insert after (for insertAfter)' },
                text: { type: 'string', description: 'Text to insert (for insertAfter)' },
                search: { type: 'string', description: 'Search pattern (for applyDiff)' },
            },
            required: ['path', 'action'],
        },
    },
    {
        name: 'codeEdit',
        description: 'Professional code editing with Unified Diff support and multi-replacement.',
        parameters: {
            properties: {
                path: { type: 'string', description: 'Path to the source file' },
                action: { type: 'string', enum: ['applyDiff', 'multiReplace'], description: 'Editing action' },
                diff: { type: 'string', description: 'Unified Diff content (for applyDiff)' },
                replacements: {
                    type: 'array',
                    description: 'Array of search/replacement objects (for multiReplace)'
                },
            },
            required: ['path', 'action'],
        },
    },
];

export const ELECTRON_TOOLS: ToolDefinition[] = [
    {
        name: 'fileSystemAccess',
        description: 'Access the local file system to read, write, search, or manage files and directories. Requires user to grant directory access first.',
        electronOnly: true,
        parameters: {
            properties: {
                action: { type: 'string', enum: ['allowDirectory', 'readFile', 'writeFile', 'readDirectory', 'createDirectory', 'delete', 'rename', 'search', 'getInfo', 'exists', 'getAllowedDirectories'], description: 'The file system action to perform' },
                path: { type: 'string', description: 'File or directory path (required for most actions)' },
                content: { type: 'string', description: 'Content to write (required for writeFile action)' },
                oldPath: { type: 'string', description: 'Source path for rename operation' },
                newPath: { type: 'string', description: 'Destination path for rename operation' },
                pattern: { type: 'string', description: 'Search pattern (regex) for search action' },
                maxResults: { type: 'number', description: 'Maximum search results (default: 50)' },
            },
            required: ['action'],
        },
    },
    {
        name: 'fileOperation',
        description: 'Simple file read/write/list/delete operations (works in both web and Electron).',
        electronOnly: true,
        parameters: {
            properties: {
                operation: { type: 'string', enum: ['read', 'write', 'list', 'delete'], description: 'The operation to perform' },
                filename: { type: 'string', description: 'File or directory path' },
                content: { type: 'string', description: 'Content to write (for write operation)' },
            },
            required: ['operation'],
        },
    },
    {
        name: 'cliExecute',
        description: 'Execute commands via a configured AI CLI tool (qwen, qodercli, opencode, etc.).',
        electronOnly: true,
        parameters: {
            properties: {
                action: { type: 'string', enum: ['spawn', 'send', 'getOutput', 'kill', 'list', 'execute'], description: 'The CLI action to perform' },
                id: { type: 'string', description: "CLI process ID (default: 'default')" },
                command: { type: 'string', description: 'Command or prompt to send to the CLI' },
                input: { type: 'string', description: "Input to send (alias for command in 'send' action)" },
                cliCommand: { type: 'string', description: "The CLI command to spawn (e.g., 'qwen', 'opencode')" },
                workingDir: { type: 'string', description: 'Working directory for the CLI process' },
                timeout: { type: 'number', description: 'Timeout in milliseconds for command execution' },
                waitForOutput: { type: 'boolean', description: 'Whether to wait for output before returning' },
                autoSpawn: { type: 'boolean', description: 'Whether to automatically spawn the CLI if not running' },
            },
            required: ['action'],
        },
    },
    {
        name: 'computerUse',
        description: 'Control the computer (mouse move, click, keyboard type, screenshot).',
        electronOnly: true,
        parameters: {
            properties: {
                action: { type: 'string', enum: ['mouse_move', 'mouse_click', 'key', 'screenshot', 'get_pc_state'], description: 'The action to perform' },
                x: { type: 'number', description: 'X coordinate for mouse_move' },
                y: { type: 'number', description: 'Y coordinate for mouse_move' },
                button: { type: 'string', enum: ['left', 'right', 'middle'], description: 'Mouse button for click' },
                text: { type: 'string', description: 'Text to type for key action' },
            },
            required: ['action'],
        },
    },
    {
        name: 'canvasEdit',
        description: 'Partially update a component in the canvas side-panel.',
        electronOnly: true,
        parameters: {
            properties: {
                componentId: { type: 'string', description: 'ID of the component to edit' },
                patch: { type: 'object', description: 'JSON patch object containing updated props' },
            },
            required: ['componentId', 'patch'],
        },
    },
    {
        name: 'scrapeWebsite',
        description: 'Scrape a website and extract structured data using Python (requests, BeautifulSoup). Extract text, links, images, tables, or numbers.',
        electronOnly: true,
        parameters: {
            properties: {
                url: { type: 'string', description: 'URL of the website to scrape' },
                extractType: {
                    type: 'string',
                    enum: ['text', 'links', 'images', 'tables', 'numbers', 'custom'],
                    description: 'Type of data to extract'
                },
                selector: { type: 'string', description: 'CSS selector for custom extraction (e.g., ".price", "#content", "table")' },
                customCode: { type: 'string', description: 'Custom Python code for complex extraction (optional)' },
                headers: { type: 'object', description: 'Custom HTTP headers as key-value pairs' },
                timeout: { type: 'number', description: 'Request timeout in seconds (default: 30)' },
            },
            required: ['url', 'extractType'],
        },
    },
    {
        name: 'scrapeMultiple',
        description: 'Scrape multiple URLs concurrently and aggregate results using Python.',
        electronOnly: true,
        parameters: {
            properties: {
                urls: { type: 'array', items: { type: 'string' }, description: 'List of URLs to scrape' },
                extractType: {
                    type: 'string',
                    enum: ['text', 'links', 'numbers', 'custom'],
                    description: 'Type of data to extract from each page'
                },
                selector: { type: 'string', description: 'CSS selector for extraction' },
                maxConcurrency: { type: 'number', description: 'Maximum concurrent requests (default: 5)' },
            },
            required: ['urls', 'extractType'],
        },
    },
    {
        name: 'extractNumbers',
        description: 'Extract numerical data from a webpage (prices, ratings, metrics, statistics) using Python.',
        electronOnly: true,
        parameters: {
            properties: {
                url: { type: 'string', description: 'URL to extract numbers from' },
                numberPattern: { type: 'string', description: 'Pattern to match (e.g., "price", "rating", "percentage")' },
                selector: { type: 'string', description: 'CSS selector to limit search scope' },
                format: {
                    type: 'string',
                    enum: ['integer', 'float', 'currency', 'percentage'],
                    description: 'Number format expected'
                },
            },
            required: ['url'],
        },
    },
    {
        name: 'runPythonScraper',
        description: 'Execute custom Python code for advanced web scraping. Full access to requests, BeautifulSoup, pandas.',
        electronOnly: true,
        parameters: {
            properties: {
                code: { type: 'string', description: 'Python code to execute for scraping' },
                saveResults: { type: 'boolean', description: 'Whether to save results to a file' },
                outputFormat: {
                    type: 'string',
                    enum: ['json', 'csv', 'txt'],
                    description: 'Output format for saved results'
                },
            },
            required: ['code'],
        },
    },
    {
        name: 'ocrExtractText',
        description: 'Extract text from images using OCR (optical character recognition). Works with scanned documents, screenshots, photos of text, signs, labels, etc.',
        electronOnly: true,
        parameters: {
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
        description: 'Analyze image metadata, dimensions, colors, and detect if it\'s a screenshot or document.',
        electronOnly: true,
        parameters: {
            properties: {
                imagePath: { type: 'string', description: 'Path to the image file' },
            },
            required: ['imagePath'],
        },
    },
    {
        name: 'extractTableFromImage',
        description: 'Extract table data from images containing spreadsheets, data tables, charts, or grids. Returns structured rows and columns.',
        electronOnly: true,
        parameters: {
            properties: {
                imagePath: { type: 'string', description: 'Path to the image containing a table' },
            },
            required: ['imagePath'],
        },
    },
    {
        name: 'describeImage',
        description: 'Generate a detailed text description of an image using AI vision. Useful for non-vision AI models to understand image content.',
        electronOnly: true,
        parameters: {
            properties: {
                imagePath: { type: 'string', description: 'Path to the image file' },
                detailLevel: { type: 'string', enum: ['low', 'high'], description: 'Level of detail in description' },
                focusOn: { type: 'string', enum: ['general', 'text', 'data', 'objects'], description: 'What to focus on in the analysis' },
            },
            required: ['imagePath'],
        },
    },
];

// ────────────────────────────────────────────────────────────────────
// Format Adapters
// ────────────────────────────────────────────────────────────────────

function toGoogleType(type: string): string {
    return type.toUpperCase();
}

/**
 * Convert a neutral ToolDefinition to Google Gemini format
 */
export function toGoogleFormat(def: ToolDefinition): any {
    const properties: Record<string, any> = {};
    for (const [key, prop] of Object.entries(def.parameters.properties)) {
        const googleProp: any = {
            type: toGoogleType(prop.type),
            description: prop.description,
        };
        if (prop.enum) googleProp.enum = prop.enum;
        if (prop.items) googleProp.items = { type: toGoogleType(prop.items.type) };
        properties[key] = googleProp;
    }

    return {
        name: def.name,
        description: def.description,
        parameters: {
            type: 'OBJECT',
            properties,
            required: def.parameters.required,
        },
    };
}

/**
 * Convert a neutral ToolDefinition to OpenAI/Anthropic format
 */
export function toOpenAIFormat(def: ToolDefinition): any {
    const properties: Record<string, any> = {};
    for (const [key, prop] of Object.entries(def.parameters.properties)) {
        const oaiProp: any = {
            type: prop.type,
            description: prop.description,
        };
        if (prop.enum) oaiProp.enum = prop.enum;
        if (prop.items) oaiProp.items = { type: prop.items.type };
        properties[key] = oaiProp;
    }

    return {
        type: 'function',
        function: {
            name: def.name,
            description: def.description,
            parameters: {
                type: 'object',
                properties,
                required: def.parameters.required,
            },
        },
    };
}

// ────────────────────────────────────────────────────────────────────
// Public API
// ────────────────────────────────────────────────────────────────────

export type ToolFormat = 'google' | 'openai';

/**
 * Get all tool definitions for the given provider format.
 */
export function getToolDefinitions(
    format: ToolFormat,
    includeElectronTools: boolean = false
): any[] {
    const allTools = includeElectronTools
        ? [...CORE_TOOLS, ...ELECTRON_TOOLS]
        : [...CORE_TOOLS];

    const converter = format === 'google' ? toGoogleFormat : toOpenAIFormat;
    return allTools.map(converter);
}

/**
 * Get the Google Search tool definition (special case — different structure per provider).
 */
export function getSearchTool(format: ToolFormat): any {
    if (format === 'google') {
        return { googleSearch: {} };
    }
    return {
        type: 'function',
        function: {
            name: 'googleSearch',
            description: 'Search the web for real-time information on a topic',
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'The search query' },
                },
                required: ['query'],
            },
        },
    };
}
/**
 * Get a concise text summary of all available tools for system instructions.
 * This helps models (especially those without native tool calling) discover capabilities.
 */
export function getToolInventorySummary(includeElectronTools: boolean = false): string {
    const allTools = includeElectronTools
        ? [...CORE_TOOLS, ...ELECTRON_TOOLS]
        : [...CORE_TOOLS];

    return allTools
        .map(t => `- **${t.name}**: ${t.description}`)
        .join('\n');
}
/**
 * Suggest a correction for a hallucinated tool name.
 */
export function suggestToolCorrection(hallucinatedName: string): string | null {
    const corrections: Record<string, string> = {
        'Glob': 'fileSystemAccess (action: "search")',
        'Grep': 'fileEdit (action: "grep")',
        'Read': 'fileSystemAccess (action: "readFile")',
        'read_file': 'fileSystemAccess (action: "readFile")',
        'write_file': 'fileSystemAccess (action: "writeFile")',
        'ls': 'fileSystemAccess (action: "readDirectory")',
        'cd': 'Not needed — use absolute paths with fileSystemAccess',
        'search': 'googleSearch or deepResearch',
        'browser': 'aiBrowser',
        'terminal': 'shellExec',
        'python': 'codeInterpreter (language: "python")',
    };

    return corrections[hallucinatedName] || null;
}
