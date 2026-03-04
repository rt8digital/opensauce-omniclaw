import React, { useEffect, useRef, useState, useMemo } from 'react';

import {
    FileEdit,
    Save,
    Copy,
    Reply,
    X,
    Maximize2,
    Minimize2,
    ChevronLeft,
    ChevronRight,
    Download,
    Check,
    FileText,
    FileCode,
    Trash2,
    Share2,
    Search as SearchIcon,
    Folder
} from 'lucide-react';
import { createCanvasHost, CanvasHost } from '../services/canvas/host.ts';
import { A2UIMessage } from '../services/canvas/types.ts';
import { Message } from '../types.ts';
import UniversalCanvasViewer from './UniversalCanvasViewer.tsx';
import { MarkdownParser } from '../services/canvas/markdown-parser.ts';

interface CanvasContainerProps {
    sessionId: string;
    messages: Message[];
    isOpen: boolean;
    onClose: () => void;
    initialMessage?: A2UIMessage;
}

export default function CanvasContainer({ sessionId, messages, isOpen, onClose, initialMessage }: CanvasContainerProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isMaximized, setIsMaximized] = useState(false);
    const [copied, setCopied] = useState(false);
    const [saved, setSaved] = useState(false);
    const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');

    // Extract all file-like artifacts from messages
    const chatFiles = messages.reduce((acc: any[], msg) => {
        if (msg.role === 'assistant') {
            // Check for canvas data
            if (msg.type === 'canvas' && msg.canvasData) {
                acc.push({
                    id: msg.id,
                    name: msg.canvasData.title || `Document ${acc.length + 1}`,
                    type: 'universal',
                    content: msg.content || '',
                    timestamp: msg.timestamp
                });
            }
            // Check for code blocks - extract as separate files
            const codeBlockRegex = /```(\w+)?(?:\s+filename=(\S+))?\n([\s\S]*?)```/g;
            let match;
            let idx = 0;
            while ((match = codeBlockRegex.exec(msg.content)) !== null) {
                const lang = match[1] || 'txt';
                const filename = match[2];
                const code = match[3];
                acc.push({
                    id: `${msg.id}-code-${idx}`,
                    name: filename || `code-${idx + 1}.${lang}`,
                    type: 'code',
                    content: code,
                    language: lang,
                    timestamp: msg.timestamp
                });
                idx++;
            }
            // Also add the full message content as a document
            if (msg.content && msg.content.length > 100) {
                acc.push({
                    id: `${msg.id}-full`,
                    name: `Message ${acc.length + 1}`,
                    type: 'universal',
                    content: msg.content,
                    timestamp: msg.timestamp
                });
            }
        }
        return acc;
    }, []);

    // Get the currently selected file content
    const selectedFileContent = useMemo(() => {
        if (initialMessage?.payload?.document?.content) {
            // If initial message has content, use that
            const content = initialMessage.payload.document.content;
            if (typeof content === 'string') {
                return { type: 'universal', content, name: initialMessage.payload.document.title || 'Document' };
            }
            // Handle legacy object format
            if (content.type === 'code' && content.content) {
                return { type: 'code', content: content.content, language: 'text', name: content.title || 'Code' };
            }
        }
        if (selectedFileId) {
            const file = chatFiles.find(f => f.id === selectedFileId);
            if (file) return file;
        }
        return null;
    }, [initialMessage, selectedFileId, chatFiles]);

    const handleSelectFile = (file: any) => {
        setSelectedFileId(file.id);
    };

    const handleCopy = () => {
        if (selectedFileContent?.content) {
            navigator.clipboard.writeText(selectedFileContent.content);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    };

    const handleSave = () => {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    };

    const handleDownload = () => {
        if (selectedFileContent?.content) {
            const blob = new Blob([selectedFileContent.content], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${selectedFileContent.name || 'document'}.md`;
            a.click();
            URL.revokeObjectURL(url);
        }
    };

    if (!isOpen) return null;

    return (
        <div className={`fixed inset-y-4 right-4 z-50 flex flex-col transition-all duration-500 ease-in-out ${isMaximized ? 'left-4 w-auto' : 'w-[70%]'
            }`}>
            <div className="flex flex-col h-full bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                {/* Header toolbar */}
                <div className="flex items-center justify-between px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full bg-red-400" />
                        <div className="w-3 h-3 rounded-full bg-yellow-400" />
                        <div className="w-3 h-3 rounded-full bg-green-400" />
                        <span className="ml-2 text-sm font-medium text-neutral-500">OmniClaw Universal Canvas</span>
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            onClick={handleCopy}
                            className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400"
                            title="Copy to clipboard"
                            disabled={!selectedFileContent}
                        >
                            {copied ? <Check size={18} className="text-green-500" /> : <Copy size={18} />}
                        </button>
                        <button
                            onClick={handleSave}
                            className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400"
                            title="Save document"
                            disabled={!selectedFileContent}
                        >
                            {saved ? <Check size={18} className="text-green-500" /> : <Save size={18} />}
                        </button>
                        <button
                            onClick={handleDownload}
                            className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400"
                            title="Download as Markdown"
                            disabled={!selectedFileContent}
                        >
                            <Download size={18} />
                        </button>
                        <div className="w-px h-4 bg-neutral-300 dark:bg-neutral-700 mx-1" />
                        <button
                            onClick={() => setIsMaximized(!isMaximized)}
                            className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400"
                        >
                            {isMaximized ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                        </button>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-red-100 dark:hover:bg-red-900/30 hover:text-red-500 rounded-lg transition-colors text-neutral-600 dark:text-neutral-400"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Content Area */}
                <div className="flex-1 flex overflow-hidden bg-neutral-50/50 dark:bg-black/20">
                    {/* File List Sidebar */}
                    <div className="w-72 border-r border-neutral-200 dark:border-neutral-800 flex flex-col bg-white dark:bg-neutral-900/50">
                        <div className="p-4 border-b border-neutral-200 dark:border-neutral-800">
                            <div className="relative">
                                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 opacity-40" />
                                <input
                                    type="text"
                                    placeholder="Search files..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="w-full pl-9 pr-4 py-2 bg-neutral-100 dark:bg-neutral-800/50 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 transition-all border-none"
                                />
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-1">
                            {chatFiles
                                .filter(f => f.name.toLowerCase().includes(searchQuery.toLowerCase()))
                                .map(file => (
                                    <button
                                        key={file.id}
                                        onClick={() => handleSelectFile(file)}
                                        className={`w-full text-left p-3 rounded-xl transition-all flex items-center gap-3 group ${selectedFileId === file.id || (initialMessage && !selectedFileId && file.id === chatFiles[0]?.id)
                                            ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 border border-blue-100 dark:border-blue-900/30'
                                            : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/50'
                                            }`}
                                    >
                                        <div className={`p-2 rounded-lg ${selectedFileId === file.id ? 'bg-blue-100 dark:bg-blue-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                                            <FileText className="w-4 h-4" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs font-semibold truncate uppercase tracking-wider">{file.name}</p>
                                            <p className="text-[10px] opacity-40 uppercase font-mono mt-0.5">{file.type}</p>
                                        </div>
                                    </button>
                                ))}
                            {chatFiles.length === 0 && (
                                <div className="h-full flex flex-col items-center justify-center p-8 text-center opacity-40">
                                    <Folder className="w-8 h-8 mb-3" />
                                    <p className="text-xs font-medium uppercase tracking-widest">No files found in chat</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Universal Canvas Viewer */}
                    <div className="flex-1 overflow-hidden">
                        {selectedFileContent ? (
                            selectedFileContent.type === 'code' ? (
                                <UniversalCanvasViewer
                                    content={`\`\`\`${selectedFileContent.language}\n${selectedFileContent.content}\n\`\`\``}
                                    title={selectedFileContent.name}
                                    onDownload={handleDownload}
                                />
                            ) : (
                                <UniversalCanvasViewer
                                    content={selectedFileContent.content}
                                    title={selectedFileContent.name}
                                    onDownload={handleDownload}
                                />
                            )
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                                <div className="w-16 h-16 rounded-2xl bg-blue-100 dark:bg-blue-900/20 flex items-center justify-center">
                                    <FileText className="w-8 h-8 text-blue-600" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-medium">Select a file to view</h3>
                                    <p className="text-sm opacity-40 max-w-xs mx-auto">Click on a file from the sidebar to view it in the Universal Canvas. You can switch between Document, Spreadsheet, Code, and Slide views.</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer toolbar */}
                <div className="px-6 py-4 bg-white dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <span className="text-xs text-neutral-400">
                            Universal Canvas: View as Document 📄, Spreadsheet 📊, Code 💻, or Slides 🎬
                        </span>
                    </div>

                    <button
                        onClick={handleDownload}
                        disabled={!selectedFileContent}
                        className="flex items-center gap-2 px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl text-sm font-bold hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <Download size={16} />
                        <span>Export Markdown</span>
                    </button>
                </div>
            </div>
        </div>
    );
}


