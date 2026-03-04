import { ModelInfo, Settings, Message, Attachment, AgentStep } from '../../types.ts';

export interface ProviderChatOptions {
  systemInstruction?: string;
  tools?: any[];
  thinkingMode?: boolean;
  onStep?: (step: AgentStep) => void;
  signal?: AbortSignal;
}

export interface ProviderChatResult {
  content: string;
  toolCalls?: any[];
  thinkingContent?: string;
}

export abstract class BaseProvider {
  protected apiKey: string;
  protected baseUrl: string;
  protected modelName: string;

  constructor(apiKey: string, baseUrl: string, modelName: string) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
    this.modelName = modelName;
  }

  abstract fetchModels(): Promise<ModelInfo[]>;

  abstract chat(
    messages: any[],
    options: ProviderChatOptions
  ): Promise<ProviderChatResult>;

  protected async request(endpoint: string, options: RequestInit): Promise<any> {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
        ...this.getAuthHeaders(),
        ...options.headers,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API Error (${response.status}): ${error}`);
    }

    return response.json();
  }

  protected getAuthHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
    };
  }

  protected async requestStream(
    endpoint: string,
    options: RequestInit,
    onChunk: (chunk: string) => void
  ): Promise<void> {
    const url = `${this.baseUrl}${endpoint}`;
    const response = await fetch(url, {
      ...options,
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
        ...this.getAuthHeaders(),
        ...options.headers,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`API Error (${response.status}): ${error}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error('Response body not readable');

    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      onChunk(chunk);
    }
  }

  protected formatMessages(messages: any[], attachments?: Attachment[]): any[] {
    return messages.map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));
  }
}
