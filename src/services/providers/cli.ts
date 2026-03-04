import { BaseProvider, ProviderChatOptions, ProviderChatResult } from './base';
import { ModelInfo } from '../../types';
import { CLIService } from '../cli';
import { storage } from '../storage';

const stripAnsi = (str: string) => str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');

export class CLIProvider extends BaseProvider {
    constructor(modelName: string) {
        super('cli-key', 'cli://', modelName);
    }

    async fetchModels(): Promise<ModelInfo[]> {
        const configs = storage.getCLIConfigs();
        return configs.map(c => ({
            id: c.id,
            name: c.name,
            supportsVision: false,
            supportsTools: true,
        }));
    }

    async chat(
        messages: any[],
        options: ProviderChatOptions
    ): Promise<ProviderChatResult> {
        const activeCLI = storage.getCLIConfigs().find(c => c.isActive);
        if (!activeCLI) throw new Error("No active CLI AI configuration found");

        const sessionId = (options as any).sessionId || 'default';
        const sessionCliId = `${activeCLI.id}-${sessionId}`;

        const lastMessage = messages[messages.length - 1];

        // Construct a prompt with history and system instructions
        const systemInstruction = options.systemInstruction;
        const conversationHistory = messages.slice(0, -1);

        let fullContextPrompt = `SYSTEM_INSTRUCTION:\n${systemInstruction}\n\n`;

        if (conversationHistory.length > 0) {
            fullContextPrompt += `CONVERSATION_HISTORY:\n${conversationHistory.map(m => `[${m.role.toUpperCase()}]: ${m.content}`).join('\n')}\n\n`;
        }

        const toolsEnabled = activeCLI.enableTools !== false; // Default to true if not specified

        // Inject tool definitions for the CLI model to understand capabilities
        if (toolsEnabled && options.tools && options.tools.length > 0) {
            fullContextPrompt += "## AVAILABLE TOOLS\n";
            fullContextPrompt += "You can use the following tools by providing a JSON code block:\n";
            for (const tool of options.tools) {
                // Handle Google-style wrapped format
                if ((tool as any).functionDeclarations && Array.isArray((tool as any).functionDeclarations)) {
                    for (const d of (tool as any).functionDeclarations) {
                        const toolName = d.name || 'unknown';
                        const toolDesc = d.description || '';
                        fullContextPrompt += `- **${toolName}**: ${toolDesc}\n`;
                        if (d.parameters) {
                            fullContextPrompt += `  Arguments Schema: ${JSON.stringify(d.parameters)}\n`;
                        }
                    }
                } else {
                    // Handle both flat tool format and OpenAI-style wrapped format
                    const t = (tool as any).function || tool;
                    const toolName = t.name || 'unknown';
                    const toolDesc = t.description || '';

                    fullContextPrompt += `- **${toolName}**: ${toolDesc}\n`;
                    if (t.parameters) {
                        fullContextPrompt += `  Arguments Schema: ${JSON.stringify(t.parameters)}\n`;
                    }
                }
            }
            fullContextPrompt += "\nTo call a tool, use this format:\n";
            fullContextPrompt += "```json\n{\n  \"call\": \"toolName\",\n  \"args\": {\n    \"param\": \"value\"\n  }\n}\n```\n\n";
        }

        fullContextPrompt += `${lastMessage.content}\n\nPlease respond with your thoughts and any tool calls in markdown JSON blocks as shown above.`;

        const stepId = Math.random().toString(36).substring(7);
        let fullOutput = '';
        let streamStarted = false;
        let unsubscribe: (() => void) | undefined;

        // Helper to send status updates
        const sendStatus = (statusText: string) => {
            if (options.onStep) {
                options.onStep({
                    id: stepId,
                    thought: `CLI AI (${activeCLI.name}) is status: ${statusText}`,
                    thoughtBlock: fullOutput || statusText,
                    timestamp: Date.now(),
                });
            }
        };

        if (options.onStep) {
            unsubscribe = CLIService.onOutput((data) => {
                if (data.id === sessionCliId) {
                    const cleaned = stripAnsi(data.output);

                    const isNoise =
                        cleaned.trim() === '' ||
                        (cleaned.includes('\r') && cleaned.length < 3); // Only filter very short control chars

                    if (isNoise && !streamStarted) return;
                    if (!isNoise) streamStarted = true;

                    fullOutput += cleaned;

                    // Update UI with the latest buffer
                    const terminalView = `### 🖥️ CLI TERMINAL: ${activeCLI.name}\n\`\`\`text\n${fullOutput.trim()}\n\`\`\``;

                    options.onStep!({
                        id: stepId,
                        thought: `CLI AI is responding...`,
                        thoughtBlock: terminalView,
                        timestamp: Date.now(),
                    });
                }
            });
        }

        try {
            const activeProcesses = await CLIService.list();
            const isRunning = activeProcesses.some(p => p.id === sessionCliId);

            const isQoder = activeCLI.command.toLowerCase().includes('qodercli');
            const isOpencode = activeCLI.command.toLowerCase().includes('opencode');
            const useOneShot = activeCLI.oneShot || (isQoder && !isRunning) || (isOpencode && !isRunning);

            // Build the final prompt
            let promptToSend = "";
            if (!isRunning) {
                promptToSend = fullContextPrompt;
            } else {
                // For persistent sessions, we still prepend a concise context reminder 
                // to ensure the model remembers its persona and tool schemas
                const toolReminder = toolsEnabled ?
                    "\n\n### AVAILABLE TOOLS\nYou can use Omniclaw tools by providing a JSON code block: `{\"call\": \"toolName\", \"args\": {...}}`. Use \"getToolInventory\" to see full list." : "";

                promptToSend = `### SYSTEM REMINDER\n${systemInstruction.slice(0, 300)}...${toolReminder}\n\n### USER\n${lastMessage.content}`;
            }

            if (useOneShot) {
                // One-shot mode: avoid TUI by using the command-line flags
                sendStatus(`Running in one-shot mode (${activeCLI.name})...`);

                let oneShotCmd = activeCLI.command;
                const promptFlag = activeCLI.promptFlag || (isQoder ? '-p' : '');
                const continueFlag = activeCLI.continueFlag || (isQoder && isRunning ? '-c' : '');

                // Add flags if missing
                if (continueFlag && !oneShotCmd.includes(continueFlag)) oneShotCmd += ` ${continueFlag}`;
                // We handle the prompt string inline if it's NOT qodercli/opencode, for backward compatibility
                // with simple shells that expect an argument. But for Qoder/Opencode, we pipe via stdin.

                const tempId = `oneshot-${Date.now()}`;
                let fullCommand = oneShotCmd;
                let streamPrompt = false;

                if (isQoder) {
                    if (promptFlag && !oneShotCmd.includes(promptFlag)) fullCommand += ` ${promptFlag} "-"`;
                    streamPrompt = true;
                } else if (isOpencode) {
                    if (!fullCommand.includes('run')) fullCommand += ' run';
                    streamPrompt = true;
                } else {
                    if (promptFlag && !oneShotCmd.includes(promptFlag)) fullCommand += ` ${promptFlag}`;
                    const escapedPrompt = promptToSend.replace(/"/g, '""');
                    fullCommand = `${fullCommand} "${escapedPrompt}"`;
                }

                const spawnResult = await CLIService.spawn({
                    ...activeCLI,
                    id: tempId,
                    command: fullCommand
                });

                if (!spawnResult.success) throw new Error(spawnResult.error || "CLI Spawn failed");

                if (streamPrompt) {
                    await CLIService.send(tempId, promptToSend, {
                        waitForOutput: false,
                        sendEof: true
                    });
                }

                // Wait for the result and collect output
                let oneShotOutput = '';
                const timeout = 180000;
                const start = Date.now();

                while (Date.now() - start < timeout) {
                    const out = await CLIService.getOutput(tempId);
                    if (out.success) {
                        oneShotOutput = out.output;
                    }
                    const active = await CLIService.list();
                    if (!active.some(p => p.id === tempId)) break;

                    // Periodically update UI with progress if possible
                    if (options.onStep && oneShotOutput) {
                        options.onStep({
                            id: stepId,
                            thought: `CLI AI is thinking...`,
                            thoughtBlock: `### 🖥️ CLI OUTPUT: ${activeCLI.name}\n\`\`\`text\n${stripAnsi(oneShotOutput).trim()}\n\`\`\``,
                            timestamp: Date.now(),
                        });
                    }

                    await new Promise(r => setTimeout(r, 1000));
                }

                await CLIService.kill(tempId);

                // One final check of the output buffer (now from dead cache)
                const finalOut = await CLIService.getOutput(tempId);
                if (finalOut.success) {
                    oneShotOutput = finalOut.output;
                }

                const responseText = stripAnsi(oneShotOutput).trim() || "No output received from CLI tool.";
                return {
                    content: responseText,
                    toolCalls: this.parseToolCalls(responseText).length > 0 ? this.parseToolCalls(responseText) : undefined,
                };
            }

            // --- Interactive / Streaming Mode (Fallback) ---
            if (!isRunning) {
                sendStatus("Spawning CLI process...");
                await CLIService.spawn({ ...activeCLI, id: sessionCliId });
                // Give it a moment to show welcome msg
                await new Promise(r => setTimeout(r, 2000));
            } else {
                sendStatus("Re-using active CLI process...");
            }

            // Phase 1: Wait for the CLI to be ready (look for common prompt indicators)
            sendStatus("Checking model readiness...");
            let isReady = false;
            const startTimeReady = Date.now();
            const readyMarkers = ['>', '$', '#', '?', 'user:', 'input:', 'Type your', 'assistant:', 'message...'];

            while (!isReady && Date.now() - startTimeReady < 45000) {
                if (options.signal?.aborted) throw new Error("AbortError");
                const output = await CLIService.getOutput(sessionCliId);
                if (output.success) {
                    const lowOutput = (output.output || '').toLowerCase();
                    if (output.isReady || readyMarkers.some(m => lowOutput.includes(m.toLowerCase()))) {
                        isReady = true;
                        break;
                    }
                }
                await new Promise(resolve => setTimeout(resolve, 1000));
            }

            // Phase 2: Send prompt
            sendStatus("Handing off prompt to CLI...");

            // Explicitly show the user what we are "typing" into the terminal
            // We only do this if the process doesn't echo it, but for TUIs it's often better to show it clearly
            // We'll wrap it in a marker so it stands out
            const promptEcho = `\n>>> USER PROMPT SENT >>>\n${promptToSend}\n<<<<<<<<<<<<<<<<<<<<<<<\n`;
            fullOutput += promptEcho;

            // Trigger a UI update with the "typed" command
            if (options.onStep) {
                const terminalView = `### 🖥️ CLI TERMINAL: ${activeCLI.name}\n\`\`\`text\n${fullOutput.trim()}\n\`\`\``;
                options.onStep({
                    id: stepId,
                    thought: `CLI AI is processing: "${promptToSend.slice(0, 50)}..."`,
                    thoughtBlock: terminalView,
                    timestamp: Date.now(),
                });
            }

            // Wait a tiny bit to make the "typing" visible before the response starts
            await new Promise(r => setTimeout(r, 800));

            const result = await CLIService.send(sessionCliId, promptToSend, { timeout: 180000 });

            if (!result.success) throw new Error(result.error || "CLI Communication failed");

            // Clean up the output and parse for tools
            const responseText = stripAnsi(result.output || '').trim();
            const toolCalls = this.parseToolCalls(responseText);

            return {
                content: responseText,
                toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
            };
        } finally {
            if (unsubscribe) unsubscribe();
        }
    }

    private parseToolCalls(text: string): any[] {
        const toolCalls: any[] = [];
        // Enhanced regex for code blocks with either json or no language tag
        const codeBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/g;
        let match;

        while ((match = codeBlockRegex.exec(text)) !== null) {
            try {
                const content = match[1].trim();
                // Basic check if it looks like a tool call JSON
                if (content.startsWith('{')) {
                    const parsed = JSON.parse(content);
                    const toolName = parsed.tool || parsed.action || parsed.call || parsed.name || parsed.function;
                    if (toolName) {
                        toolCalls.push({
                            id: Math.random().toString(36).substring(7),
                            name: toolName,
                            args: parsed.args || parsed.params || parsed.arguments || parsed.parameters || parsed,
                        });
                    }
                }
            } catch (e) {
                // Not valid JSON or ignore
            }
        }

        return toolCalls;
    }
}
