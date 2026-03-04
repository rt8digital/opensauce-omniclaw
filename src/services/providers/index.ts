export { BaseProvider } from './base.ts';
export { GoogleProvider } from './google.ts';
export { OpenAIProvider } from './openai.ts';
export { AnthropicProvider } from './anthropic.ts';
export { OpenRouterProvider } from './openrouter.ts';
export { AlibabaProvider } from './alibaba.ts';
export { CLIProvider } from './cli.ts';

import { BaseProvider } from './base.ts';
import { GoogleProvider } from './google.ts';
import { OpenAIProvider } from './openai.ts';
import { AnthropicProvider } from './anthropic.ts';
import { OpenRouterProvider } from './openrouter.ts';
import { AlibabaProvider } from './alibaba.ts';
import { CLIProvider } from './cli.ts';
import type { Provider, ModelInfo } from '../../types.ts';

export function createProvider(provider: Provider, apiKey: string, model: string): BaseProvider {
  switch (provider) {
    case 'google':
      return new GoogleProvider(apiKey, model);
    case 'openai':
      return new OpenAIProvider(apiKey, 'https://api.openai.com', model);
    case 'anthropic':
      return new AnthropicProvider(apiKey, 'https://api.anthropic.com', model);
    case 'openrouter':
      return new OpenRouterProvider(apiKey, model);
    case 'alibaba':
      return new AlibabaProvider(apiKey, model);
    case 'cli':
      return new CLIProvider(model);
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

export const PROVIDER_CONFIGS: Record<Provider, { name: string; baseUrl: string; requiresApiKey: boolean }> = {
  google: {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    requiresApiKey: true,
  },
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com',
    requiresApiKey: true,
  },
  anthropic: {
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    requiresApiKey: true,
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api',
    requiresApiKey: true,
  },
  alibaba: {
    name: 'Alibaba Cloud (Qwen)',
    baseUrl: 'https://dashscope.aliyuncs.com',
    requiresApiKey: true,
  },
  cli: {
    name: 'CLI AI',
    baseUrl: 'cli://',
    requiresApiKey: false,
  },
};
