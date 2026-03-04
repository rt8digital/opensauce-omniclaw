import { BaseProvider, ProviderChatOptions, ProviderChatResult } from './base';
import { ModelInfo } from '../../types';
import { SYSTEM_INSTRUCTIONS } from '../instructions';

export class AnthropicProvider extends BaseProvider {
  constructor(apiKey: string, baseUrl: string, modelName: string) {
    super(apiKey, baseUrl, modelName);
  }

  private safeParseJSON(str: string): any {
    if (!str || str.trim() === '') return null;
    try {
      return JSON.parse(str);
    } catch (e) {
      // During streaming, this is expected - return string as-is
      if (str.startsWith('{') || str.startsWith('[')) {
        return str;
      }
      return str;
    }
  }

  async fetchModels(): Promise<ModelInfo[]> {
    const data = await this.request('/v1/models', { method: 'GET' });

    return data.data.map((model: any) => ({
      id: model.id,
      name: model.id,
      maxTokens: (model as any).max_tokens,
      supportsVision: model.id.includes('vision') || model.id.includes('sonnet') || model.id.includes('opus'),
      supportsTools: true,
    }));
  }

  async chat(
    messages: any[],
    options: ProviderChatOptions
  ): Promise<ProviderChatResult> {
    // Anthropic uses a different message format
    const systemMessage = messages.find(m => m.role === 'system');
    const conversationMessages = messages.filter(m => m.role !== 'system');

    const formattedMessages = conversationMessages.map(msg => ({
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: msg.content,
    }));

    const payload: any = {
      model: this.modelName,
      max_tokens: 4096,
      messages: formattedMessages,
    };

    const systemInstruction = options.systemInstruction || SYSTEM_INSTRUCTIONS;
    if (systemInstruction || systemMessage) {
      payload.system = systemInstruction || systemMessage?.content;
    }

    if (options.tools && options.tools.length > 0) {
      payload.tools = options.tools.flatMap((tool: any) =>
        tool.functionDeclarations || [tool]
      ).map((fn: any) => ({
        name: fn.name,
        description: fn.description,
        input_schema: fn.parameters || { type: 'object', properties: {} },
      }));
    }

    const stepId = Math.random().toString(36).substring(7);
    let fullContent = '';
    let toolCalls: any[] = [];

    if (options.onStep) {
      payload.stream = true;
      let buffer = '';

      await this.requestStream('/v1/messages', {
        method: 'POST',
        body: JSON.stringify(payload),
        signal: options.signal,
      }, (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        let currentEvent = '';
        for (const line of lines) {
          if (line.startsWith('event: ')) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            const dataStr = line.slice(6);
            try {
              const data = JSON.parse(dataStr);

              if (data.type === 'content_block_delta') {
                if (data.delta?.type === 'text_delta') {
                  fullContent += data.delta.text;
                } else if (data.delta?.type === 'input_json_delta') {
                  // Buffer tool call arguments
                  const tc = toolCalls[data.index];
                  if (tc) {
                    tc.argsString += data.delta.partial_json;
                  }
                }
              } else if (data.type === 'content_block_start') {
                if (data.content_block?.type === 'tool_use') {
                  toolCalls[data.index] = {
                    id: data.content_block.id,
                    name: data.content_block.name,
                    argsString: '',
                  };
                }
              }

              options.onStep!({
                id: stepId,
                thought: fullContent,
                timestamp: Date.now(),
                toolCalls: toolCalls.filter(Boolean).map(tc => ({
                  id: tc.id || Math.random().toString(36).substring(7),
                  name: tc.name,
                  args: this.safeParseJSON(tc.argsString),
                  status: 'pending'
                }))
              });
            } catch (e) {
              // Partial JSON or other error
            }
          }
        }
      });

      return {
        content: fullContent,
        toolCalls: toolCalls.filter(Boolean).map(tc => ({
          id: tc.id,
          name: tc.name,
          args: this.safeParseJSON(tc.argsString),
        })),
      };
    }

    const response = await this.request('/v1/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: options.signal,
    });

    const content = response.content
      .filter((c: any) => c.type === 'text')
      .map((c: any) => c.text)
      .join('');

    const responseToolCalls = response.content
      .filter((c: any) => c.type === 'tool_use')
      .map((tc: any) => ({
        id: tc.id,
        name: tc.name,
        args: tc.input,
      }));

    return {
      content,
      toolCalls: responseToolCalls,
    };
  }

  protected getAuthHeaders(): Record<string, string> {
    return {
      'x-api-key': this.apiKey,
      'anthropic-version': '2023-06-01',
    };
  }
}
