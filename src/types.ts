export type MessageRole = 'user' | 'assistant' | 'system';

export type Provider = 'google' | 'openai' | 'anthropic' | 'openrouter' | 'alibaba' | 'cli';

export interface ModelInfo {
  id: string;
  name: string;
  description?: string;
  maxTokens?: number;
  supportsVision?: boolean;
  supportsTools?: boolean;
}

export interface ProviderConfig {
  name: string;
  baseUrl: string;
  modelsEndpoint?: string;
  authHeader?: string;
  requiresApiKey: boolean;
}

export interface OperatorProfile {
  name?: string;
  companyName?: string;
  phone?: string;
  registrationNumber?: string;
  address?: string;
  socialMedia?: string;
  about?: string;
  additionalInfo?: string;
}

export interface Settings {
  provider: Provider;
  apiKey?: string;
  model: string;
  customEndpoint?: string;
  thinkingMode: boolean;
  useSearch: boolean;
  availableModels: ModelInfo[];
  isLoadingModels: boolean;
  useCLIAI: boolean;
  cliToolId?: string;
  operatorProfile?: OperatorProfile;
}

export type AttachmentType = 'image' | 'document' | 'code' | 'spreadsheet' | 'pdf';

export interface Attachment {
  type: AttachmentType;
  mimeType: string;
  name: string;
  data: string; // base64 for images, text content for docs/code
  size: number;
  extension: string;
  url?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  args: any;
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: any;
  error?: string;
}

export interface AgentStep {
  id: string;
  thought: string;
  thoughtBlock?: string; // For thinking mode reasoning
  toolCalls?: ToolCall[];
  timestamp: number;
}

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  type?: 'text' | 'canvas';
  canvasData?: any;
  attachments?: Attachment[];
  steps?: AgentStep[];
  timestamp: number;
  isLoading?: boolean; // Loading state for AI processing
  metadata?: {
    channel?: string; // 'whatsapp', 'slack', etc.
    peerId?: string; // Sender ID (e.g., phone number)
    channelId?: string; // Channel-specific ID
    [key: string]: any;
  };
}

export interface Session {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

export interface AgentState {
  isProcessing: boolean;
  currentTask?: string;
  messages: Message[];
}

export interface CLIConfig {
  id: string;
  name: string;
  command: string;
  workingDir?: string;
  env?: Record<string, string>;
  isActive: boolean;
  /** Command to use for one-shot prompts (e.g., "-p" or "--prompt") */
  promptFlag?: string;
  /** Command to use to continue conversation (e.g., "-c" or "--continue") */
  continueFlag?: string;
  /** Whether to use one-shot mode (restart process for each prompt) vs streaming into open process */
  oneShot?: boolean;
  /** Whether to enable Omniclaw tools (aiBrowser, shellExec, etc.) for this CLI AI */
  enableTools?: boolean;
  /** Whether to enable Omniclaw skills (SkillRegistry) for this CLI AI */
  enableSkills?: boolean;
}

export interface SkillConfig {
  enabled: boolean;
  skillsDir?: string;
  allowCustomSkills: boolean;
  requirePermission: boolean;
}

export interface MCPServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'sse';
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  autoConnect: boolean;
  isActive: boolean;
}

// Window.electronAPI type is defined in electron/electron.d.ts
