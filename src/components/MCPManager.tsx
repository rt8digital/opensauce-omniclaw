import React, { useState, useEffect } from 'react';
import {
    Server,
    Plus,
    Trash2,
    RefreshCw,
    Power,
    Settings as SettingsIcon,
    Search,
    Cpu,
    Globe,
    Terminal,
    Database,
    Check,
    X,
    AlertCircle,
    Loader2,
    ChevronRight,
    ChevronDown
} from 'lucide-react';
import { MCPServerConfig } from '../types';
import { storage } from '../services/storage';
import { mcpClient } from '../services/mcp';

export default function MCPManager() {
    const [configs, setConfigs] = useState<MCPServerConfig[]>([]);
    const [serverStatus, setServerStatus] = useState<Record<string, any>>({});
    const [isAdding, setIsAdding] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [expandedServer, setExpandedServer] = useState<string | null>(null);

    const [newConfig, setNewConfig] = useState<Partial<MCPServerConfig>>({
        name: '',
        transport: 'stdio',
        command: '',
        args: [],
        url: '',
        autoConnect: true,
        isActive: true
    });

    const loadAll = () => {
        const saved = storage.getMCPConfigs();
        setConfigs(saved);
        setServerStatus(mcpClient.getStatus());
    };

    useEffect(() => {
        loadAll();
        const interval = setInterval(() => {
            setServerStatus(mcpClient.getStatus());
        }, 5000);
        return () => clearInterval(interval);
    }, []);

    const handleAdd = () => {
        if (!newConfig.name) return;
        const config: MCPServerConfig = {
            id: Date.now().toString(),
            name: newConfig.name,
            transport: newConfig.transport as 'stdio' | 'sse',
            command: newConfig.command,
            args: newConfig.args || [],
            url: newConfig.url,
            env: {},
            autoConnect: true,
            isActive: true
        };
        storage.saveMCPConfig(config);
        mcpClient.registerServer(config);
        setIsAdding(false);
        loadAll();
    };

    const handleDelete = (id: string, name: string) => {
        mcpClient.disconnect(name);
        storage.deleteMCPConfig(id);
        loadAll();
    };

    const handleToggle = async (config: MCPServerConfig) => {
        const status = serverStatus[config.name]?.status;
        if (status === 'connected') {
            await mcpClient.disconnect(config.name);
        } else {
            await mcpClient.connect(config.name);
        }
        setServerStatus(mcpClient.getStatus());
    };

    const syncAll = async () => {
        setIsSyncing(true);
        await mcpClient.connectAll();
        setIsSyncing(false);
        loadAll();
    };

    return (
        <div className="flex flex-col h-full bg-bg overflow-y-auto py-12 scroll-smooth">
            <div className="max-w-6xl mx-auto w-full px-6 md:px-12 space-y-12">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-ink text-white flex items-center justify-center shadow-lg">
                            <Cpu className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="text-3xl font-medium tracking-tight">Model Context Protocol</h1>
                            <p className="text-sm opacity-40 uppercase tracking-widest font-mono">Server Management & Tools</p>
                        </div>
                    </div>

                    <div className="flex gap-4">
                        <button
                            onClick={syncAll}
                            disabled={isSyncing}
                            className="px-6 py-2 border border-line rounded-xl hover:bg-white transition-all flex items-center gap-2 font-medium"
                        >
                            {isSyncing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                            Sync All
                        </button>
                        <button
                            onClick={() => setIsAdding(true)}
                            className="px-6 py-2 bg-ink text-white rounded-xl hover:opacity-90 shadow-lg flex items-center gap-2 font-medium transition-all"
                        >
                            <Plus className="w-4 h-4" />
                            Add Server
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-6">
                    {isAdding && (
                        <div className="bg-white border-2 border-dashed border-line rounded-3xl p-8 animate-in fade-in slide-in-from-top-4">
                            <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                                <Plus className="w-5 h-5" /> Add New MCP Server
                            </h3>

                            <div className="grid grid-cols-2 gap-8">
                                <div className="space-y-4">
                                    <div>
                                        <label className="mono-label !opacity-40 mb-2 block">Server Name</label>
                                        <input
                                            type="text"
                                            placeholder="e.g. filesystem-server"
                                            className="w-full px-4 py-3 bg-neutral-50 rounded-xl border border-line focus:ring-2 focus:ring-blue-500 transition-all"
                                            value={newConfig.name}
                                            onChange={e => setNewConfig({ ...newConfig, name: e.target.value })}
                                        />
                                    </div>

                                    <div>
                                        <label className="mono-label !opacity-40 mb-2 block">Transport Type</label>
                                        <div className="flex gap-2">
                                            {['stdio', 'sse'].map((t) => (
                                                <button
                                                    key={t}
                                                    onClick={() => setNewConfig({ ...newConfig, transport: t as any })}
                                                    className={`flex-1 py-2 rounded-xl border transition-all uppercase font-mono text-xs ${newConfig.transport === t
                                                        ? 'bg-ink text-white border-ink'
                                                        : 'bg-white border-line hover:bg-neutral-50'
                                                        }`}
                                                >
                                                    {t}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    {newConfig.transport === 'stdio' ? (
                                        <>
                                            <div>
                                                <label className="mono-label !opacity-40 mb-2 block">Command</label>
                                                <input
                                                    type="text"
                                                    placeholder="npx -y @modelcontextprotocol/server-everything"
                                                    className="w-full px-4 py-3 bg-neutral-50 rounded-xl border border-line focus:ring-2 focus:ring-blue-500 transition-all font-mono text-xs"
                                                    value={newConfig.command}
                                                    onChange={e => setNewConfig({ ...newConfig, command: e.target.value })}
                                                />
                                            </div>
                                            <div>
                                                <label className="mono-label !opacity-40 mb-2 block">Arguments (comma separated)</label>
                                                <input
                                                    type="text"
                                                    placeholder="--arg1, --arg2"
                                                    className="w-full px-4 py-3 bg-neutral-50 rounded-xl border border-line focus:ring-2 focus:ring-blue-500 transition-all font-mono text-xs"
                                                    onChange={e => setNewConfig({ ...newConfig, args: e.target.value.split(',').map(s => s.trim()) })}
                                                />
                                            </div>
                                        </>
                                    ) : (
                                        <div>
                                            <label className="mono-label !opacity-40 mb-2 block">SSE End-point URL</label>
                                            <input
                                                type="text"
                                                placeholder="http://localhost:3001/sse"
                                                className="w-full px-4 py-3 bg-neutral-50 rounded-xl border border-line focus:ring-2 focus:ring-blue-500 transition-all font-mono text-xs"
                                                value={newConfig.url}
                                                onChange={e => setNewConfig({ ...newConfig, url: e.target.value })}
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-end gap-4 mt-8 pt-6 border-t border-line">
                                <button onClick={() => setIsAdding(false)} className="px-6 py-2 hover:bg-neutral-50 rounded-xl transition-all">Cancel</button>
                                <button
                                    onClick={handleAdd}
                                    className="px-8 py-2 bg-ink text-white rounded-xl shadow-lg hover:opacity-90 transition-all font-medium"
                                >
                                    Configure Server
                                </button>
                            </div>
                        </div>
                    )}

                    {configs.length === 0 && !isAdding && (
                        <div className="h-64 flex flex-col items-center justify-center text-center opacity-40 border-2 border-dashed border-line rounded-3xl">
                            <Cpu className="w-12 h-12 mb-4" />
                            <p className="text-sm font-medium uppercase tracking-widest leading-relaxed"> No MCP servers configured.<br />Add a server to extend OmniClaw's capabilities. </p>
                        </div>
                    )}

                    {configs.map(config => {
                        const status = serverStatus[config.name] || { status: 'disconnected', tools: 0, resources: 0 };
                        const isExpanded = expandedServer === config.id;

                        return (
                            <div key={config.id} className="bg-white border border-line rounded-3xl overflow-hidden hover:shadow-xl transition-all">
                                <div className="p-6 flex items-center justify-between">
                                    <div className="flex items-center gap-6">
                                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${status.status === 'connected' ? 'bg-emerald-100 text-emerald-600' :
                                            status.status === 'error' ? 'bg-red-100 text-red-600' : 'bg-neutral-100 opacity-40'
                                            }`}>
                                            {config.transport === 'stdio' ? <Terminal className="w-5 h-5" /> : <Globe className="w-5 h-5" />}
                                        </div>

                                        <div>
                                            <div className="flex items-center gap-2 mb-1">
                                                <h3 className="text-xl font-bold">{config.name}</h3>
                                                <span className="text-[10px] font-mono uppercase tracking-widest bg-neutral-100 px-2 py-0.5 rounded border border-line opacity-60">
                                                    {config.transport}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-4">
                                                <div className="flex items-center gap-1.5">
                                                    <div className={`w-2 h-2 rounded-full ${status.status === 'connected' ? 'bg-emerald-500 animate-pulse' :
                                                        status.status === 'connecting' ? 'bg-amber-500 animate-pulse' :
                                                            status.status === 'error' ? 'bg-red-500' : 'bg-neutral-300'
                                                        }`} />
                                                    <span className="text-xs uppercase font-mono tracking-wider opacity-60">{status.status}</span>
                                                </div>
                                                <div className="h-3 w-[1px] bg-line" />
                                                <span className="text-xs font-mono opacity-40">{status.tools || 0} Tools</span>
                                                <div className="h-3 w-[1px] bg-line" />
                                                <span className="text-xs font-mono opacity-40">{status.resources || 0} Resources</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-3">
                                        <button
                                            onClick={() => setExpandedServer(isExpanded ? null : config.id)}
                                            className="p-3 hover:bg-neutral-50 rounded-xl transition-all"
                                        >
                                            {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                                        </button>
                                        <button
                                            onClick={() => handleToggle(config)}
                                            className={`p-3 rounded-xl transition-all ${status.status === 'connected' ? 'bg-red-50 text-red-500 hover:bg-red-100' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                                }`}
                                        >
                                            <Power className="w-5 h-5" />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(config.id, config.name)}
                                            className="p-3 hover:bg-red-50 hover:text-red-500 rounded-xl transition-all opacity-40 hover:opacity-100"
                                        >
                                            <Trash2 className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div className="px-6 pb-6 bg-neutral-50/50 border-t border-line animate-in slide-in-from-top-2">
                                        <div className="py-6 grid grid-cols-2 gap-8">
                                            <div>
                                                <label className="mono-label !opacity-40 mb-3 block">Server Configuration</label>
                                                <div className="bg-white p-4 rounded-xl border border-line space-y-2">
                                                    {config.transport === 'stdio' ? (
                                                        <>
                                                            <div><span className="text-[10px] font-bold opacity-30 uppercase block font-mono">Executable</span><code className="text-xs">{config.command}</code></div>
                                                            <div><span className="text-[10px] font-bold opacity-30 uppercase block font-mono">Arguments</span><code className="text-xs">{config.args?.join(' ') || 'none'}</code></div>
                                                        </>
                                                    ) : (
                                                        <div><span className="text-[10px] font-bold opacity-30 uppercase block font-mono">URL</span><code className="text-xs">{config.url}</code></div>
                                                    )}
                                                </div>
                                            </div>

                                            {status.error && (
                                                <div className="bg-red-50 border border-red-100 p-4 rounded-xl flex gap-3 text-red-700">
                                                    <AlertCircle className="w-5 h-5 shrink-0" />
                                                    <div>
                                                        <p className="text-xs font-bold uppercase mb-1">Connection Error</p>
                                                        <p className="text-xs opacity-80 font-mono leading-relaxed">{status.error}</p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {status.status === 'connected' && (
                                            <div className="space-y-4">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-[1px] flex-1 bg-line" />
                                                    <span className="mono-label">Exposed Tools & Assets</span>
                                                    <div className="h-[1px] flex-1 bg-line" />
                                                </div>
                                                <div className="grid grid-cols-3 gap-3">
                                                    {mcpClient.getAllTools().filter(t => t.serverName === config.name).map(tool => (
                                                        <div key={tool.name} className="bg-white p-4 rounded-xl border border-line hover:border-blue-500/30 transition-all group shadow-sm">
                                                            <div className="flex items-center gap-2 mb-2">
                                                                <SettingsIcon className="w-3 h-3 opacity-20 group-hover:text-blue-500 transition-all" />
                                                                <span className="text-xs font-bold truncate">{tool.name}</span>
                                                            </div>
                                                            <p className="text-[10px] opacity-60 line-clamp-2 leading-relaxed">{tool.description}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
