import { BaseProvider, ProviderChatOptions, ProviderChatResult } from './base';
import { ModelInfo } from '../../types';
import { SYSTEM_INSTRUCTIONS } from '../instructions';

export class OpenAIProvider extends BaseProvider {
  constructor(apiKey: string, baseUrl: string, modelName: string) {
    super(apiKey, baseUrl, modelName);
  }

  async fetchModels(): Promise<ModelInfo[]> {
    const data = await this.request('/v1/models', { method: 'GET' });

    return data.data
      .filter((model: any) => model.object === 'model')
      .map((model: any) => ({
        id: model.id,
        name: model.id,
        maxTokens: (model as any).max_tokens,
        supportsVision: model.id.includes('vision') || model.id.includes('4o') || model.id.includes('claude') || model.id.includes('gemini'),
        supportsTools: !model.id.includes('embedding') && !model.id.includes('davinci'),
      }));
  }

  private safeParseJSON(str: string): any {
    if (!str || str.trim() === '') return null;
    try {
      return JSON.parse(str);
    } catch (e) {
      // During streaming, this is expected - return string as-is
      // or attempt to extract partial data if it starts with {
      if (str.startsWith('{') || str.startsWith('[')) {
        // Return as string - will be parsed when complete
        return str;
      }
      return str;
    }
  }

  async chat(
    messages: any[],
    options: ProviderChatOptions
  ): Promise<ProviderChatResult> {
    const formattedMessages = this.formatMessages(messages);

    const payload: any = {
      model: this.modelName,
      messages: formattedMessages,
    };

    const systemInstruction = options.systemInstruction || SYSTEM_INSTRUCTIONS;
    if (systemInstruction) {
      payload.messages.unshift({ role: 'system', content: systemInstruction });
    }

    if (options.tools && options.tools.length > 0) {
      payload.tools = options.tools.map(tool => {
        if (tool.type === 'function' && tool.function) {
          // Already in OpenAI format
          return tool;
        }
        // Handle Gemini-style or simple function format
        return {
          type: 'function',
          function: tool.functionDeclarations ? tool.functionDeclarations[0] : tool,
        };
      });
    }

    const stepId = Math.random().toString(36).substring(7);
    let fullContent = '';
    let toolCalls: any[] = [];

    if (options.onStep) {
      payload.stream = true;
      let buffer = '';

      await this.requestStream('/v1/chat/completions', {
        method: 'POST',
        body: JSON.stringify(payload),
        signal: options.signal,
      }, (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.slice(6);
            if (dataStr === '[DONE]') continue;
            try {
              const data = JSON.parse(dataStr);
              const delta = data.choices?.[0]?.delta;
              if (delta?.content) {
                fullContent += delta.content;
              }
              if (delta?.tool_calls) {
                // Buffer or update tool calls
                delta.tool_calls.forEach((tc: any) => {
                  let existing = toolCalls.find(t => t.index === tc.index);
                  if (existing) {
                    if (tc.function?.arguments) existing.args += tc.function.arguments;
                  } else {
                    toolCalls.push({
                      index: tc.index,
                      id: tc.id,
                      name: tc.function.name,
                      args: tc.function.arguments || ''
                    });
                  }
                });
              }

              options.onStep!({
                id: stepId,
                thought: fullContent,
                timestamp: Date.now(),
                toolCalls: toolCalls.map(tc => ({
                  id: tc.id || Math.random().toString(36).substring(7),
                  name: tc.name,
                  args: this.safeParseJSON(tc.args),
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
        toolCalls: toolCalls.map(tc => ({
          id: tc.id,
          name: tc.name,
          args: this.safeParseJSON(tc.args),
        })),
      };
    }

    const response = await this.request('/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: options.signal,
    });

    const choice = response.choices[0];
    const content = choice.message.content || '';
    const responseToolCalls = choice.message.tool_calls?.map((tc: any) => ({
      id: tc.id,
      name: tc.function.name,
      args: this.safeParseJSON(tc.function.arguments),
    }));

    return {
      content,
      toolCalls: responseToolCalls,
    };
  }

  protected getAuthHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
    };
  }
}
