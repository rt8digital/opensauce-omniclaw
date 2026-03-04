import { OpenAIProvider } from './openai';
import { ModelInfo } from '../../types';

export class OpenRouterProvider extends OpenAIProvider {
  constructor(apiKey: string, modelName: string) {
    super(apiKey, 'https://openrouter.ai/api', modelName);
  }

  async fetchModels(): Promise<ModelInfo[]> {
    const data = await this.request('/v1/models', { method: 'GET' });

    return data.data.map((model: any) => ({
      id: model.id,
      name: model.name || model.id,
      description: model.description,
      maxTokens: (model as any).context_length,
      supportsVision: (model as any).top_provider?.max_completion_tokens ? true : false,
      supportsTools: true,
    }));
  }

  protected getAuthHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.apiKey}`,
      'HTTP-Referer': 'https://github.com/manus-ai-reborn',
      'X-Title': 'Omniclaw',
    };
  }
}
