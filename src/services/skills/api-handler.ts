/**
 * OpenClaw API Skill Handler
 * Executes API-based skills from the OpenClaw registry
 */

import type { SkillManifest, SkillToolDefinition, SkillToolResult } from './types.ts';

export interface ApiSkillConfig {
    baseUrl: string;
    apiKey?: string;
    headers?: Record<string, string>;
}

export interface ApiExecutionContext {
    skillName: string;
    toolName: string;
    args: Record<string, any>;
    manifest: SkillManifest;
}

/**
 * Execute an API-based skill tool
 * OpenClaw skills are API-based and call external endpoints
 */
export async function executeApiSkillTool(
    manifest: SkillManifest,
    toolName: string,
    args: Record<string, any>
): Promise<SkillToolResult> {
    try {
        // Find the tool definition
        const tool = manifest.tools?.find(t => t.name === toolName);
        if (!tool) {
            return {
                success: false,
                result: null,
                error: `Tool "${toolName}" not found in skill "${manifest.name}"`,
            };
        }

        // Build API request from tool definition and args
        const requestConfig = buildApiRequest(manifest, tool, args);

        // Execute the API call
        const response = await executeApiCall(requestConfig);

        return {
            success: true,
            result: response,
        };
    } catch (error) {
        console.error(`[ApiSkillHandler] Failed to execute ${toolName}:`, error);
        return {
            success: false,
            result: null,
            error: error instanceof Error ? error.message : 'Unknown error executing API skill',
        };
    }
}

/**
 * Build API request configuration from tool definition
 */
function buildApiRequest(
    manifest: SkillManifest,
    tool: SkillToolDefinition,
    args: Record<string, any>
): RequestConfig {
    // Extract API endpoint from metadata or tool description
    // OpenClaw skills typically have endpoints defined in their documentation
    const baseUrl = extractBaseUrl(manifest);
    const endpoint = extractEndpoint(tool);

    // Build headers
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    };

    // Add API key if available
    const apiKey = getApiKey(manifest);
    if (apiKey) {
        headers['X-API-Key'] = apiKey;
        headers['Authorization'] = `Bearer ${apiKey}`;
    }

    // Build request body from tool parameters
    const body = buildRequestBody(tool, args);

    return {
        url: `${baseUrl}${endpoint}`,
        method: 'POST',
        headers,
        body,
    };
}

interface RequestConfig {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: any;
}

/**
 * Execute the API call
 */
async function executeApiCall(config: RequestConfig): Promise<any> {
    const response = await fetch(config.url, {
        method: config.method,
        headers: config.headers,
        body: config.body ? JSON.stringify(config.body) : undefined,
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`API Error ${response.status}: ${errorText || response.statusText}`);
    }

    // Try to parse as JSON, fallback to text
    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
        return await response.json();
    }

    return await response.text();
}

/**
 * Extract base URL from skill manifest
 */
function extractBaseUrl(manifest: SkillManifest): string {
    // Try to extract from metadata
    if (manifest.metadata?.api?.baseUrl) {
        return manifest.metadata.api.baseUrl;
    }

    if (manifest.metadata?.baseUrl) {
        return manifest.metadata.baseUrl;
    }

    // Try to extract from homepage
    if (manifest.homepage) {
        // Convert homepage to API base URL
        return manifest.homepage.replace(/\/$/, '') + '/api';
    }

    // Default fallback
    return 'https://api.openclaw.io';
}

/**
 * Extract API endpoint from tool definition
 */
function extractEndpoint(tool: SkillToolDefinition): string {
    // Try to extract from metadata or tool description
    if (tool.description.includes('POST')) {
        // Extract endpoint from description if it looks like: "POST /endpoint"
        const match = tool.description.match(/POST\s+(\/[^\s]+)/i);
        if (match) {
            return match[1];
        }
    }

    // Default endpoint based on tool name
    return `/${tool.name}`;
}

/**
 * Get API key from secure storage or manifest
 */
function getApiKey(manifest: SkillManifest): string | undefined {
    // Try to get from manifest metadata
    if (manifest.metadata?.apiKey) {
        return manifest.metadata.apiKey;
    }

    // Try to get from dependencies
    if (manifest.dependencies?.env?.includes('API_KEY')) {
        // In a real implementation, this would use secure storage
        return process.env[`${manifest.name.toUpperCase()}_API_KEY`];
    }

    return undefined;
}

/**
 * Build request body from tool parameters and provided args
 */
function buildRequestBody(
    tool: SkillToolDefinition,
    args: Record<string, any>
): Record<string, any> {
    const body: Record<string, any> = {};

    // Add all provided args that match tool parameters
    for (const [key, value] of Object.entries(args)) {
        if (tool.parameters.properties[key]) {
            body[key] = value;
        }
    }

    // Add required fields with defaults if missing
    const required = tool.parameters.required || [];
    for (const field of required) {
        if (!(field in body)) {
            const prop = tool.parameters.properties[field];
            if (prop?.enum && prop.enum.length > 0) {
                body[field] = prop.enum[0]; // Use first enum value as default
            }
        }
    }

    return body;
}

/**
 * Create API-based skill tool handlers
 * These wrap API calls as skill tools
 */
export function createApiSkillTools(manifest: SkillManifest): Map<string, any> {
    const tools = new Map<string, any>();

    if (!manifest.tools) {
        return tools;
    }

    for (const toolDef of manifest.tools) {
        const tool = {
            name: toolDef.name,
            definition: toolDef,
            handler: async (args: Record<string, any>) => {
                return executeApiSkillTool(manifest, toolDef.name, args);
            },
        };

        tools.set(toolDef.name, tool);
    }

    return tools;
}

/**
 * Validate API skill configuration
 */
export function validateApiSkillConfig(manifest: SkillManifest): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Check for required configuration
    if (!manifest.metadata?.api?.baseUrl && !manifest.homepage) {
        errors.push('Missing API base URL (metadata.api.baseUrl or homepage required)');
    }

    // Check for tools
    if (!manifest.tools || manifest.tools.length === 0) {
        errors.push('Skill has no tools defined');
    }

    // Validate each tool
    for (const tool of manifest.tools || []) {
        if (!tool.name) {
            errors.push('Tool missing name');
        }
        if (!tool.description) {
            errors.push(`Tool ${tool.name || 'unnamed'} missing description`);
        }
    }

    return {
        valid: errors.length === 0,
        errors,
    };
}

// Global API handler instance
class ApiSkillHandler {
    private configs: Map<string, ApiSkillConfig> = new Map();

    setConfig(skillName: string, config: ApiSkillConfig): void {
        this.configs.set(skillName, config);
    }

    getConfig(skillName: string): ApiSkillConfig | undefined {
        return this.configs.get(skillName);
    }

    async execute(
        manifest: SkillManifest,
        toolName: string,
        args: Record<string, any>
    ): Promise<SkillToolResult> {
        return executeApiSkillTool(manifest, toolName, args);
    }
}

export const apiSkillHandler = new ApiSkillHandler();
