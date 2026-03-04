import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Save, Key, Cpu, Zap, RefreshCw, CheckCircle2, AlertCircle, Loader2, Globe, Terminal, Plus, Trash2, MessageSquare } from 'lucide-react';
import { Settings, Provider, ModelInfo, CLIConfig } from '../types';
import { storage } from '../services/storage';
import { AgentService } from '../services/gemini';
import { PROVIDER_CONFIGS } from '../services/providers';
import { CLIService } from '../services/cli';
import ChannelsSettings from './ChannelsSettings';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (settings: Settings) => void;
}

export default function SettingsModal({ isOpen, onClose, onSave }: SettingsModalProps) {
  const [settings, setSettings] = useState<Settings>(storage.getSettings());
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<{ success: boolean; error?: string } | null>(null);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'ai' | 'channels' | 'cli' | 'advanced'>('ai');
  const [testingCliId, setTestingCliId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { success: boolean; error?: string }>>({});

  // Channel configs
  const [channelConfig, setChannelConfig] = useState<any>(storage.getChannelConfig?.() || {});

  // CLI configs
  const [cliConfigs, setCliConfigs] = useState<CLIConfig[]>(storage.getCLIConfigs());
  const [isElectron, setIsElectron] = useState(false);
  const [newCliConfig, setNewCliConfig] = useState<Partial<CLIConfig>>({
    id: '',
    name: '',
    command: '',
    workingDir: 'C:\\Users\\Ilyas Shamoon\\Desktop\\Omniclaw', // Default working directory
    isActive: false,
  });
  const [isAddingCli, setIsAddingCli] = useState(false);

  useEffect(() => {
    setIsElectron(typeof window !== 'undefined' && (window as any).electronAPI);
  }, []);

  // Fetch models when provider or API key changes
  useEffect(() => {
    if (settings.apiKey && settings.apiKey.length > 10) {
      fetchModels();
    }
  }, [settings.provider]);

  const fetchModels = async () => {
    if (!settings.apiKey) return;

    setIsFetchingModels(true);
    try {
      const testService = new AgentService({
        ...settings,
        model: settings.model || getDefaultModel(settings.provider),
      });
      const models = await testService.fetchModels();
      setSettings(prev => ({ ...prev, availableModels: models }));
      setConnectionTestResult({ success: true });
    } catch (error: any) {
      console.error('Failed to fetch models:', error);
      setConnectionTestResult({ success: false, error: error.message });
    } finally {
      setIsFetchingModels(false);
    }
  };

  const testConnection = async () => {
    if (!settings.apiKey) {
      setConnectionTestResult({ success: false, error: 'API key is required' });
      return;
    }

    setIsTestingConnection(true);
    setConnectionTestResult(null);

    try {
      const testService = new AgentService({
        ...settings,
        model: settings.model || getDefaultModel(settings.provider),
      });
      const result = await testService.testConnection();
      setConnectionTestResult(result);

      if (result.success) {
        // Fetch models on successful connection
        await fetchModels();
      }
    } catch (error: any) {
      setConnectionTestResult({ success: false, error: error.message });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleSave = () => {
    storage.saveSettings(settings);
    // Save all CLI configs
    cliConfigs.forEach(config => storage.saveCLIConfig(config));
    // Save channel config
    if (storage.saveChannelConfig) {
      storage.saveChannelConfig(channelConfig);
    }
    onSave(settings);
    onClose();
  };

  // CLI config handlers
  const handleAddCliConfig = async () => {
    if (!newCliConfig.id || !newCliConfig.command) return;

    // Check if command exists
    if (isElectron) {
      const checkResult = await CLIService.checkCommand(newCliConfig.command.split(' ')[0]);
      if (!checkResult.exists) {
        alert(`Command "${newCliConfig.command.split(' ')[0]}" not found. Please ensure it's installed and in your PATH.`);
        return;
      }
    }

    const config: CLIConfig = {
      id: newCliConfig.id!,
      name: newCliConfig.name || newCliConfig.id!,
      command: newCliConfig.command!,
      workingDir: newCliConfig.workingDir,
      isActive: newCliConfig.isActive ?? false,
      enableTools: true,
      enableSkills: true,
      env: {},
    };

    setCliConfigs(prev => [...prev, config]);
    storage.saveCLIConfig(config);
    setNewCliConfig({ id: '', name: '', command: '', workingDir: 'C:\\Users\\Ilyas Shamoon\\Desktop\\Omniclaw', isActive: false });
    setIsAddingCli(false);
  };

  const handleRemoveCliConfig = (id: string) => {
    setCliConfigs(prev => prev.filter(c => c.id !== id));
    storage.deleteCLIConfig(id);
  };

  const handleToggleCliActive = (id: string) => {
    setCliConfigs(prev => prev.map(c =>
      c.id === id ? { ...c, isActive: !c.isActive } : { ...c, isActive: false }
    ));
  };

  const handleTestCliConfig = async (config: CLIConfig) => {
    setTestingCliId(config.id);
    try {
      if (isElectron) {
        // 1. Check if process exists, if not, try to spawn
        const activeProcesses = await CLIService.list();
        const isRunning = activeProcesses.some(p => p.id === config.id);

        if (!isRunning) {
          const spawnResult = await CLIService.spawn({ ...config });
          if (!spawnResult.success) {
            throw new Error(spawnResult.error || "Failed to spawn CLI process");
          }
          // Wait a bit for initial output
          await new Promise(resolve => setTimeout(resolve, 1000));
        }

        // 2. Ping test: Send a simple version or help command
        // We use a short timeout for the test
        const result = await CLIService.send(config.id, "version", { timeout: 10000 });

        if (result.success) {
          setTestResult(prev => ({ ...prev, [config.id]: { success: true } }));
        } else {
          setTestResult(prev => ({ ...prev, [config.id]: { success: false, error: result.error || "No response from CLI" } }));
        }
      } else {
        setTestResult(prev => ({ ...prev, [config.id]: { success: false, error: "Cloud mode doesn't support CLI testing." } }));
      }
    } catch (error: any) {
      setTestResult(prev => ({ ...prev, [config.id]: { success: false, error: error.message } }));
    } finally {
      setTestingCliId(null);
      // Clear result after 5 seconds
      setTimeout(() => {
        setTestResult(prev => {
          const next = { ...prev };
          delete next[config.id];
          return next;
        });
      }, 5000);
    }
  };

  const getDefaultModel = (provider: Provider): string => {
    const defaults: Record<Provider, string> = {
      google: 'gemini-3.0-flash',
      openai: 'gpt-4o',
      anthropic: 'claude-3-5-sonnet-latest',
      openrouter: 'google/gemini-flash-1.5',
      alibaba: 'qwen-plus',
      cli: 'local-model'
    };
    return defaults[provider];
  };

  const providerConfig = PROVIDER_CONFIGS[settings.provider];

  const sidebarItems = [
    { id: 'ai' as const, name: 'AI Provider', icon: Cpu },
    { id: 'channels' as const, name: 'Channels', icon: MessageSquare },
    { id: 'cli' as const, name: 'CLI Tools', icon: Terminal },
    { id: 'advanced' as const, name: 'Advanced', icon: Zap },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-0 md:p-8 bg-black/40 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            className="bg-white md:rounded-3xl w-full h-full max-w-7xl max-h-[95vh] flex flex-col overflow-hidden shadow-2xl border border-line"
          >
            {/* Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white z-20">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-ink flex items-center justify-center shadow-sm">
                  <Cpu className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">System Settings</h2>
                  <p className="text-xs opacity-50 font-medium uppercase tracking-wider">Configure your AI experience</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 hover:bg-black/5 rounded-full transition-all hover:rotate-90 duration-300"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 flex overflow-hidden">
              {/* Sidebar */}
              <div className="w-64 border-r border-line bg-gray-50/50 p-4 space-y-2 overflow-y-auto">
                {sidebarItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setActiveSettingsTab(item.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${activeSettingsTab === item.id
                      ? 'bg-white shadow-sm border border-line text-ink'
                      : 'text-gray-500 hover:bg-black/5 hover:text-ink'
                      }`}
                  >
                    <item.icon className={`w-4 h-4 ${activeSettingsTab === item.id ? 'text-ink' : 'opacity-40'}`} />
                    {item.name}
                    {activeSettingsTab === item.id && (
                      <motion.div
                        layoutId="activeTab"
                        className="ml-auto w-1.5 h-1.5 rounded-full bg-ink"
                      />
                    )}
                  </button>
                ))}

                <div className="mt-8 pt-8 border-t border-line px-4">
                  <div className="bg-ink/5 rounded-2xl p-4 space-y-3">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink/40">AI Engine</p>
                    <div className="flex bg-white p-1 rounded-xl border border-line">
                      <button
                        onClick={() => setSettings({ ...settings, useCLIAI: false })}
                        className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${!settings.useCLIAI ? 'bg-ink text-white shadow-sm' : 'text-ink/40 hover:text-ink'
                          }`}
                      >
                        API AI
                      </button>
                      <button
                        onClick={() => {
                          if (isElectron) setSettings({ ...settings, useCLIAI: true });
                          else alert("CLI AI requires the desktop app.");
                        }}
                        className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${settings.useCLIAI ? 'bg-ink text-white shadow-sm' : 'text-ink/40 hover:text-ink'
                          }`}
                      >
                        CLI AI
                      </button>
                    </div>
                    <p className="text-[9px] leading-relaxed text-ink/60">
                      {settings.useCLIAI
                        ? "Currently using local CLI AI for responses. Best for privacy and custom models."
                        : "Currently using cloud API AI for responses. Best for speed and advanced reasoning."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Content Area */}
              <div className="flex-1 overflow-y-auto px-6 md:px-12 py-12 bg-white scroll-smooth">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeSettingsTab}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    {activeSettingsTab === 'ai' && (
                      <div className="max-w-3xl space-y-8">
                        <div>
                          <h3 className="text-lg font-semibold mb-1">AI Provider Configuration</h3>
                          <p className="text-sm text-gray-500">Select your preferred AI service and configure credentials.</p>
                        </div>

                        {settings.useCLIAI && (
                          <motion.div
                            initial={{ opacity: 0, y: -10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="p-5 bg-ink border border-line rounded-3xl text-white flex items-center gap-4 shadow-lg"
                          >
                            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                              <Terminal className="w-6 h-6 text-white" />
                            </div>
                            <div className="flex-1">
                              <p className="text-sm font-bold">CLI AI Overwrite Active</p>
                              <p className="text-[11px] text-white/60 leading-relaxed font-medium">
                                The system is currently routing all prompts to your local CLI tool instead of the cloud provider below.
                                Disable "CLI AI" in the sidebar to use API models.
                              </p>
                            </div>
                            <button
                              onClick={() => setSettings({ ...settings, useCLIAI: false })}
                              className="px-4 py-2 bg-white text-ink rounded-xl text-[10px] font-bold uppercase tracking-widest hover:opacity-90 transition-opacity"
                            >
                              Deactivate CLI
                            </button>
                          </motion.div>
                        )}

                        {/* Provider Selection */}
                        <div className={`space-y-4 transition-all ${settings.useCLIAI ? 'opacity-40 grayscale pointer-events-none' : ''}`}>
                          <label className="text-xs font-bold uppercase tracking-widest text-ink/40 flex items-center gap-2">
                            <Globe className="w-4 h-4" />
                            Provider
                          </label>
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            {(['google', 'openai', 'anthropic', 'openrouter', 'alibaba'] as Provider[]).map((p) => (
                              <button
                                key={p}
                                onClick={() => {
                                  setSettings({
                                    ...settings,
                                    provider: p,
                                    model: getDefaultModel(p),
                                    availableModels: [],
                                  });
                                  setConnectionTestResult(null);
                                }}
                                className={`p-4 rounded-2xl border text-sm font-semibold transition-all flex flex-col items-center gap-2 ${settings.provider === p
                                  ? 'bg-ink text-white border-ink shadow-md'
                                  : 'bg-white text-ink border-line hover:border-ink/20 hover:bg-gray-50'
                                  }`}
                              >
                                {PROVIDER_CONFIGS[p].name}
                                <span className={`text-[9px] uppercase tracking-tighter opacity-60 ${settings.provider === p ? 'text-white/70' : ''}`}>
                                  {p === 'google' ? 'Native Tools' : 'Custom Endpoints'}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* API Key */}
                        <div className={`space-y-4 transition-all ${settings.useCLIAI ? 'opacity-40 grayscale pointer-events-none' : ''}`}>
                          <label className="text-xs font-bold uppercase tracking-widest text-ink/40 flex items-center gap-2">
                            <Key className="w-4 h-4" />
                            API Credentials
                          </label>
                          <div className="flex gap-3">
                            <div className="relative flex-1 group">
                              <Key className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 opacity-20 group-focus-within:opacity-100 transition-opacity" />
                              <input
                                type="password"
                                value={settings.apiKey || ''}
                                onChange={(e) => {
                                  setSettings({ ...settings, apiKey: e.target.value });
                                  setConnectionTestResult(null);
                                }}
                                placeholder={`Enter your ${providerConfig.name} API key...`}
                                className="w-full pl-12 pr-4 py-4 bg-gray-50 border border-line rounded-2xl focus:bg-white focus:ring-2 focus:ring-ink/10 outline-none text-sm font-medium transition-all"
                              />
                            </div>
                            <button
                              onClick={testConnection}
                              disabled={!settings.apiKey || isTestingConnection}
                              className="px-6 py-4 bg-ink text-white rounded-2xl hover:opacity-90 transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2 font-semibold shadow-sm"
                            >
                              {isTestingConnection ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : connectionTestResult?.success ? (
                                <CheckCircle2 className="w-4 h-4" />
                              ) : (
                                <RefreshCw className="w-4 h-4" />
                              )}
                              Test
                            </button>
                          </div>

                          {connectionTestResult && (
                            <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              className={`flex items-center gap-3 p-4 rounded-2xl text-sm ${connectionTestResult.success
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                : 'bg-red-50 text-red-700 border border-red-100'
                                }`}
                            >
                              {connectionTestResult.success ? (
                                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                              ) : (
                                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                              )}
                              <p className="font-medium">
                                {connectionTestResult.success
                                  ? 'Connected successfully! Models are ready to use.'
                                  : `Connection failed: ${connectionTestResult.error}`}
                              </p>
                            </motion.div>
                          )}
                        </div>

                        {/* Model Selection */}
                        <div className={`space-y-4 transition-all ${settings.useCLIAI ? 'opacity-40 grayscale pointer-events-none' : ''}`}>
                          <label className="text-xs font-bold uppercase tracking-widest text-ink/40 flex items-center gap-2">
                            <Zap className="w-4 h-4" />
                            Model Selection
                          </label>
                          <div className="space-y-3">
                            <div className="relative group">
                              <Zap className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 opacity-20 group-focus-within:opacity-100 transition-opacity" />
                              <input
                                type="text"
                                value={settings.model}
                                onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                                placeholder="Enter model name or select from dropdown"
                                className="w-full pl-12 pr-12 py-4 bg-gray-50 border border-line rounded-2xl focus:bg-white focus:ring-2 focus:ring-ink/10 outline-none text-sm font-medium transition-all"
                              />
                              {settings.availableModels.length > 0 && (
                                <button
                                  onClick={() => setShowModelDropdown(!showModelDropdown)}
                                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 hover:bg-black/5 rounded-lg transition-all"
                                >
                                  <svg
                                    className={`w-5 h-5 transition-transform duration-300 ${showModelDropdown ? 'rotate-180' : ''}`}
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                  </svg>
                                </button>
                              )}
                            </div>

                            {showModelDropdown && settings.availableModels.length > 0 && (
                              <motion.div
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="border border-line rounded-2xl overflow-hidden shadow-xl bg-white max-h-80 overflow-y-auto divide-y divide-line"
                              >
                                {settings.availableModels.map((model) => (
                                  <button
                                    key={model.id}
                                    onClick={() => {
                                      setSettings({ ...settings, model: model.id });
                                      setShowModelDropdown(false);
                                    }}
                                    className={`w-full text-left p-4 hover:bg-gray-50 transition-all flex items-center justify-between ${settings.model === model.id ? 'bg-gray-50' : ''
                                      }`}
                                  >
                                    <div className="flex-1 min-w-0 pr-4">
                                      <p className="text-sm font-semibold truncate text-ink">{model.name || model.id}</p>
                                      {model.description && (
                                        <p className="text-[10px] opacity-40 truncate font-medium">{model.description}</p>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {model.supportsVision && (
                                        <span className="text-[9px] px-2 py-0.5 bg-blue-50 text-blue-600 rounded-full font-bold border border-blue-100">VISION</span>
                                      )}
                                      {model.supportsTools && (
                                        <span className="text-[9px] px-2 py-0.5 bg-emerald-50 text-emerald-600 rounded-full font-bold border border-emerald-100">TOOLS</span>
                                      )}
                                    </div>
                                  </button>
                                ))}
                              </motion.div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {activeSettingsTab === 'channels' && (
                      <div className="max-w-4xl">
                        <div className="mb-8">
                          <h3 className="text-lg font-semibold mb-1">Channel Integrations</h3>
                          <p className="text-sm text-gray-500">Connect the AI to external platforms like Slack, Discord, and Email.</p>
                        </div>
                        <ChannelsSettings config={channelConfig} onChange={setChannelConfig} />
                      </div>
                    )}

                    {activeSettingsTab === 'cli' && (
                      <div className="max-w-3xl space-y-8">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-lg font-semibold mb-1">CLI AI Tools</h3>
                            <p className="text-sm text-gray-500">Manage local AI command-line tools for offline or custom reasoning.</p>
                          </div>
                          <button
                            onClick={() => setIsAddingCli(!isAddingCli)}
                            className="flex items-center gap-2 px-6 py-3 bg-ink text-white rounded-2xl text-sm font-bold hover:opacity-90 transition-all shadow-sm"
                          >
                            <Plus className="w-4 h-4" />
                            New CLI Tool
                          </button>
                        </div>

                        {isAddingCli && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="p-6 bg-gray-50 rounded-3xl border border-line space-y-4 shadow-inner"
                          >
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-ink/40 pl-1">Unique ID</label>
                                <input
                                  type="text"
                                  value={newCliConfig.id}
                                  onChange={(e) => setNewCliConfig({ ...newCliConfig, id: e.target.value })}
                                  placeholder="e.g., qwen"
                                  className="w-full px-4 py-3 bg-white border border-line rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-ink/10"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-ink/40 pl-1">Display Name</label>
                                <input
                                  type="text"
                                  value={newCliConfig.name}
                                  onChange={(e) => setNewCliConfig({ ...newCliConfig, name: e.target.value })}
                                  placeholder="e.g., Qwen CLI"
                                  className="w-full px-4 py-3 bg-white border border-line rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-ink/10"
                                />
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[10px] font-bold uppercase tracking-widest text-ink/40 pl-1">Start Command</label>
                              <input
                                type="text"
                                value={newCliConfig.command}
                                onChange={(e) => setNewCliConfig({ ...newCliConfig, command: e.target.value })}
                                placeholder="e.g., qwen --interactive"
                                className="w-full px-4 py-3 bg-white border border-line rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-ink/10"
                              />
                            </div>
                            <div className="flex gap-3 pt-2">
                              <button
                                onClick={handleAddCliConfig}
                                className="flex-1 py-3 bg-ink text-white rounded-xl text-sm font-bold hover:opacity-90 transition-opacity"
                              >
                                Save Configuration
                              </button>
                              <button
                                onClick={() => setIsAddingCli(false)}
                                className="flex-1 py-3 bg-white border border-line rounded-xl text-sm font-bold hover:bg-black/5 transition-all text-ink/60"
                              >
                                Cancel
                              </button>
                            </div>
                          </motion.div>
                        )}

                        <div className="grid grid-cols-1 gap-3">
                          {cliConfigs.length === 0 ? (
                            <div className="p-12 border-2 border-dashed border-line rounded-3xl text-center flex flex-col items-center justify-center bg-gray-50/50">
                              <Terminal className="w-12 h-12 opacity-10 mb-4" />
                              <p className="text-sm font-semibold opacity-60">No CLI tools configured</p>
                              <p className="text-xs opacity-40 mt-1 max-w-xs mx-auto">Add your local AI CLI tools to enable offline reasoning and custom model support.</p>
                            </div>
                          ) : (
                            cliConfigs.map((config) => (
                              <div
                                key={config.id}
                                className={`flex items-center gap-4 p-4 rounded-2xl border transition-all group ${config.isActive
                                  ? 'bg-ink border-ink text-white shadow-md'
                                  : 'bg-white border-line hover:border-ink/20'
                                  }`}
                              >
                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${config.isActive ? 'bg-white/10' : 'bg-gray-100'
                                  }`}>
                                  <Terminal className={`w-6 h-6 ${config.isActive ? 'text-white' : 'opacity-40'}`} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-bold truncate">{config.name}</p>
                                  <p className={`text-[10px] font-mono truncate ${config.isActive ? 'opacity-60' : 'opacity-40'}`}>
                                    {config.command}
                                  </p>
                                </div>

                                {config.isActive && (
                                  <div className="flex flex-col gap-2 mx-4 border-l border-white/20 pl-4">
                                    <label className="flex items-center gap-2 cursor-pointer group/toggle">
                                      <input
                                        type="checkbox"
                                        checked={config.enableTools !== false}
                                        onChange={() => {
                                          const next = cliConfigs.map(c => c.id === config.id ? { ...c, enableTools: !(c.enableTools !== false) } : c);
                                          setCliConfigs(next);
                                          storage.saveCLIConfig(next.find(c => c.id === config.id)!);
                                        }}
                                        className="sr-only"
                                      />
                                      <div className={`w-8 h-4 rounded-full transition-colors relative ${config.enableTools !== false ? 'bg-white' : 'bg-white/20'}`}>
                                        <div className={`absolute top-0.5 w-3 h-3 bg-ink rounded-full transition-all ${config.enableTools !== false ? 'left-4.5' : 'left-0.5'}`} />
                                      </div>
                                      <span className="text-[9px] font-bold uppercase tracking-wider text-white/70 group-hover/toggle:text-white transition-colors">Tools</span>
                                    </label>

                                    <label className="flex items-center gap-2 cursor-pointer group/toggle">
                                      <input
                                        type="checkbox"
                                        checked={config.enableSkills !== false}
                                        onChange={() => {
                                          const next = cliConfigs.map(c => c.id === config.id ? { ...c, enableSkills: !(c.enableSkills !== false) } : c);
                                          setCliConfigs(next);
                                          storage.saveCLIConfig(next.find(c => c.id === config.id)!);
                                        }}
                                        className="sr-only"
                                      />
                                      <div className={`w-8 h-4 rounded-full transition-colors relative ${config.enableSkills !== false ? 'bg-white' : 'bg-white/20'}`}>
                                        <div className={`absolute top-0.5 w-3 h-3 bg-ink rounded-full transition-all ${config.enableSkills !== false ? 'left-4.5' : 'left-0.5'}`} />
                                      </div>
                                      <span className="text-[9px] font-bold uppercase tracking-wider text-white/70 group-hover/toggle:text-white transition-colors">Skills</span>
                                    </label>
                                  </div>
                                )}

                                <div className="flex items-center gap-2">
                                  {testResult[config.id] && (
                                    <div className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold ${testResult[config.id].success ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                                      }`}>
                                      {testResult[config.id].success ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                                      {testResult[config.id].success ? 'Success' : 'Failed'}
                                    </div>
                                  )}
                                  <button
                                    onClick={() => handleTestCliConfig(config)}
                                    disabled={testingCliId === config.id}
                                    className={`px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all ${config.isActive
                                      ? 'bg-white/10 text-white hover:bg-white/20'
                                      : 'bg-black/5 text-ink/40 hover:bg-black/10 hover:text-ink'
                                      }`}
                                  >
                                    {testingCliId === config.id ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Test'}
                                  </button>
                                  <button
                                    onClick={() => handleToggleCliActive(config.id)}
                                    className={`px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all ${config.isActive
                                      ? 'bg-white text-ink shadow-sm'
                                      : 'bg-black/5 text-ink/40 hover:bg-black/10 hover:text-ink'
                                      }`}
                                  >
                                    {config.isActive ? 'Active' : 'Enable'}
                                  </button>
                                  {!config.isActive && (
                                    <button
                                      onClick={() => handleRemoveCliConfig(config.id)}
                                      className="p-3 hover:bg-red-500 hover:text-white rounded-xl transition-all text-red-500"
                                    >
                                      <Trash2 className="w-5 h-5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {activeSettingsTab === 'advanced' && (
                      <div className="max-w-3xl space-y-8">
                        <div>
                          <h3 className="text-lg font-semibold mb-1">Advanced Controls</h3>
                          <p className="text-sm text-gray-500">Fine-tune the agent's behavior and system capabilities.</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <button
                            onClick={() => setSettings({ ...settings, thinkingMode: !settings.thinkingMode })}
                            className={`p-6 rounded-3xl border-2 text-left transition-all ${settings.thinkingMode ? 'bg-emerald-50 border-emerald-500' : 'bg-white border-line hover:border-line group'
                              }`}
                          >
                            <div className="flex items-center justify-between mb-4">
                              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${settings.thinkingMode ? 'bg-emerald-500' : 'bg-gray-100'}`}>
                                <Cpu className={`w-6 h-6 ${settings.thinkingMode ? 'text-white' : 'opacity-40'}`} />
                              </div>
                              <div className={`w-10 h-5 rounded-full transition-colors relative ${settings.thinkingMode ? 'bg-emerald-500' : 'bg-black/10'}`}>
                                <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${settings.thinkingMode ? 'left-6' : 'left-1'}`} />
                              </div>
                            </div>
                            <p className="text-sm font-bold mb-1">Thinking Mode</p>
                            <p className="text-[10px] leading-relaxed opacity-60">Enables multi-step Chain-of-Thought reasoning. Highly recommended for complex coding tasks. Supports Google Gemini models.</p>
                          </button>

                          <button
                            onClick={() => setSettings({ ...settings, useSearch: !settings.useSearch })}
                            className={`p-6 rounded-3xl border-2 text-left transition-all ${settings.useSearch ? 'bg-blue-50 border-blue-500' : 'bg-white border-line hover:border-line'
                              }`}
                          >
                            <div className="flex items-center justify-between mb-4">
                              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${settings.useSearch ? 'bg-blue-500' : 'bg-gray-100'}`}>
                                <Globe className={`w-6 h-6 ${settings.useSearch ? 'text-white' : 'opacity-40'}`} />
                              </div>
                              <div className={`w-10 h-5 rounded-full transition-colors relative ${settings.useSearch ? 'bg-blue-500' : 'bg-black/10'}`}>
                                <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${settings.useSearch ? 'left-6' : 'left-1'}`} />
                              </div>
                            </div>
                            <p className="text-sm font-bold mb-1">Web Search</p>
                            <p className="text-[10px] leading-relaxed opacity-60">Allows the agent to search Google in real-time. Crucial for researching recent documentation, news, or trends.</p>
                          </button>
                        </div>

                        <div className="p-6 bg-amber-50 rounded-3xl border border-amber-100 space-y-2">
                          <p className="text-xs font-bold text-amber-800 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4" />
                            Data Privacy Notice
                          </p>
                          <p className="text-[10px] text-amber-700/80 leading-relaxed font-medium">
                            Omniclaw stores all API keys and configuration data locally in your browser's persistent storage.
                            Your credentials are only sent to the specific AI provider selected during chat sessions and are
                            never transmitted to Omniclaw servers. For maximum privacy, use the "CLI AI" mode with a local large language model.
                          </p>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Footer */}
            <div className="p-6 bg-gray-50 border-t border-line flex gap-4 sticky bottom-0 z-20">
              <button
                onClick={onClose}
                className="flex-1 py-4 rounded-2xl border border-line bg-white font-bold text-ink hover:bg-gray-50 transition-all text-sm shadow-sm"
              >
                Discard Changes
              </button>
              <button
                onClick={handleSave}
                className="flex-[2] py-4 rounded-2xl bg-ink text-white font-bold hover:opacity-90 transition-all flex items-center justify-center gap-3 text-sm shadow-xl"
              >
                <Save className="w-5 h-5" />
                Apply & Save Configuration
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function InfoIcon() {
  return (
    <svg className="w-4 h-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}
