import { OpenAIProvider } from './openai';
import { ModelInfo } from '../../types';

export class AlibabaProvider extends OpenAIProvider {
  constructor(apiKey: string, modelName: string) {
    super(apiKey, 'https://dashscope.aliyuncs.com/compatible-mode', modelName);
  }

  async fetchModels(): Promise<ModelInfo[]> {
    const data = await this.request('/v1/models', { method: 'GET' });

    return data.data.map((model: any) => ({
      id: model.id,
      name: model.id,
      maxTokens: (model as any).max_tokens,
      supportsVision: model.id.includes('vl') || model.id.includes('vision'),
      supportsTools: !model.id.includes('embedding') && !model.id.includes('tts'),
    }));
  }
}
