import type { Message, AgentStep, ToolCall, Settings, Attachment, ModelInfo } from "../types.ts";
import { createProvider } from "./providers/index.ts";
import type { BaseProvider } from "./providers/index.ts";
import { getToolExecutor } from "./tools.ts";
import type { ToolResult } from "./tools.ts";
import { mcpClient } from "./mcp/index.ts";
import { SYSTEM_INSTRUCTIONS } from './instructions.ts';
import { skillRegistry } from './skills/index.ts';
import { storage } from "./storage.ts";
import { enhancePrompt, formatToolResult } from './prompt-enhancer.ts';
import { getToolDefinitions, getSearchTool, suggestToolCorrection } from './tool-definitions.ts';

const DEFAULT_MODELS: Record<Settings['provider'], string> = {
  google: 'gemini-3.0-flash',
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-latest',
  openrouter: 'google/gemini-flash-1.5',
  alibaba: 'qwen-plus',
  cli: 'active-cli',
};

const stripAnsi = (str: string) => str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');

/**
 * Format attachments into a readable text representation for the AI
 * Works for both visual and non-visual AI models
 * NO CONTENT LIMITS - Full files are passed to AI
 */
function formatAttachmentsForAI(attachments: Attachment[]): string {
  if (attachments.length === 0) return '';

  const parts: string[] = [];
  const textFiles: Attachment[] = [];
  const imageFiles: Attachment[] = [];

  // Categorize attachments
  for (const att of attachments) {
    if (att.type === 'image') {
      imageFiles.push(att);
    } else {
      textFiles.push(att);
    }
  }

  // Process text-based files (documents, code, spreadsheets)
  if (textFiles.length > 0) {
    parts.push('\n\n=== ATTACHED FILES ===\n');
    parts.push('The following files are attached for your reference:\n');

    for (const att of textFiles) {
      parts.push(`\n--- FILE: ${att.name} ---`);
      parts.push(`Type: ${att.type.toUpperCase()}`);
      parts.push(`Format: ${att.extension.toUpperCase()}`);
      parts.push(`Size: ${formatFileSize(att.size)}`);
      parts.push('');

      if (att.type === 'code') {
        parts.push(`This is a ${att.extension} code file. The complete content is shown below in a code block.`);
        parts.push('');
        parts.push('```' + att.extension);
        parts.push(att.data); // Full content, no truncation
        parts.push('```');
      } else if (att.type === 'spreadsheet') {
        parts.push('This is a spreadsheet file. The complete data is shown below in CSV-like format:');
        parts.push('');
        parts.push('```csv');
        parts.push(att.data); // Full content, no truncation
        parts.push('```');
      } else if (att.type === 'pdf') {
        parts.push('This is a PDF document. The complete extracted text content is shown below:');
        parts.push('');
        parts.push('```text');
        parts.push(att.data); // Full content, no truncation
        parts.push('```');
      } else {
        // Document type
        parts.push('Complete Content:');
        parts.push('');
        parts.push('```text');
        parts.push(att.data); // Full content, no truncation
        parts.push('```');
      }
      parts.push('');
    }
    parts.push('=== END OF ATTACHED FILES ===\n');
  }

  // Process image files
  if (imageFiles.length > 0) {
    parts.push('\n\n=== ATTACHED IMAGES ===\n');
    parts.push(`The user has attached ${imageFiles.length} image(s):\n`);

    for (const att of imageFiles) {
      parts.push(`- ${att.name} (${formatFileSize(att.size)}, ${att.extension.toUpperCase()} format)`);
    }

    parts.push('');
    parts.push('NOTE: These images are provided in base64 format. If you have vision capabilities, you can analyze them directly. If you are a text-only model, you may ask the user to describe the image content or use an image analysis tool if available.');
    parts.push('');

    // Include full base64 data for visual models
    for (const att of imageFiles) {
      parts.push(`\n[IMAGE DATA: ${att.name}]`);
      parts.push(`data:${att.mimeType};base64,${att.data}`); // Full base64, no truncation
    }

    parts.push('\n=== END OF ATTACHED IMAGES ===\n');
  }

  return parts.join('\n');
}

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export class AgentService {
  private provider: BaseProvider | null = null;
  private settings: Settings;
  private abortController: AbortController | null = null;

  constructor(settings: Settings) {
    this.settings = settings;
    const apiKey = settings.apiKey || process.env.GEMINI_API_KEY || '';

    const effectiveProvider = settings.useCLIAI ? 'cli' : settings.provider;
    const effectiveModel = settings.model || DEFAULT_MODELS[effectiveProvider];

    if (settings.useCLIAI || apiKey) {
      this.provider = createProvider(effectiveProvider, apiKey || 'cli-key', effectiveModel);
    }
  }

  stop() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  /**
   * Fetch available models from the configured provider
   */
  async fetchModels(): Promise<ModelInfo[]> {
    if (!this.provider) {
      return [
        { id: DEFAULT_MODELS[this.settings.provider], name: DEFAULT_MODELS[this.settings.provider], supportsVision: true, supportsTools: true },
      ];
    }
    try {
      return await this.provider.fetchModels();
    } catch (error: any) {
      console.error('Failed to fetch models:', error);
      return [
        { id: DEFAULT_MODELS[this.settings.provider], name: DEFAULT_MODELS[this.settings.provider], supportsVision: true, supportsTools: true },
      ];
    }
  }

  /**
   * Test the API connection
   */
  async testConnection(): Promise<{ success: boolean; error?: string }> {
    if (!this.provider) {
      return { success: false, error: "API key not configured. Please set your API key in settings." };
    }
    try {
      await this.fetchModels();
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  async runAgent(
    prompt: string,
    history: Message[],
    onUpdate: (step: AgentStep) => void,
    attachments?: Attachment[],
    sessionId: string = 'default'
  ): Promise<string> {
    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    if (!this.provider && !this.settings.useCLIAI) {
      throw new Error("API key not configured. Please set your API key in settings.");
    }

    // ── Build base system instruction ────────────────────────────────
    let baseInstruction = SYSTEM_INSTRUCTIONS;

    // For CLI models, add a prefix
    if (this.settings.useCLIAI) {
      const activeCLI = storage.getCLIConfigs().find(c => c.isActive);
      const toolsEnabled = activeCLI?.enableTools !== false;
      baseInstruction = `You are OmniClaw AI, an advanced autonomous agent.\n`
        + (toolsEnabled ? `IMPORTANT: You HAVE access to Omniclaw's tool set. Use them by providing a JSON code block.\n` : '')
        + `FORMAT: Use markdown JSON blocks for tool calls. Always form a plan first.\n\n`
        + baseInstruction;
    }

    // Append MCP tool info
    try {
      const mcpTools = mcpClient.getAllTools();
      if (mcpTools.length > 0) {
        baseInstruction += `\n\n## Connected MCP Servers\n`;
        for (const tool of mcpTools) {
          baseInstruction += `- **${tool.serverName}/${tool.name}**: ${tool.description}\n`;
        }
      }
    } catch { /* MCP might not be available */ }

    // Append Skill Registry info
    try {
      const activeCLI = storage.getCLIConfigs().find(c => c.isActive);
      const skillsEnabled = !this.settings.useCLIAI || activeCLI?.enableSkills !== false;

      const allSkills = skillRegistry.listSkills();
      if (allSkills.length > 0 && skillsEnabled) {
        baseInstruction += `\n\n## Available Skills (legacy)\nIf a skill applies, read its SKILL.md using \`fileSystemAccess(action="read")\` then follow it.\n\n`;
        for (const skill of allSkills) {
          baseInstruction += `- **${skill.manifest.name}**: ${skill.manifest.description} (Location: ${skill.path})\n`;
        }
      }

      if (skillsEnabled) {
        const { buildSkillPromptInjection } = await import('./skills/prompt-injector');
        const skillInjection = await buildSkillPromptInjection([
          'e:/Code/Code/omniclaw/openclaw/skills'
        ]);
        if (skillInjection) {
          baseInstruction += skillInjection;
        }
      }
    } catch (e) { console.error('[SkillPrompt] Injection failed:', e); }

    // ── Enhance prompt with context ──────────────────────────────────
    const historyMessages = history.map(m => ({ role: m.role, content: m.content }));
    const enhanced = enhancePrompt({
      baseSystemInstruction: baseInstruction,
      prompt,
      history: historyMessages,
      sessionId,
      operatorProfile: this.settings.operatorProfile,
    });

    const systemInstruction = enhanced.systemInstruction;
    console.log(`[Agent] System instruction length: ${systemInstruction.length} chars, intent: ${enhanced.intent.primary}`);

    // ── Build tool definitions ───────────────────────────────────────
    const toolDefinitions = this.buildToolDefinitions();

    // ── Prepare conversation history (with summarization) ───────────
    const processedMessages: { role: string; content: string; attachments?: Attachment[] }[] =
      enhanced.processedHistory.map(m => ({
        role: m.role,
        content: m.content,
      }));

    // Add the current prompt as the last user message, including attachment content
    const promptWithAttachments = attachments && attachments.length > 0
      ? prompt + formatAttachmentsForAI(attachments)
      : prompt;

    processedMessages.push({
      role: 'user',
      content: promptWithAttachments,
      attachments,
    });

    let finalResponse = "";
    let maxSteps = 25;  // Increased from 10 for complex multi-step tasks
    let stepCount = 0;
    let conversationHistory: { role: string; content: string; attachments?: Attachment[] }[] = [...processedMessages];

    // Working memory for intermediate results
    const workingMemory: Map<string, any> = new Map();

    while (stepCount < maxSteps) {
      if (signal.aborted) break;
      try {
        const result = await this.provider!.chat(conversationHistory, {
          systemInstruction,
          tools: toolDefinitions,
          thinkingMode: this.settings.thinkingMode && this.settings.provider === 'google',
          onStep: (step) => onUpdate(step),
          signal,
          ...({ sessionId } as any) // Pass sessionId to providers
        });

        const { content, toolCalls, thinkingContent } = result;

        const step: AgentStep = {
          id: Math.random().toString(36).substring(7),
          thought: content,
          thoughtBlock: thinkingContent,
          timestamp: Date.now(),
          toolCalls: toolCalls?.map(tc => ({
            id: tc.id || Math.random().toString(36).substring(7),
            name: tc.name,
            args: tc.args,
            status: 'pending'
          }))
        };

        onUpdate(step);

        // If no tool calls, we're done
        if (!toolCalls || toolCalls.length === 0) {
          finalResponse = content;
          break;
        }

        // Execute tools and collect results
        const toolResults = await Promise.all(
          toolCalls.map(async (tc) => {
            let result: ToolResult;

            // Execute tool using registry
            const executor = getToolExecutor(tc.name);

            if (executor) {
              result = await executor(tc.args);
            } else {
              // Hallucination catching
              const correction = suggestToolCorrection(tc.name);
              if (correction) {
                result = {
                  success: false,
                  result: null,
                  error: `Invalid Tool: "${tc.name}" is not recognized in Omniclaw. Did you mean to use "${correction}"? Please use the tools defined in your system instructions.`
                };
              } else {
                // Fallback to generic executor
                result = await this.getGenericToolExecutor(tc.name)(tc.args);
              }
            }

            // Store results in working memory for cross-step reference
            workingMemory.set(tc.name + '_' + stepCount, result.result);

            return {
              toolCall: tc,
              result,
            };
          })
        );

        // Update step with tool results
        step.toolCalls = step.toolCalls?.map((tc, idx) => {
          const toolResult = toolResults[idx];
          return {
            ...tc,
            status: toolResult.result.success ? 'completed' : 'failed',
            result: toolResult.result.result,
            error: toolResult.result.error,
          };
        });

        onUpdate(step);

        // Format tool results for the next turn (token-efficient)
        const toolResultMessages: { role: string; content: string }[] = toolResults.map(({ toolCall, result }) => ({
          role: 'user',
          content: formatToolResult(toolCall.name, result.result, result.success, result.error),
        }));

        conversationHistory = [...conversationHistory, ...toolResultMessages];
        stepCount++;

      } catch (error: any) {
        console.error('Agent step error:', error);

        const errorStep: AgentStep = {
          id: Math.random().toString(36).substring(7),
          thought: `Error occurred: ${error.message}`,
          timestamp: Date.now(),
        };

        onUpdate(errorStep);

        // Try to recover if we have intermediate results
        if (workingMemory.size > 0 && stepCount > 0) {
          finalResponse = `I encountered an error during step ${stepCount + 1}: ${error.message}. Here's what I found so far based on previous steps.`;
        } else {
          finalResponse = `An error occurred during execution: ${error.message}. Please try again or rephrase your request.`;
        }
        break;
      }
    }

    // If we hit the step limit, provide what we have
    if (stepCount >= maxSteps && !finalResponse) {
      finalResponse = "I've reached the maximum number of steps for this task. Here's what I've accomplished so far. If you need more, please continue the conversation.";
    }

    this.abortController = null;
    return finalResponse || (signal.aborted ? "Processing stopped by user." : "Task completed.");
  }

  /**
   * Build tool definitions based on the current provider
   * Uses the unified tool-definitions registry for single-source-of-truth
   */
  private buildToolDefinitions(): any[] {
    const tools: any[] = [];
    const isElectron = typeof window !== 'undefined' && (window as any).electronAPI;
    const format = this.settings.provider === 'google' ? 'google' : 'openai';

    // Add search tool
    if (this.settings.useSearch) {
      tools.push(getSearchTool(format as any));
    }

    // Get core + electron tool definitions from the registry
    const toolDefs = getToolDefinitions(format as any, isElectron);

    if (format === 'google') {
      // Google wraps function declarations in a container
      const functionDeclarations = [...toolDefs];

      // Add MCP tools in Google format
      const mcpToolDefs = mcpClient.getToolDefinitionsForProvider('google');
      functionDeclarations.push(...mcpToolDefs);

      tools.push({ functionDeclarations });
    } else {
      // OpenAI/Anthropic/OpenRouter/Alibaba format
      const functionDefinitions = [...toolDefs];

      // Add MCP tools in OpenAI format
      const mcpToolDefs = mcpClient.getToolDefinitionsForProvider('openai');
      functionDefinitions.push(...mcpToolDefs);

      tools.push(...functionDefinitions);
    }

    return tools;
  }

  /**
   * Generic tool executor for unknown tools
   */
  private getGenericToolExecutor(toolName: string): (args: any) => Promise<ToolResult> {
    return async (args: any) => {
      // Check if it's an MCP tool
      if (toolName.startsWith('mcp_')) {
        return mcpClient.executeMCPTool(toolName, args);
      }

      return {
        success: false,
        result: null,
        error: `Unknown tool: ${toolName}. Available tools: googleSearch, aiBrowser, codeInterpreter, shellExec, processManager, fileEdit, scheduler, fileSystemAccess, fileOperation, cliExecute, computerUse, get_pc_state, documentParse, deepResearch, dataAnalysis, memory, mcpStatus`,
      };
    };
  }
}
