/**
 * MCP (Model Context Protocol) Client
 * Connects to MCP servers to discover and use external tools and resources
 * Supports both stdio and SSE transport
 */

import type { ToolResult } from '../tools.ts';
import { storage } from '../storage.ts';
import type { MCPServerConfig as GlobalMCPServerConfig } from '../../types.ts';

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

export interface MCPServerConfig {
    /** Unique server name */
    name: string;
    /** Transport type */
    transport: 'stdio' | 'sse';
    /** For stdio: command to run */
    command?: string;
    /** For stdio: command args */
    args?: string[];
    /** For SSE: URL */
    url?: string;
    /** Environment variables */
    env?: Record<string, string>;
    /** Whether to auto-connect */
    autoConnect?: boolean;
    /** Connection timeout ms */
    timeout?: number;
}

export interface MCPTool {
    name: string;
    description: string;
    inputSchema: Record<string, any>;
    serverName: string;
}

export interface MCPResource {
    uri: string;
    name: string;
    description?: string;
    mimeType?: string;
    serverName: string;
}

export interface MCPPrompt {
    name: string;
    description?: string;
    arguments?: { name: string; description?: string; required?: boolean }[];
    serverName: string;
}

interface MCPServerConnection {
    config: MCPServerConfig;
    status: 'disconnected' | 'connecting' | 'connected' | 'error';
    tools: MCPTool[];
    resources: MCPResource[];
    prompts: MCPPrompt[];
    error?: string;
    process?: any; // Child process for stdio
    lastPing?: number;
}

interface JSONRPCRequest {
    jsonrpc: '2.0';
    id: number;
    method: string;
    params?: Record<string, any>;
}

interface JSONRPCResponse {
    jsonrpc: '2.0';
    id: number;
    result?: any;
    error?: { code: number; message: string; data?: any };
}

// ────────────────────────────────────────────────────────────────────
// MCP Client
// ────────────────────────────────────────────────────────────────────

export class MCPClient {
    private connections: Map<string, MCPServerConnection> = new Map();
    private requestId = 0;
    private pendingRequests: Map<number, {
        resolve: (value: any) => void;
        reject: (reason: any) => void;
        timeout: ReturnType<typeof setTimeout>;
    }> = new Map();
    private outputBuffer: Map<string, string> = new Map();

    constructor() {
        // Delayed initialization to avoid circular dependency if any
        setTimeout(() => this.initialize(), 100);
    }

    /**
     * Load all saved MCP configurations and connect to auto-connect servers
     */
    async initialize(): Promise<void> {
        const configs = storage.getMCPConfigs();
        for (const config of configs) {
            this.registerServer(config as any);
        }
        await this.connectAll();
    }

    /**
     * Register an MCP server
     */
    registerServer(config: MCPServerConfig): void {
        this.connections.set(config.name, {
            config,
            status: 'disconnected',
            tools: [],
            resources: [],
            prompts: [],
        });
        console.log(`[MCP] Registered server: ${config.name} (${config.transport})`);
    }

    /**
     * Connect to an MCP server
     */
    async connect(serverName: string): Promise<boolean> {
        const conn = this.connections.get(serverName);
        if (!conn) {
            console.error(`[MCP] Server not found: ${serverName}`);
            return false;
        }

        conn.status = 'connecting';

        try {
            if (conn.config.transport === 'stdio') {
                return await this.connectStdio(conn);
            } else if (conn.config.transport === 'sse') {
                return await this.connectSSE(conn);
            }
            return false;
        } catch (error: any) {
            conn.status = 'error';
            conn.error = error.message;
            console.error(`[MCP] Failed to connect to ${serverName}:`, error.message);
            return false;
        }
    }

    /**
     * Connect via stdio transport (Electron only)
     */
    private async connectStdio(conn: MCPServerConnection): Promise<boolean> {
        const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
        if (!isElectron) {
            conn.status = 'error';
            conn.error = 'stdio transport requires Electron';
            return false;
        }

        const electronAPI = (window as any).electronAPI;

        try {
            // Spawn the MCP server process
            const result = await electronAPI.mcpSpawn({
                command: conn.config.command!,
                args: conn.config.args || [],
                env: conn.config.env || {},
            });

            if (!result.success) {
                conn.status = 'error';
                conn.error = result.error;
                return false;
            }

            conn.process = result.processId;

            // Initialize the connection
            await this.sendRPC(conn.config.name, 'initialize', {
                protocolVersion: '2024-11-05',
                capabilities: {
                    tools: {},
                    resources: { subscribe: true },
                    prompts: {},
                },
                clientInfo: { name: 'omniclaw', version: '1.0.0' },
            });

            // Send initialized notification
            await this.sendNotification(conn.config.name, 'notifications/initialized', {});

            // Discover capabilities
            await this.discoverCapabilities(conn.config.name);

            conn.status = 'connected';
            conn.lastPing = Date.now();
            console.log(`[MCP] Connected to ${conn.config.name} via stdio — ${conn.tools.length} tools, ${conn.resources.length} resources`);
            return true;
        } catch (error: any) {
            conn.status = 'error';
            conn.error = error.message;
            return false;
        }
    }

    /**
     * Connect via SSE transport
     */
    private async connectSSE(conn: MCPServerConnection): Promise<boolean> {
        try {
            const url = conn.config.url!;

            // Initialize via HTTP POST
            const initResponse = await fetch(`${url}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: ++this.requestId,
                    method: 'initialize',
                    params: {
                        protocolVersion: '2024-11-05',
                        capabilities: { tools: {}, resources: { subscribe: true }, prompts: {} },
                        clientInfo: { name: 'omniclaw', version: '1.0.0' },
                    },
                }),
            });

            if (!initResponse.ok) {
                throw new Error(`HTTP ${initResponse.status}: ${await initResponse.text()}`);
            }

            // Send initialized notification
            await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    method: 'notifications/initialized',
                }),
            });

            conn.process = { url }; // Store URL as connection reference

            // Discover capabilities
            await this.discoverCapabilities(conn.config.name);

            conn.status = 'connected';
            conn.lastPing = Date.now();
            console.log(`[MCP] Connected to ${conn.config.name} via SSE — ${conn.tools.length} tools, ${conn.resources.length} resources`);
            return true;
        } catch (error: any) {
            conn.status = 'error';
            conn.error = error.message;
            return false;
        }
    }

    /**
     * Discover server capabilities (tools, resources, prompts)
     */
    private async discoverCapabilities(serverName: string): Promise<void> {
        const conn = this.connections.get(serverName);
        if (!conn) return;

        try {
            // List tools
            const toolsResult = await this.sendRPC(serverName, 'tools/list', {});
            conn.tools = (toolsResult?.tools || []).map((t: any) => ({
                ...t,
                serverName,
            }));
        } catch { conn.tools = []; }

        try {
            // List resources
            const resourcesResult = await this.sendRPC(serverName, 'resources/list', {});
            conn.resources = (resourcesResult?.resources || []).map((r: any) => ({
                ...r,
                serverName,
            }));
        } catch { conn.resources = []; }

        try {
            // List prompts
            const promptsResult = await this.sendRPC(serverName, 'prompts/list', {});
            conn.prompts = (promptsResult?.prompts || []).map((p: any) => ({
                ...p,
                serverName,
            }));
        } catch { conn.prompts = []; }
    }

    /**
     * Send a JSON-RPC request to an MCP server
     */
    private async sendRPC(serverName: string, method: string, params: Record<string, any>): Promise<any> {
        const conn = this.connections.get(serverName);
        if (!conn) throw new Error(`Server not found: ${serverName}`);

        const id = ++this.requestId;
        const request: JSONRPCRequest = { jsonrpc: '2.0', id, method, params };

        if (conn.config.transport === 'stdio') {
            return this.sendStdioRPC(conn, request);
        } else {
            return this.sendSSE_RPC(conn, request);
        }
    }

    /**
     * Send notification (no response expected)
     */
    private async sendNotification(serverName: string, method: string, params: Record<string, any>): Promise<void> {
        const conn = this.connections.get(serverName);
        if (!conn) return;

        const message = JSON.stringify({ jsonrpc: '2.0', method, params });

        if (conn.config.transport === 'stdio') {
            const electronAPI = (window as any).electronAPI;
            await electronAPI.mcpSend(conn.process, message);
        } else if (conn.process?.url) {
            await fetch(conn.process.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: message,
            });
        }
    }

    /**
     * Send RPC via stdio
     */
    private async sendStdioRPC(conn: MCPServerConnection, request: JSONRPCRequest): Promise<any> {
        const electronAPI = (window as any).electronAPI;
        const message = JSON.stringify(request);

        // Send and wait for response
        const result = await electronAPI.mcpSendAndReceive(conn.process, message, conn.config.timeout || 30000);

        if (result.error) {
            throw new Error(result.error);
        }

        const response: JSONRPCResponse = JSON.parse(result.response);
        if (response.error) {
            throw new Error(`MCP Error ${response.error.code}: ${response.error.message}`);
        }

        return response.result;
    }

    /**
     * Send RPC via SSE/HTTP
     */
    private async sendSSE_RPC(conn: MCPServerConnection, request: JSONRPCRequest): Promise<any> {
        const response = await fetch(conn.process.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const result: JSONRPCResponse = await response.json();
        if (result.error) {
            throw new Error(`MCP Error ${result.error.code}: ${result.error.message}`);
        }

        return result.result;
    }

    /**
     * Execute a tool on an MCP server
     */
    async callTool(serverName: string, toolName: string, args: Record<string, any>): Promise<any> {
        return this.sendRPC(serverName, 'tools/call', { name: toolName, arguments: args });
    }

    /**
     * Read a resource from an MCP server
     */
    async readResource(serverName: string, uri: string): Promise<any> {
        return this.sendRPC(serverName, 'resources/read', { uri });
    }

    /**
     * Get a prompt from an MCP server
     */
    async getPrompt(serverName: string, promptName: string, args: Record<string, any> = {}): Promise<any> {
        return this.sendRPC(serverName, 'prompts/get', { name: promptName, arguments: args });
    }

    /**
     * Disconnect from a server
     */
    async disconnect(serverName: string): Promise<void> {
        const conn = this.connections.get(serverName);
        if (!conn) return;

        if (conn.config.transport === 'stdio' && conn.process) {
            const electronAPI = (window as any).electronAPI;
            await electronAPI.mcpKill?.(conn.process);
        }

        conn.status = 'disconnected';
        conn.tools = [];
        conn.resources = [];
        conn.prompts = [];
        console.log(`[MCP] Disconnected from ${serverName}`);
    }

    /**
     * Disconnect all servers
     */
    async disconnectAll(): Promise<void> {
        for (const name of this.connections.keys()) {
            await this.disconnect(name);
        }
    }

    /**
     * Connect all auto-connect servers
     */
    async connectAll(): Promise<void> {
        for (const [name, conn] of this.connections) {
            if (conn.config.autoConnect) {
                await this.connect(name);
            }
        }
    }

    // ────────────────────────────────────────────────────────────────────
    // Getters for integration with AgentService
    // ────────────────────────────────────────────────────────────────────

    /**
     * Get all available MCP tools across all connected servers
     */
    getAllTools(): MCPTool[] {
        const tools: MCPTool[] = [];
        for (const conn of this.connections.values()) {
            if (conn.status === 'connected') {
                tools.push(...conn.tools);
            }
        }
        return tools;
    }

    /**
     * Get all available MCP resources
     */
    getAllResources(): MCPResource[] {
        const resources: MCPResource[] = [];
        for (const conn of this.connections.values()) {
            if (conn.status === 'connected') {
                resources.push(...conn.resources);
            }
        }
        return resources;
    }

    /**
     * Get all prompts
     */
    getAllPrompts(): MCPPrompt[] {
        const prompts: MCPPrompt[] = [];
        for (const conn of this.connections.values()) {
            if (conn.status === 'connected') {
                prompts.push(...conn.prompts);
            }
        }
        return prompts;
    }

    /**
     * Convert MCP tools to provider tool format (Google/OpenAI)
     */
    getToolDefinitionsForProvider(providerFormat: 'google' | 'openai'): any[] {
        const tools = this.getAllTools();

        if (providerFormat === 'google') {
            return tools.map(tool => ({
                name: `mcp_${tool.serverName}_${tool.name}`,
                description: `[MCP: ${tool.serverName}] ${tool.description}`,
                parameters: this.convertSchemaToGoogle(tool.inputSchema),
            }));
        }

        // OpenAI format
        return tools.map(tool => ({
            type: 'function',
            function: {
                name: `mcp_${tool.serverName}_${tool.name}`,
                description: `[MCP: ${tool.serverName}] ${tool.description}`,
                parameters: tool.inputSchema || { type: 'object', properties: {} },
            },
        }));
    }

    /**
     * Convert JSON Schema to Google's format
     */
    private convertSchemaToGoogle(schema: Record<string, any>): any {
        if (!schema) return { type: 'OBJECT', properties: {} };

        const converted: any = {};
        converted.type = (schema.type || 'object').toUpperCase();

        if (schema.properties) {
            converted.properties = {};
            for (const [key, val] of Object.entries(schema.properties as Record<string, any>)) {
                converted.properties[key] = {
                    type: (val.type || 'string').toUpperCase(),
                    description: val.description || '',
                };
                if (val.enum) converted.properties[key].enum = val.enum;
            }
        }

        if (schema.required) {
            converted.required = schema.required;
        }

        return converted;
    }

    /**
     * Check if a tool name is an MCP tool and execute it
     */
    async executeMCPTool(fullToolName: string, args: Record<string, any>): Promise<ToolResult> {
        // Parse: mcp_serverName_toolName
        const match = fullToolName.match(/^mcp_([^_]+)_(.+)$/);
        if (!match) {
            return { success: false, result: null, error: `Invalid MCP tool name: ${fullToolName}` };
        }

        const [, serverName, toolName] = match;
        const conn = this.connections.get(serverName);

        if (!conn || conn.status !== 'connected') {
            return { success: false, result: null, error: `MCP server not connected: ${serverName}` };
        }

        try {
            const result = await this.callTool(serverName, toolName, args);
            return {
                success: true,
                result: result?.content || result,
            };
        } catch (error: any) {
            return { success: false, result: null, error: `MCP tool error: ${error.message}` };
        }
    }

    /**
     * Get connection status for all servers
     */
    getStatus(): Record<string, { status: string; tools: number; resources: number; error?: string }> {
        const status: Record<string, any> = {};
        for (const [name, conn] of this.connections) {
            status[name] = {
                status: conn.status,
                tools: conn.tools.length,
                resources: conn.resources.length,
                prompts: conn.prompts.length,
                error: conn.error,
                transport: conn.config.transport,
            };
        }
        return status;
    }
}

// Singleton instance
export const mcpClient = new MCPClient();
