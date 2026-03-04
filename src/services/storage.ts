import type { Session, Settings, CLIConfig, MCPServerConfig } from '../types.ts';

const SESSIONS_KEY = 'Omniclaw_sessions';
const SETTINGS_KEY = 'Omniclaw_settings';
const CLI_CONFIGS_KEY = 'Omniclaw_cli_configs';

// Helper to safely access localStorage (only available in browser/renderer)
const getStorage = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  // Return a no-op storage for Node.js/main process
  return {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
};

export const storage = {
  getSessions: (): Session[] => {
    const data = getStorage().getItem(SESSIONS_KEY);
    return data ? JSON.parse(data) : [];
  },

  saveSession: (session: Session) => {
    const sessions = storage.getSessions();
    const index = sessions.findIndex(s => s.id === session.id);
    if (index > -1) {
      sessions[index] = { ...session, updatedAt: Date.now() };
    } else {
      sessions.unshift({ ...session, createdAt: Date.now(), updatedAt: Date.now() });
    }
    getStorage().setItem(SESSIONS_KEY, JSON.stringify(sessions));
  },

  deleteSession: (id: string) => {
    const sessions = storage.getSessions();
    const filtered = sessions.filter(s => s.id !== id);
    getStorage().setItem(SESSIONS_KEY, JSON.stringify(filtered));
  },

  getSettings: (): Settings => {
    const data = getStorage().getItem(SETTINGS_KEY);
    const parsed = data ? JSON.parse(data) : null;
    return {
      provider: parsed?.provider || 'google',
      apiKey: parsed?.apiKey || '',
      model: parsed?.model || 'gemini-3.0-flash',
      customEndpoint: parsed?.customEndpoint,
      thinkingMode: parsed?.thinkingMode || false,
      useSearch: parsed?.useSearch ?? true,
      availableModels: parsed?.availableModels || [],
      isLoadingModels: parsed?.isLoadingModels || false,
      useCLIAI: parsed?.useCLIAI || false,
      operatorProfile: parsed?.operatorProfile || {},
    };
  },

  saveSettings: (settings: Settings) => {
    getStorage().setItem(SETTINGS_KEY, JSON.stringify(settings));
  },

  // CLI Configs
  getCLIConfigs: (): CLIConfig[] => {
    const data = getStorage().getItem(CLI_CONFIGS_KEY);
    return data ? JSON.parse(data) : [];
  },

  saveCLIConfig: (config: CLIConfig) => {
    const configs = storage.getCLIConfigs();
    const index = configs.findIndex(c => c.id === config.id);
    if (index > -1) {
      configs[index] = config;
    } else {
      configs.push(config);
    }
    getStorage().setItem(CLI_CONFIGS_KEY, JSON.stringify(configs));
  },

  deleteCLIConfig: (id: string) => {
    const configs = storage.getCLIConfigs();
    const filtered = configs.filter(c => c.id !== id);
    getStorage().setItem(CLI_CONFIGS_KEY, JSON.stringify(filtered));
  },

  getChannelConfig: (): any => {
    const data = getStorage().getItem('Omniclaw_channel_config');
    return data ? JSON.parse(data) : {};
  },

  saveChannelConfig: (config: any) => {
    getStorage().setItem('Omniclaw_channel_config', JSON.stringify(config));
  },

  // MCP Configs
  getMCPConfigs: (): MCPServerConfig[] => {
    const data = getStorage().getItem('Omniclaw_mcp_configs');
    return data ? JSON.parse(data) : [];
  },

  saveMCPConfig: (config: MCPServerConfig) => {
    const configs = storage.getMCPConfigs();
    const index = configs.findIndex(c => c.id === config.id);
    if (index > -1) {
      configs[index] = config;
    } else {
      configs.push(config);
    }
    getStorage().setItem('Omniclaw_mcp_configs', JSON.stringify(configs));
  },

  deleteMCPConfig: (id: string) => {
    const configs = storage.getMCPConfigs();
    const filtered = configs.filter(c => c.id !== id);
    getStorage().setItem('Omniclaw_mcp_configs', JSON.stringify(filtered));
  },
};
