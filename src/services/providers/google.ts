import { GoogleGenAI, Type, GenerateContentResponse, ThinkingLevel } from "@google/genai";
import { BaseProvider, ProviderChatOptions, ProviderChatResult } from './base.ts';
import { ModelInfo, Attachment, AgentStep } from '../../types.ts';
import { SYSTEM_INSTRUCTIONS } from '../instructions.ts';

export class GoogleProvider extends BaseProvider {
  private ai: GoogleGenAI;

  constructor(apiKey: string, modelName: string) {
    super(apiKey, '', modelName);
    this.ai = new GoogleGenAI({ apiKey });
  }

  async fetchModels(): Promise<ModelInfo[]> {
    // Google doesn't have a public models API for Gemini yet
    // Return known models
    return [
      { id: 'gemini-2.5-flash-preview', name: 'Gemini 2.5 Flash Preview', supportsVision: true, supportsTools: true },
      { id: 'gemini-2.5-pro-preview', name: 'Gemini 2.5 Pro Preview', supportsVision: true, supportsTools: true },
      { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', supportsVision: true, supportsTools: true },
      { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview', supportsVision: true, supportsTools: true, maxTokens: 65536 },
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', supportsVision: true, supportsTools: true },
      { id: 'gemini-2.0-flash-lite-preview', name: 'Gemini 2.0 Flash Lite Preview', supportsVision: true, supportsTools: true },
    ];
  }

  async chat(
    messages: any[],
    options: ProviderChatOptions
  ): Promise<ProviderChatResult> {
    const modelToUse = options.thinkingMode ? 'gemini-3.1-pro-preview' : this.modelName;

    const tools: any[] = [];
    if (options.tools) {
      tools.push(...options.tools);
    }

    const config: any = {
      systemInstruction: options.systemInstruction || SYSTEM_INSTRUCTIONS,
      tools,
    };

    if (options.thinkingMode) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
    }

    const chat = this.ai.chats.create({
      model: modelToUse,
      config,
    });

    const lastMessage = messages[messages.length - 1];

    // Create a stable step ID for streaming
    const stepId = Math.random().toString(36).substring(7);
    let fullText = '';
    let fullThinking = '';
    let functionCalls: any[] | undefined;

    try {
      const responseStream = await chat.sendMessageStream({ message: lastMessage.content });

      for await (const chunk of responseStream) {
        if (options.signal?.aborted) throw new Error("AbortError");
        let textChunk = '';
        try {
          // Google's SDK has changed over versions. Try the standard text() method first.
          const anyChunk = chunk as any;
          if (typeof anyChunk.text === 'function') {
            textChunk = anyChunk.text();
          } else if (typeof anyChunk.text === 'string') {
            textChunk = anyChunk.text;
          }
        } catch (e) {
          // Chunk may only contain thinking or function calls
        }
        fullText += textChunk;

        // Extract thinking if present
        const thoughtPart = chunk.candidates?.[0]?.content?.parts?.find((p: any) => 'thought' in p);
        if (thoughtPart) {
          fullThinking += (thoughtPart as any).thought;
        }

        // Capture function calls (usually come in one of the first chunks or a specific one)
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          functionCalls = chunk.functionCalls;
        }

        // Notify caller of progress if we have thinking or text
        if (options.onStep && (textChunk || fullThinking)) {
          options.onStep({
            id: stepId,
            thought: fullText,
            thoughtBlock: fullThinking || undefined,
            timestamp: Date.now(),
            toolCalls: functionCalls?.map(tc => ({
              id: tc.id || Math.random().toString(36).substring(7),
              name: tc.name,
              args: tc.args,
              status: 'pending'
            }))
          });
        }
      }

      return {
        content: fullText,
        toolCalls: functionCalls,
        thinkingContent: fullThinking || undefined,
      };
    } catch (error: any) {
      console.error('Gemini Stream Error:', error);
      throw error;
    }
  }
}
