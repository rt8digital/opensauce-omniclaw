import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Globe,
  Code,
  Terminal,
  Cpu,
  Layers,
  ChevronRight,
  Send,
  Loader2,
  Activity,
  History,
  Settings as SettingsIcon,
  User,
  Bot,
  Plus,
  Trash2,
  MessageSquare,
  Zap,
  HelpCircle,
  Info,
  Paperclip,
  Mic,
  MicOff,
  X,
  Brain,
  Folder,
  HardDrive,
  FileText,
  BarChart,
  Database,
  FileJson,
  Layout,
  Share,
  Square,
  BookOpen,
  FileCode,
  FileSpreadsheet,
  FileImage,
  File as FileIcon
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Message, AgentStep, ToolCall, Session, Settings, Attachment, CLIConfig } from '../types';
import { AgentService } from '../services/gemini';
import { storage } from '../services/storage';
import { LiveService } from '../services/live';
import { getOmniclawService, type ChannelMessage } from '../services/omniclaw';
import SettingsModal from './SettingsModal';
import ProfileModal from './ProfileModal';
import Playground from './Playground';
import FileSystemPermissions from './FileSystemPermissions';
import CanvasContainer from './CanvasContainer';
import MCPManager from './MCPManager';
import { A2UIMessage } from '../services/canvas/types';
import { ToolResult, TOOL_EXECUTORS } from '../services/tools';
import SmartOutput from './SmartOutput';
import SkillLibrary from './SkillLibrary';
import SkillPermissionDialog from './SkillPermissionDialog';
import { skillRegistry } from '../services/skills';
import type { SkillPermissionRequest } from '../services/skills/types';
import { generateQuickReplies, needsUserInput } from '../services/clarification-parser';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Quick Reply Buttons Component
 * Shows suggested replies when AI asks questions or provides next steps
 */
interface QuickReplyButtonsProps {
  content: string;
  onReply: (text: string) => void;
}

function QuickReplyButtons({ content, onReply }: QuickReplyButtonsProps) {
  const [replies, setReplies] = React.useState<string[]>([]);
  const [isAskingQuestions, setIsAskingQuestions] = React.useState(false);
  const [hasNextSteps, setHasNextSteps] = React.useState(false);

  React.useEffect(() => {
    // Parse the content for quick reply suggestions
    const quickReplies = generateQuickReplies(content);
    setReplies(quickReplies);
    setIsAskingQuestions(needsUserInput(content));
    setHasNextSteps(content.includes('🎯 Next Steps') || content.includes('Next Steps'));
  }, [content]);

  if (replies.length === 0) return null;

  return (
    <div className="mt-4 pt-4 border-t border-line/50">
      {isAskingQuestions && (
        <p className="text-[10px] font-medium uppercase tracking-wider text-amber-600 mb-2 flex items-center gap-1">
          <HelpCircle className="w-3 h-3" />
          AI needs clarification
        </p>
      )}
      {hasNextSteps && !isAskingQuestions && (
        <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-600 mb-2 flex items-center gap-1">
          <ChevronRight className="w-3 h-3" />
          Suggested next steps
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {replies.map((reply, idx) => (
          <button
            key={idx}
            onClick={() => onReply(reply)}
            className={cn(
              "px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all hover:scale-105",
              isAskingQuestions
                ? "bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
            )}
          >
            {reply}
          </button>
        ))}
        {isAskingQuestions && (
          <button
            onClick={() => onReply("I'll provide more details...")}
            className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-all hover:scale-105"
          >
            Provide more details...
          </button>
        )}
      </div>
    </div>
  );
}

const TOOL_DESCRIPTIONS = {
  googleSearch: "Real-time web search for current events and broad knowledge.",
  webBrowser: "Extracts content and data from specific URLs for deep analysis.",
  codeInterpreter: "Executes Python code in a secure sandbox for math and data tasks.",
  fileSystemAccess: "Access local files and directories (Electron only).",
  fileOperation: "Read, write, list, or delete files.",
  documentParse: "Extracts text, tables, and metadata from PDF, DOCX, XLSX, and CSV files.",
  deepResearch: "Multi-step iterative research with source synthesis and full citations.",
  dataAnalysis: "Statistical analysis, filtering, and visualization of tabular data.",
  memory: "Long-term knowledge base that learns about you and your preferences.",
  mcpStatus: "Bridge to external tools and services via Model Context Protocol.",
  aiBrowser: "Native browser for web automation and data extraction.",
  computerUse: "Direct control over mouse, keyboard, and screen.",
  shellExec: "Execute shell commands on the system.",
  processManager: "Manage background and long-running processes.",
  fileEdit: "Surgical search-and-replace edits to local files.",
  scheduler: "Cron-like task scheduling for automation."
};

const TOOL_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  googleSearch: Search,
  webBrowser: Globe,
  codeInterpreter: Code,
  fileSystemAccess: HardDrive,
  fileOperation: Folder,
  documentParse: FileText,
  deepResearch: Search,
  dataAnalysis: BarChart,
  memory: Brain,
  mcpStatus: Cpu,
  aiBrowser: Globe,
  computerUse: Activity,
  shellExec: Terminal,
  processManager: Layers,
  fileEdit: FileText,
  scheduler: Zap,
};

// File type detection and categorization utilities
const FILE_CATEGORIES = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'],
  spreadsheet: ['xlsx', 'xls', 'csv', 'tsv', 'ods'],
  pdf: ['pdf'],
  document: ['docx', 'doc', 'txt', 'rtf', 'md', 'html', 'htm', 'xml', 'json', 'yaml', 'yml'],
  code: ['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'cc', 'h', 'hpp', 'cs', 'go', 'rs', 'php', 'rb', 'sql', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'swift', 'kt', 'scala', 'r', 'm', 'mm', 'pl', 'pm', 'lua', 'vim', 'dockerfile', 'makefile', 'gradle', 'properties', 'conf', 'cfg', 'ini', 'env', 'gitignore', 'gitattributes', 'lock', 'sum', 'mod']
};

const CODE_EXTENSIONS = new Set([
  'js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'cc', 'h', 'hpp', 'cs', 'go', 'rs', 'php', 'rb', 'sql', 'sh', 'bash', 'zsh', 'ps1', 'bat', 'cmd', 'swift', 'kt', 'kts', 'scala', 'sc', 'r', 'm', 'mm', 'pl', 'pm', 'lua', 'vim', 'dockerfile', 'makefile', 'gradle', 'properties', 'conf', 'cfg', 'ini', 'env', 'gitignore', 'gitattributes', 'lock', 'sum', 'mod', 'vue', 'svelte', 'astro'
]);

const MIME_TYPE_MAP: Record<string, string> = {
  'js': 'text/javascript',
  'ts': 'text/typescript',
  'jsx': 'text/jsx',
  'tsx': 'text/tsx',
  'py': 'text/x-python',
  'java': 'text/x-java',
  'c': 'text/x-c',
  'cpp': 'text/x-c++',
  'h': 'text/x-c',
  'hpp': 'text/x-c++',
  'cs': 'text/x-csharp',
  'go': 'text/x-go',
  'rs': 'text/x-rust',
  'php': 'text/x-php',
  'rb': 'text/x-ruby',
  'swift': 'text/x-swift',
  'kt': 'text/x-kotlin',
  'scala': 'text/x-scala',
  'r': 'text/x-r',
  'pl': 'text/x-perl',
  'lua': 'text/x-lua',
  'sql': 'text/x-sql',
  'sh': 'text/x-shellscript',
  'bash': 'text/x-shellscript',
  'zsh': 'text/x-shellscript',
  'ps1': 'text/x-powershell',
  'bat': 'text/x-batch',
  'cmd': 'text/x-batch',
  'html': 'text/html',
  'htm': 'text/html',
  'css': 'text/css',
  'scss': 'text/x-scss',
  'sass': 'text/x-sass',
  'less': 'text/x-less',
  'json': 'application/json',
  'xml': 'application/xml',
  'yaml': 'text/yaml',
  'yml': 'text/yaml',
  'toml': 'text/toml',
  'md': 'text/markdown',
  'txt': 'text/plain',
  'csv': 'text/csv',
  'tsv': 'text/tab-separated-values',
  'pdf': 'application/pdf',
  'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'doc': 'application/msword',
  'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'xls': 'application/vnd.ms-excel',
  'rtf': 'application/rtf',
  'vue': 'text/x-vue',
  'svelte': 'text/x-svelte',
  'astro': 'text/x-astro'
};

function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() || '';
}

function detectFileType(file: File): { type: import('../types').AttachmentType; extension: string; mimeType: string } {
  const extension = getFileExtension(file.name);
  const mimeType = file.type || MIME_TYPE_MAP[extension] || 'application/octet-stream';

  if (FILE_CATEGORIES.image.includes(extension)) {
    return { type: 'image', extension, mimeType };
  }
  if (FILE_CATEGORIES.spreadsheet.includes(extension)) {
    return { type: 'spreadsheet', extension, mimeType };
  }
  if (FILE_CATEGORIES.pdf.includes(extension)) {
    return { type: 'pdf', extension, mimeType };
  }
  if (CODE_EXTENSIONS.has(extension) || FILE_CATEGORIES.code.includes(extension)) {
    return { type: 'code', extension, mimeType };
  }
  if (FILE_CATEGORIES.document.includes(extension)) {
    return { type: 'document', extension, mimeType };
  }

  // Default to document for text-like files, code for others
  if (mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'application/xml') {
    return { type: 'document', extension, mimeType };
  }

  return { type: 'document', extension, mimeType };
}

function getAttachmentIcon(type: import('../types').AttachmentType): React.ComponentType<{ className?: string }> {
  switch (type) {
    case 'image': return FileImage;
    case 'code': return FileCode;
    case 'spreadsheet': return FileSpreadsheet;
    case 'pdf': return FileText;
    case 'document': return FileText;
    default: return FileIcon;
  }
}

export default function AgentUI() {
  const [view, setView] = useState<'chat' | 'playground' | 'mcp' | 'skills'>('chat');
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(storage.getSettings());
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isFsPermissionsOpen, setIsFsPermissionsOpen] = useState(false);
  const [isCanvasOpen, setIsCanvasOpen] = useState(false);
  const [channelStatus, setChannelStatus] = useState<Record<string, boolean>>({});
  const [canvasMessage, setCanvasMessage] = useState<A2UIMessage | null>(null);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentSteps, setCurrentSteps] = useState<AgentStep[]>([]);
  const [showToolHelp, setShowToolHelp] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isVoiceMode, setIsVoiceMode] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [isElectron, setIsElectron] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const agentService = useRef<AgentService | null>(null);
  const liveService = useRef<LiveService | null>(null);
  const [liveTerminalOutput, setLiveTerminalOutput] = useState<string>('');
  const [isLiveTerminalOpen, setIsLiveTerminalOpen] = useState(false);
  const [permissionRequests, setPermissionRequests] = useState<SkillPermissionRequest[]>([]);

  // Listen for skill permission requests
  useEffect(() => {
    const unsubscribe = skillRegistry.onEvent((event) => {
      if (event.type === 'tool:permission_request' && event.permissionRequest) {
        setPermissionRequests((prev) => [...prev, event.permissionRequest!]);
      }
    });

    return () => unsubscribe();
  }, []);

  const handlePermissionResponse = (index: number, approved: boolean) => {
    const request = permissionRequests[index];
    if (request) {
      request.resolve(approved);
      setPermissionRequests((prev) => prev.filter((_, i) => i !== index));
    }
  };

  // Initialize sessions and settings
  useEffect(() => {
    const loadedSessions = storage.getSessions();
    setSessions(loadedSessions);
    if (loadedSessions.length > 0) {
      setActiveSessionId(loadedSessions[0].id);
    } else {
      createNewSession();
    }

    agentService.current = new AgentService(settings);

    // Check if running in Electron
    setIsElectron(typeof window !== 'undefined' && (window as any).electronAPI);

    // Live terminal listener
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const removeListener = (window as any).electronAPI.onCliOutput((data: any) => {
        setLiveTerminalOutput(prev => (prev + data.output).slice(-5000));
      });
      return () => removeListener();
    }

    // Initialize Omniclaw services (Gateway, Channels, Skills)
    const channelConfig = storage.getChannelConfig();
    const omniclaw = getOmniclawService({
      autoConnect: true,
      channels: channelConfig
    });

    // Poll channel status
    const statusInterval = setInterval(() => {
      setChannelStatus(omniclaw.getStatus().channels);
    }, 5000);

    return () => clearInterval(statusInterval);
  }, []);

  // Update agent service when settings change
  useEffect(() => {
    agentService.current = new AgentService(settings);
  }, [settings]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeSessionId, sessions, currentSteps]);

  // Refs to access latest values inside the message handler without causing re-subscriptions
  const sessionsRef = useRef<Session[]>([]);
  const settingsRef = useRef<Settings>(settings);
  const agentServiceRef = useRef<AgentService | null>(null);

  // Keep refs updated
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    agentServiceRef.current = agentService.current;
  }, []); // Agent service ref is set once on mount

  // Subscribe to WhatsApp/channel messages - ONCE on mount
  useEffect(() => {
    const omniclaw = getOmniclawService();
    console.log('[AgentUI] Subscribing to Omniclaw channel messages...');

    const unsubscribe = omniclaw.onChannelMessage(async (channelMsg: ChannelMessage) => {
      console.log('[AgentUI] Received channel message:', channelMsg);

      // Use refs to access latest values without causing re-subscriptions
      const currentSessions = sessionsRef.current;
      const currentSettings = settingsRef.current;
      const currentAgentService = agentServiceRef.current;

      // Handle remote commands
      const content = channelMsg.content.trim();
      const senderNumber = channelMsg.peerId.split('@')[0];

      // Command: #new - Create new objective/session
      if (content.toLowerCase() === '#new') {
        const newSession: Session = {
          id: Date.now().toString(),
          title: `WhatsApp: ${senderNumber}`,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setSessions(prev => [newSession, ...prev]);
        setActiveSessionId(newSession.id);
        storage.saveSession(newSession);

        // Send confirmation back to WhatsApp
        await omniclaw.sendChannelMessage(
          channelMsg.channel,
          channelMsg.peerId,
          '✅ New objective created! AI context has been cleared. How can I help you?'
        );
        return;
      }

      // Create a session title from sender info
      const sessionTitle = `WhatsApp: ${senderNumber}`;

      // Find existing session for this sender or create new one
      let session = currentSessions.find(s =>
        s.title.includes(senderNumber) ||
        s.messages.some(m => m.metadata?.peerId === channelMsg.peerId)
      );

      if (!session) {
        // Create new session for this WhatsApp contact
        session = {
          id: Date.now().toString(),
          title: sessionTitle,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setSessions(prev => [session!, ...prev]);
      }

      // Process attachment if present (from WhatsApp media)
      let attachments: Attachment[] | undefined = undefined;
      if (channelMsg.attachment) {
        try {
          // Read the file and convert to base64 for the AI to analyze
          const isImage = channelMsg.attachment.mimetype?.startsWith('image/');
          let fileData;
          
          if (isImage) {
            // For images, read as binary/base64
            fileData = await window.electronAPI?.fsReadFileBinary(channelMsg.attachment.filePath);
          } else {
            // For documents, read as text
            fileData = await window.electronAPI?.fsReadFile(channelMsg.attachment.filePath);
          }
          
          if (fileData?.success) {
            const attachment: Attachment = {
              type: isImage ? 'image' : 'document',
              mimeType: channelMsg.attachment.mimetype || 'application/octet-stream',
              name: channelMsg.attachment.filename || 'attachment',
              data: isImage ? `data:${channelMsg.attachment.mimetype};base64,${fileData.buffer}` : fileData.content, // Base64 data URL or text content
              size: fileData.size || 0,
              extension: channelMsg.attachment.filename?.split('.').pop() || '',
            };
            attachments = [attachment];
            
            console.log('[AgentUI] Attachment loaded:', attachment.name, attachment.type);
            
            // Store the attachment in persistent storage
            try {
              const stored = await window.electronAPI?.attachmentStore.store(attachment, undefined);
              if (stored?.success) {
                console.log('[AgentUI] Attachment stored:', stored.attachment.id);
              }
            } catch (error) {
              console.error('[AgentUI] Failed to store attachment:', error);
            }
          }
        } catch (error) {
          console.error('[AgentUI] Failed to load attachment:', error);
        }
      }

      // Add user message with loading state
      const userMessage: Message = {
        id: Date.now().toString(),
        role: 'user',
        content: channelMsg.content + (attachments ? `\n\n[Attachment: ${channelMsg.attachment?.filename || 'file'}]` : ''),
        timestamp: channelMsg.timestamp,
        attachments,
        metadata: {
          channel: channelMsg.channel,
          peerId: channelMsg.peerId,
          channelId: channelMsg.channelId,
        },
        isLoading: true, // Mark as loading while AI processes
      };

      const updatedMessages = [...session.messages, userMessage];
      const updatedSession = { ...session, messages: updatedMessages, updatedAt: Date.now() };

      setSessions(prev => prev.map(s => s.id === session!.id ? updatedSession : s));
      setActiveSessionId(session.id);
      storage.saveSession(updatedSession);

      // Process with AI
      if (currentAgentService) {
        try {
          const finalResponse = await currentAgentService.runAgent(
            channelMsg.content,
            updatedMessages,
            (step) => {
              // Update steps for loading indication
              setCurrentSteps(prev => {
                const existingIndex = prev.findIndex(s => s.id === step.id);
                if (existingIndex !== -1) {
                  const updated = [...prev];
                  updated[existingIndex] = { ...updated[existingIndex], ...step };
                  return updated;
                }
                return [...prev, step];
              });
            },
            undefined,
            session.id
          );

          // Add AI response
          const assistantMessage: Message = {
            id: (Date.now() + 1).toString(),
            role: 'assistant',
            content: finalResponse,
            timestamp: Date.now(),
            metadata: {
              channel: channelMsg.channel,
              peerId: channelMsg.peerId,
            },
          };

          const finalMessages = [...updatedMessages, assistantMessage];
          const finalSession = { ...session, messages: finalMessages, updatedAt: Date.now() };

          setSessions(prev => prev.map(s => s.id === session!.id ? finalSession : s));
          storage.saveSession(finalSession);

          // Check if response contains file references to attach
          const fileMatches: string[] = [];
          const filePathRegex = /(?:created|saved|generated|wrote).*?(?:file|document|report|image|pdf|csv|excel|word).*?[`'"](.*?)[`'"]|(?:C:|D:|E:|F:|G:|H:|I:|J:|K:|L:|M:|N:|O:|P:|Q:|R:|S:|T:|U:|V:|W:|X:|Y:|Z:):\\[^\s<>|]+/gi;
          let match;
          while ((match = filePathRegex.exec(finalResponse)) !== null) {
            const path = match[1] || match[0];
            if (path && (path.includes('Desktop') || path.includes('Omniclaw') || path.includes('Documents'))) {
              fileMatches.push(path);
            }
          }

          // Also check if AI generated any images that should be sent
          let imageAttachment = undefined;
          if (assistantMessage.attachments && assistantMessage.attachments.length > 0) {
            // Store any inline images and send them
            for (const att of assistantMessage.attachments) {
              if (att.type === 'image' && att.data) {
                try {
                  const stored = await window.electronAPI?.attachmentStore.store(att, assistantMessage.id);
                  if (stored?.success) {
                    imageAttachment = {
                      filePath: stored.attachment.storedPath,
                      caption: 'Generated image',
                      mimetype: att.mimeType,
                    };
                  }
                } catch (error) {
                  console.error('[AgentUI] Failed to store image attachment:', error);
                }
              }
            }
          }

          // Send response back to WhatsApp (with or without attachments)
          const attachmentToSend = imageAttachment || (fileMatches.length > 0 ? {
            filePath: fileMatches[0],
            caption: 'File from your OmniClaw AI'
          } : undefined);
          
          await omniclaw.sendChannelMessage(channelMsg.channel, channelMsg.peerId, finalResponse, attachmentToSend);

        } catch (error: any) {
          console.error('[AgentUI] Error processing WhatsApp message:', error);

          const errorMessage: Message = {
            id: (Date.now() + 1).toString(),
            role: 'assistant',
            content: `Error: ${error.message}`,
            timestamp: Date.now(),
            metadata: {
              channel: channelMsg.channel,
              peerId: channelMsg.peerId,
            },
          };

          const finalMessages = [...updatedMessages, errorMessage];
          const finalSession = { ...session, messages: finalMessages, updatedAt: Date.now() };

          setSessions(prev => prev.map(s => s.id === session!.id ? finalSession : s));
          storage.saveSession(finalSession);

          // Send error response back to WhatsApp
          await omniclaw.sendChannelMessage(channelMsg.channel, channelMsg.peerId, `Sorry, I encountered an error: ${error.message}`);
        } finally {
          // Remove loading state from user message
          setSessions(prev => prev.map(s => {
            if (s.id === session!.id) {
              return {
                ...s,
                messages: s.messages.map(m =>
                  m.id === userMessage.id ? { ...m, isLoading: false } : m
                ),
              };
            }
            return s;
          }));
        }
      }
    });

    return unsubscribe;
  }, []); // Empty dependency array - subscribe only once on mount

  const activeSession = sessions.find(s => s.id === activeSessionId);
  const messages = activeSession?.messages || [];

  const [cliConfigs, setCliConfigs] = useState<CLIConfig[]>(storage.getCLIConfigs());

  // Helper properties for UI
  const isCLIActive = settings.provider === 'cli';
  const activeCLIName = isCLIActive ? cliConfigs.find(c => c.id === settings.cliToolId)?.name || 'Local Tool' : null;


  const createNewSession = () => {
    const newSession: Session = {
      id: Date.now().toString(),
      title: 'New Objective',
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    storage.saveSession(newSession);
  };

  const deleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    storage.deleteSession(id);
    const updated = sessions.filter(s => s.id !== id);
    setSessions(updated);
    if (activeSessionId === id) {
      setActiveSessionId(updated.length > 0 ? updated[0].id : null);
    }
  };

  const handleExportJson = () => {
    if (!activeSession) return;
    const blob = new Blob([JSON.stringify(activeSession, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `omniclaw-session-${activeSession.id}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const updateSessionMessages = (newMessages: Message[]) => {
    if (!activeSessionId) return;

    const updatedSessions = sessions.map(s => {
      if (s.id === activeSessionId) {
        const title = newMessages.find(m => m.role === 'user')?.content.slice(0, 30) + '...' || s.title;
        const updated = { ...s, messages: newMessages, title, updatedAt: Date.now() };
        storage.saveSession(updated);
        return updated;
      }
      return s;
    });
    setSessions(updatedSessions);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      const fileInfo = detectFileType(file);

      try {
        let data: string;

        if (fileInfo.type === 'image') {
          // For images, read as base64 data URL
          data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => resolve(event.target?.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        } else {
          // For text-based files, read as text
          data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => resolve(event.target?.result as string);
            reader.onerror = reject;
            reader.readAsText(file);
          });
        }

        setAttachments(prev => [...prev, {
          type: fileInfo.type,
          mimeType: fileInfo.mimeType,
          name: file.name,
          data: data,
          size: file.size,
          extension: fileInfo.extension
        }]);
      } catch (error) {
        console.error(`Failed to read file ${file.name}:`, error);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const toggleVoiceMode = async () => {
    if (isVoiceMode) {
      liveService.current?.disconnect();
      setIsVoiceMode(false);
    } else {
      const apiKey = settings.apiKey || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        alert("API Key required for voice mode.");
        return;
      }
      liveService.current = new LiveService(apiKey);
      await liveService.current.connect({
        onMessage: (text) => setVoiceTranscript(prev => prev + ' ' + text),
        onAudio: (data) => {
          // Play audio logic would go here
          console.log("Received audio chunk");
        },
        onInterrupted: () => console.log("Voice interrupted"),
        onError: (err) => {
          console.error("Voice error:", err);
          setIsVoiceMode(false);
        }
      });
      setIsVoiceMode(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentService.current || !activeSessionId) return;

    if (isProcessing) {
      agentService.current.stop();
      return;
    }

    if (!input.trim()) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
      timestamp: Date.now(),
    };

    const newMessages = [...messages, userMessage];
    updateSessionMessages(newMessages);
    setInput('');
    setAttachments([]);
    setIsProcessing(true);
    setCurrentSteps([]);

    // Create assistant message placeholder for real-time streaming
    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: Message = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      isLoading: true,
      steps: [],
      timestamp: Date.now(),
    };

    try {
      const finalResponse = await agentService.current.runAgent(
        input,
        newMessages,
        (step) => {
          // Update current processing steps (real-time display)
          setCurrentSteps(prev => {
            const existingIndex = prev.findIndex(s => s.id === step.id);
            if (existingIndex !== -1) {
              const updated = [...prev];
              updated[existingIndex] = { ...updated[existingIndex], ...step };
              return updated;
            }
            return [...prev, step];
          });

          // Update assistant message with streaming content from steps
          // Extract content from the first step's thought
          if (step.thought && !step.toolCalls?.length) {
            const updatedAssistantMessage: Message = {
              ...assistantMessage,
              content: step.thought,
              steps: [...currentSteps, step],
            };
            // Update messages array with streaming content
            const updatedMessages = [
              ...newMessages,
              updatedAssistantMessage
            ];
            updateSessionMessages(updatedMessages);
          }
        },
        userMessage.attachments,
        activeSessionId
      );

      // Final update with complete response
      const completedAssistantMessage: Message = {
        ...assistantMessage,
        content: finalResponse,
        isLoading: false,
        steps: [...currentSteps],
        timestamp: Date.now(),
      };

      updateSessionMessages([...newMessages, completedAssistantMessage]);
    } catch (error: any) {
      console.error("Agent error:", error);
      const errorMessage: Message = {
        ...assistantMessage,
        content: `Error: ${error.message}. Please check your API settings.`,
        isLoading: false,
        timestamp: Date.now(),
      };
      updateSessionMessages([...newMessages, errorMessage]);
    } finally {
      setIsProcessing(false);
      setCurrentSteps([]);
    }
  };

  const handleRunCode = async (code: string, language: string) => {
    try {
      if (language === 'bash' || language === 'sh' || language === 'shell') {
        const result = await TOOL_EXECUTORS.shellExec({ action: 'exec', command: code });
        setLiveTerminalOutput(prev => (prev + `\n> Running: ${code}\n${result.result?.output || result.error || ''}\n`).slice(-5000));
        setIsLiveTerminalOpen(true);
      } else {
        const result = await TOOL_EXECUTORS.codeInterpreter({ code, language });
        alert(`Result (${language}):\n${result.result?.output || result.error || 'No output'}`);
      }
    } catch (err: any) {
      alert(`Execution failed: ${err.message}`);
    }
  };

  const handleViewInCanvas = (content: any, type: string) => {
    // Pass the raw content to the Universal Canvas
    // The UniversalCanvasViewer will parse and render it appropriately
    const rawContent = typeof content === 'string'
      ? content
      : content.content || JSON.stringify(content, null, 2);

    setCanvasMessage({
      type: 'canvas',
      timestamp: Date.now(),
      payload: {
        document: {
          id: Date.now().toString(),
          content: rawContent,
          title: content.title || 'Untitled Document'
        }
      }
    } as A2UIMessage);
    setIsCanvasOpen(true);
  };

  return (
    <div className="flex h-screen w-full bg-bg overflow-hidden data-grid">
      {/* Sidebar */}
      <aside className="w-72 border-r border-line flex flex-col glass-panel z-20">
        <div className="p-6 border-b border-line">
          <div className="flex items-center gap-2 mb-1">
            <Cpu className="w-5 h-5" />
            <h1 className="font-medium tracking-tight text-lg">Opensauce: Omniclaw</h1>
          </div>
          <p className="mono-label">Autonomous Intelligence</p>
        </div>

        <div className="p-4">
          <button
            onClick={createNewSession}
            className="w-full flex items-center justify-center gap-2 p-3 bg-ink text-white rounded-xl hover:opacity-90 transition-all shadow-sm font-medium text-sm"
          >
            <Plus className="w-4 h-4" />
            New Objective
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <div className="space-y-2">
            <div className="mono-label px-2 flex items-center justify-between">
              <span>Navigation</span>
            </div>
            <button
              onClick={() => setView('chat')}
              className={cn(
                "w-full flex items-center gap-3 p-3 rounded-xl transition-all text-sm font-medium",
                view === 'chat' ? "bg-white shadow-sm border border-line" : "hover:bg-black/5 opacity-60"
              )}
            >
              <MessageSquare className="w-4 h-4" />
              Agent Chat
            </button>
            <button
              onClick={() => setView('playground')}
              className={cn(
                "w-full flex items-center gap-3 p-3 rounded-xl transition-all text-sm font-medium",
                view === 'playground' ? "bg-white shadow-sm border border-line" : "hover:bg-black/5 opacity-60"
              )}
            >
              <Zap className="w-4 h-4" />
              Playground
            </button>
            <button
              onClick={() => setView('mcp')}
              className={cn(
                "w-full flex items-center gap-3 p-3 rounded-xl transition-all text-sm font-medium",
                view === 'mcp' ? "bg-white shadow-sm border border-line" : "hover:bg-black/5 opacity-60"
              )}
            >
              <Cpu className="w-4 h-4" />
              MCP Integrations
            </button>
            <button
              onClick={() => setView('skills')}
              className={cn(
                "w-full flex items-center gap-3 p-3 rounded-xl transition-all text-sm font-medium",
                view === 'skills' ? "bg-white shadow-sm border border-line" : "hover:bg-black/5 opacity-60"
              )}
            >
              <BookOpen className="w-4 h-4" />
              Skill Library
            </button>
          </div>

          <div className="space-y-2">
            <div className="mono-label px-2">History</div>
            <div className="space-y-1">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setActiveSessionId(s.id);
                    setView('chat');
                  }}
                  className={cn(
                    "w-full text-left p-3 rounded-xl transition-all text-sm group flex items-center justify-between",
                    activeSessionId === s.id && view === 'chat' ? "bg-white shadow-sm border border-line" : "hover:bg-black/5 opacity-60 hover:opacity-100"
                  )}
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {/* Show WhatsApp icon for WhatsApp sessions */}
                    {s.title.startsWith('WhatsApp:') && (
                      <span className="text-emerald-500 shrink-0">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                        </svg>
                      </span>
                    )}
                    <span className="truncate">{s.title}</span>
                  </div>
                  <Trash2
                    onClick={(e) => deleteSession(s.id, e)}
                    className="w-3.5 h-3.5 opacity-0 group-hover:opacity-40 hover:!opacity-100 hover:text-red-500 transition-all ml-2 shrink-0"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-line space-y-4">
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-black/5 transition-all text-sm font-medium opacity-60 hover:opacity-100"
          >
            <SettingsIcon className="w-4 h-4" />
            System Settings
          </button>
          {isElectron && (
            <button
              onClick={() => setIsFsPermissionsOpen(true)}
              className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-black/5 transition-all text-sm font-medium opacity-60 hover:opacity-100"
            >
              <Folder className="w-4 h-4" />
              File System Access
            </button>
          )}
          <button
            onClick={() => setIsProfileOpen(true)}
            className="w-full flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-black/5 transition-all text-left"
          >
            <div className="relative">
              {/* Glowing pulse ring when processing */}
              {isProcessing && (
                <>
                  <div className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-20" />
                  <div className="absolute -inset-1 rounded-full bg-emerald-500/30 animate-pulse" />
                  <div className="absolute -inset-2 rounded-full bg-emerald-500/10 animate-pulse delay-75" />
                </>
              )}
              <div className={cn(
                "relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center transition-all",
                isProcessing
                  ? "bg-ink text-white ring-2 ring-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.5)]"
                  : "bg-ink/10"
              )}>
                <User className="w-4 h-4" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate">{settings.operatorProfile?.name || 'Operator'}</p>
              <p className="mono-label truncate">
                {isProcessing
                  ? "Processing..."
                  : `Online • ${isCLIActive ? `CLI: ${activeCLIName}` : settings.provider}`}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative min-w-0">
        {/* Header */}
        <header className="h-16 border-b border-line bg-white/20 backdrop-blur-sm z-10 flex-shrink-0">
          <div className="max-w-6xl mx-auto w-full h-full flex items-center justify-between px-6 md:px-12 gap-4">
            <div className="flex items-center gap-2 md:gap-4 shrink-0 overflow-hidden">
              <div className="h-4 w-[1px] bg-line shrink-0" />
              <div className="flex items-center gap-2 min-w-0">
                {isCLIActive ? (
                  <>
                    <Terminal className="w-4 h-4 opacity-60 shrink-0" />
                    <span className="text-xs font-mono uppercase tracking-widest opacity-60 truncate">
                      {activeCLIName}
                    </span>
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4 opacity-60 shrink-0" />
                    <span className="text-xs font-mono uppercase tracking-widest opacity-60 truncate">
                      {settings.provider} / {settings.model}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 md:gap-4 overflow-x-auto no-scrollbar py-2">
              {/* Channel Status */}
              <div
                className="flex items-center gap-1.5 px-3 py-1.5 bg-black/5 rounded-xl shrink-0 cursor-help group/status relative"
              >
                {['slack', 'discord', 'whatsapp', 'telegram', 'email'].map(channel => (
                  <div
                    key={channel}
                    title={`${channel.toUpperCase()}: ${channelStatus[channel] ? 'Connected' : 'Offline'}`}
                    className={cn(
                      "w-2 h-2 rounded-full transition-all duration-500",
                      channelStatus[channel] ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-black/10"
                    )}
                  />
                ))}

                {/* Popover */}
                <div className="absolute top-full left-0 mt-2 p-3 bg-white border border-line rounded-xl shadow-xl hidden group-hover/status:block z-50 w-48 animate-in fade-in slide-in-from-top-2">
                  <p className="text-[10px] font-bold uppercase tracking-widest opacity-40 mb-2">Systems Status</p>
                  <div className="space-y-1.5">
                    {['slack', 'discord', 'whatsapp', 'telegram', 'email'].map(channel => (
                      <div key={channel} className="flex items-center justify-between">
                        <span className="text-[10px] font-medium capitalize">{channel}</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-full text-[8px] font-bold uppercase",
                          channelStatus[channel] ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"
                        )}>
                          {channelStatus[channel] ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="h-px bg-line my-2" />
                  <button
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-full text-center text-[10px] font-bold text-blue-600 hover:text-blue-700 uppercase"
                  >
                    Configure Channels
                  </button>
                </div>
              </div>

              <div className="h-4 w-[1px] bg-line shrink-0" />

              <button
                onClick={() => setView('mcp')}
                className="group relative flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 rounded-xl transition-all shrink-0"
              >
                <Cpu className="w-4 h-4 opacity-40 group-hover:opacity-100 group-hover:text-emerald-600 transition-all font-medium" />
                <span className="text-[10px] font-mono uppercase tracking-widest opacity-40 group-hover:opacity-100 hidden sm:inline">MCP Select</span>
              </button>

              <div className="h-4 w-[1px] bg-line shrink-0" />

              <button
                onClick={() => setIsCanvasOpen(true)}
                className="group relative flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 rounded-xl transition-all shrink-0"
              >
                <Layout className="w-4 h-4 opacity-40 group-hover:opacity-100 group-hover:text-blue-600 transition-all" />
                <span className="text-[10px] font-mono uppercase tracking-widest opacity-40 group-hover:opacity-100 hidden sm:inline">View Files</span>
              </button>

              <div className="h-4 w-[1px] bg-line shrink-0" />

              <button
                onClick={() => setIsLiveTerminalOpen(!isLiveTerminalOpen)}
                className={cn(
                  "group relative flex items-center gap-2 px-3 py-1.5 rounded-xl transition-all shrink-0",
                  isLiveTerminalOpen ? "bg-emerald-50 text-emerald-600" : "hover:bg-black/5"
                )}
              >
                <Terminal className="w-4 h-4 opacity-40 group-hover:opacity-100 transition-all" />
                <span className="text-[10px] font-mono uppercase tracking-widest opacity-40 group-hover:opacity-100 hidden sm:inline">Live Terminal</span>
              </button>

              <div className="h-4 w-[1px] bg-line shrink-0" />

              <button
                onClick={handleExportJson}
                className="group relative flex items-center gap-2 px-3 py-1.5 hover:bg-black/5 rounded-xl transition-all shrink-0"
              >
                <Share className="w-4 h-4 opacity-40 group-hover:opacity-100 group-hover:text-amber-600 transition-all" />
                <span className="text-[10px] font-mono uppercase tracking-widest opacity-40 group-hover:opacity-100 hidden sm:inline">Export JSON</span>
              </button>
            </div>
          </div>
        </header>

        {/* Live Terminal Overlay */}
        <AnimatePresence>
          {isLiveTerminalOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 300, opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="w-full max-w-6xl mx-auto px-12 mt-4 flex-shrink-0"
            >
              <div className="h-full bg-neutral-900 border border-neutral-700 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-30 relative">
                <div className="bg-neutral-800 px-4 py-2 border-b border-neutral-700 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-3 h-3 text-emerald-400" />
                    <span className="text-[10px] font-mono uppercase tracking-widest text-emerald-400">System CLI Stream</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <button onClick={() => setLiveTerminalOutput('')} className="text-[10px] uppercase font-mono text-white/40 hover:text-white transition-all">Clear</button>
                    <button onClick={() => setIsLiveTerminalOpen(false)} className="text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
                  </div>
                </div>
                <div className="flex-1 p-4 font-mono text-[11px] text-emerald-400/80 overflow-y-auto whitespace-pre-wrap selection:bg-emerald-500/20">
                  {liveTerminalOutput || "> Waiting for CLI activity..."}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {view === 'playground' ? (
          <Playground settings={settings} />
        ) : view === 'mcp' ? (
          <MCPManager />
        ) : view === 'skills' ? (
          <div className="flex-1 p-8 max-w-4xl mx-auto w-full">
            <SkillLibrary />
          </div>
        ) : (
          <>
            {isVoiceMode && (
              <div className="absolute top-4 right-4 z-50 flex items-center gap-1.5 p-3 bg-blue-600/90 text-white rounded-2xl backdrop-blur-md shadow-2xl animate-in fade-in slide-in-from-top-4">
                <div className="flex items-center gap-1 h-4">
                  {[...Array(5)].map((_, i) => (
                    <motion.div
                      key={i}
                      animate={{ height: [4, 16, 4] }}
                      transition={{
                        repeat: Infinity,
                        duration: 0.6 + i * 0.1,
                        ease: "easeInOut"
                      }}
                      className="w-1 bg-white rounded-full"
                    />
                  ))}
                </div>
                <span className="text-[10px] font-bold uppercase tracking-widest pl-2">Voice Active</span>
              </div>
            )}

            {/* Chat Area */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto space-y-12 scroll-smooth py-12"
            >
              {messages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center w-full max-w-6xl mx-auto px-12 space-y-8">
                  <div className="w-24 h-24 rounded-[2rem] bg-ink text-white shadow-2xl flex items-center justify-center mb-6 relative overflow-hidden group">
                    <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                    <Bot className="w-12 h-12 relative z-10" />
                  </div>
                  <h2 className="text-5xl font-light tracking-tight text-ink max-w-3xl">How can I assist your objective today?</h2>
                  <p className="text-ink/60 font-serif italic text-2xl max-w-2xl">
                    Omniclaw is a general-purpose autonomous agent. I can browse the web, execute code, and solve multi-step problems.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 w-full mt-10">
                    {[
                      { title: "Deep Research", desc: "Analyze the current state of global trade and supply chains", icon: Search },
                      { title: "Document Intel", desc: "Summarize this PDF and extract all tables into a CSV: ", icon: FileText },
                      { title: "Data Analysis", desc: "Filter this spreadsheet for high-value clients and create a growth chart", icon: BarChart },
                      { title: "Enterprise Search", desc: "Use MCP to find relevant files in our internal database", icon: Database }
                    ].map((item) => (
                      <button
                        key={item.title}
                        onClick={() => setInput(item.desc)}
                        className="p-5 text-left border border-line rounded-2xl hover:bg-white transition-all hover:shadow-xl group bg-white/40"
                      >
                        <div className="flex items-center gap-3 mb-2">
                          <item.icon className="w-4 h-4 opacity-40 group-hover:opacity-100 group-hover:text-emerald-600 transition-all" />
                          <span className="mono-label !opacity-100 font-semibold">{item.title}</span>
                        </div>
                        <p className="text-sm opacity-60 group-hover:opacity-100">{item.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message) => (
                <div key={message.id} className="w-full flex justify-center px-12">
                  <div
                    className={cn(
                      "flex gap-6 w-full max-w-6xl",
                      message.role === 'user' ? "flex-row-reverse" : "flex-row"
                    )}
                  >
                    <div className={cn(
                      "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-line shadow-sm",
                      message.role === 'user' ? "bg-white" : "bg-ink text-white"
                    )}>
                      {message.role === 'user' ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                    </div>

                    <div className={cn(
                      "flex-1 min-w-0 space-y-4",
                      message.role === 'user' ? "text-right" : "text-left"
                    )}>
                      {/* Show WhatsApp sender info for channel messages */}
                      {message.metadata?.channel && (
                        <div className={cn(
                          "text-[10px] uppercase tracking-wider mb-1",
                          message.role === 'user' ? "text-emerald-600" : "text-blue-600"
                        )}>
                          {message.metadata.channel}: {message.metadata.peerId?.split('@')[0]}
                        </div>
                      )}
                      <div className={cn(
                        "inline-block p-6 rounded-2xl text-lg leading-relaxed shadow-sm border border-line w-fit max-w-full overflow-hidden",
                        message.role === 'user' ? "bg-white" : "bg-white/60 backdrop-blur-sm",
                        message.isLoading && "opacity-70"
                      )}>
                        {message.attachments && message.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4 overflow-x-auto pb-2">
                            {message.attachments.map((att, i) => {
                              const AttachmentIcon = getAttachmentIcon(att.type);
                              const isImage = att.type === 'image';

                              return (
                                <div key={i} className="relative group/att shrink-0">
                                  {isImage ? (
                                    <img
                                      src={att.data}
                                      className="w-32 h-32 object-cover rounded-lg border border-line"
                                      alt={att.name}
                                    />
                                  ) : (
                                    <div className="w-32 h-32 flex flex-col items-center justify-center bg-neutral-100 rounded-lg border border-line p-3 hover:bg-neutral-200 transition-colors">
                                      <AttachmentIcon className="w-10 h-10 text-neutral-500 mb-2" />
                                      <span className="text-[10px] text-neutral-500 uppercase font-medium">{att.extension}</span>
                                      <span className="text-[9px] text-neutral-400 truncate w-full text-center mt-1 px-1">{att.name}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {/* Use SmartOutput for enhanced content rendering */}
                        {message.role === 'assistant' ? (
                          <SmartOutput
                            content={message.content}
                            onRunCode={handleRunCode}
                            onViewInCanvas={handleViewInCanvas}
                          />
                        ) : (
                          <div className="prose prose-sm max-w-none break-words overflow-x-auto no-scrollbar">
                            <ReactMarkdown>{message.content}</ReactMarkdown>
                          </div>
                        )}

                        {/* Loading indicator for processing messages */}
                        {message.isLoading && (
                          <div className="flex items-center gap-2 mt-3 text-sm text-neutral-500">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>AI is thinking...</span>
                          </div>
                        )}

                        {/* Quick Reply Buttons for AI Questions & Next Steps */}
                        {message.role === 'assistant' && (
                          <QuickReplyButtons
                            content={message.content}
                            onReply={(text) => setInput(text)}
                          />
                        )}
                      </div>

                      {message.steps && message.steps.length > 0 && (
                        <div className="space-y-6 mt-8">
                          <div className="flex items-center gap-3">
                            <div className="h-[1px] flex-1 bg-line" />
                            <span className="mono-label">Reasoning Timeline</span>
                            <div className="h-[1px] flex-1 bg-line" />
                          </div>

                          <div className="relative space-y-8 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-0.5 before:bg-line">
                            {message.steps.map((step, idx) => (
                              <div key={step.id} className="relative pl-12">
                                <div className="absolute left-0 top-0 w-8 h-8 rounded-full bg-white border-2 border-line flex items-center justify-center z-10">
                                  <span className="text-[10px] font-bold opacity-40">{idx + 1}</span>
                                </div>
                                <div className="space-y-3">
                                  {step.thoughtBlock && (
                                    <div className={cn(
                                      "border p-4 rounded-xl mb-2 overflow-hidden",
                                      step.thoughtBlock.includes('🖥️ CLI TERMINAL')
                                        ? "bg-neutral-900 border-neutral-700 shadow-2xl font-mono"
                                        : "bg-emerald-50/30 border-emerald-500/10"
                                    )}>
                                      <div className="flex items-center justify-between mb-3">
                                        <div className="flex items-center gap-2">
                                          {step.thoughtBlock.includes('🖥️ CLI TERMINAL') ? (
                                            <>
                                              <Terminal className="w-3 h-3 text-emerald-400" />
                                              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">AI CLI Sandbox</span>
                                            </>
                                          ) : (
                                            <>
                                              <Brain className="w-3 h-3 text-emerald-600" />
                                              <span className="text-[10px] font-mono uppercase text-emerald-600">Thinking Process</span>
                                            </>
                                          )}
                                        </div>
                                        {step.thoughtBlock.includes('🖥️ CLI TERMINAL') && (
                                          <div className="flex gap-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/40" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-amber-500/20 border border-amber-500/40" />
                                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/20 border border-emerald-500/40" />
                                          </div>
                                        )}
                                      </div>

                                      {step.thoughtBlock.includes('🖥️ CLI TERMINAL') ? (
                                        <div className="text-[11px] text-emerald-400/90 leading-relaxed max-h-96 overflow-y-auto custom-scrollbar">
                                          <ReactMarkdown
                                            components={{
                                              code({ node, inline, className, children, ...props }: any) {
                                                return <code className="bg-transparent p-0 text-emerald-400" {...props}>{children}</code>
                                              },
                                              p({ children }) { return <span className="block mb-1">{children}</span> },
                                              h3() { return null } // Hide the marker header
                                            }}
                                          >
                                            {step.thoughtBlock}
                                          </ReactMarkdown>
                                        </div>
                                      ) : (
                                        <p className="text-xs opacity-60 leading-relaxed whitespace-pre-wrap">{step.thoughtBlock}</p>
                                      )}
                                    </div>
                                  )}
                                  <p className="text-sm opacity-80 italic font-serif leading-relaxed">{step.thought}</p>
                                  {step.toolCalls?.map(tc => {
                                    const ToolIcon = TOOL_ICONS[tc.name] || Code;
                                    return (
                                      <div key={tc.id} className="flex items-center gap-3 bg-black/5 p-3 rounded-xl border border-line group hover:bg-white transition-all">
                                        <div className="p-2 bg-white rounded-lg shadow-sm border border-line">
                                          <ToolIcon className="w-3 h-3" />
                                        </div>
                                        <div className="flex-1 min-w-0 overflow-hidden">
                                          <p className="text-[10px] font-mono uppercase tracking-wider opacity-60">{tc.name}</p>
                                          <p className="text-xs font-mono truncate opacity-40 group-hover:opacity-100 transition-opacity break-all">{JSON.stringify(tc.args)}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                          <span className="text-[10px] font-mono opacity-60 uppercase">Success</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {/* Current Processing Steps */}
              {isProcessing && (
                <div className="w-full flex justify-center px-12">
                  <div className="flex gap-6 w-full max-w-6xl">
                    <div className="relative">
                      {/* Static avatar - animation moved to sidebar */}
                      <div className="relative w-10 h-10 rounded-xl bg-ink/10 flex items-center justify-center shrink-0">
                        <Bot className="w-5 h-5 opacity-40" />
                      </div>
                    </div>
                    <div className="flex-1 space-y-8">
                      <div className="p-6 rounded-2xl bg-white/60 backdrop-blur-sm border border-line flex flex-col gap-4">
                        <div className="flex items-center gap-4">
                          <Loader2 className="w-5 h-5 animate-spin opacity-40" />
                          <span className="serif-italic opacity-60">
                            {currentSteps.length > 0
                              ? `Thinking: ${currentSteps[currentSteps.length - 1].thought.slice(0, 50)}...`
                              : "Omniclaw is thinking..."}
                          </span>
                        </div>
                        {currentSteps.length > 0 && currentSteps[currentSteps.length - 1].thoughtBlock && (
                          <div className="mt-2 text-xs opacity-40 font-mono line-clamp-2 italic">
                            {currentSteps[currentSteps.length - 1].thoughtBlock}
                          </div>
                        )}
                      </div>

                      <div className="relative space-y-8 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-0.5 before:bg-line">
                        {currentSteps.map((step, idx) => (
                          <motion.div
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            key={step.id}
                            className="relative pl-12"
                          >
                            <div className="absolute left-0 top-0 w-8 h-8 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center z-10 shadow-sm animate-pulse">
                              <span className="text-[10px] font-bold text-white">{idx + 1}</span>
                            </div>
                            <div className="space-y-3">
                              {step.thoughtBlock && (
                                <div className="bg-emerald-50 border border-emerald-500/20 p-4 rounded-xl mb-2">
                                  <div className="flex items-center gap-2 mb-2">
                                    <Brain className="w-3 h-3 text-emerald-600" />
                                    <span className="text-[10px] font-mono uppercase text-emerald-600">Deep Reasoning</span>
                                  </div>
                                  <p className="text-xs opacity-60 leading-relaxed whitespace-pre-wrap">{step.thoughtBlock}</p>
                                </div>
                              )}
                              <p className="text-sm opacity-80 italic font-serif leading-relaxed">{step.thought}</p>
                              {step.toolCalls?.map(tc => {
                                const ToolIcon = TOOL_ICONS[tc.name] || Code;
                                return (
                                  <div key={tc.id} className="flex items-center gap-3 bg-emerald-50/50 p-3 rounded-xl border border-emerald-500/10">
                                    <div className="p-2 bg-white rounded-lg shadow-sm border border-emerald-500/10">
                                      <ToolIcon className="w-3 h-3 text-emerald-600" />
                                    </div>
                                    <div className="flex-1 min-w-0 overflow-hidden">
                                      <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-600/60">{tc.name}</p>
                                      <p className="text-xs font-mono truncate opacity-40 break-all">{JSON.stringify(tc.args)}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                                      <span className="text-[10px] font-mono text-emerald-600 uppercase">Executing</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-12 bg-gradient-to-t from-bg via-bg to-transparent flex-shrink-0">
              <form
                onSubmit={handleSubmit}
                className="max-w-6xl mx-auto w-full relative group"
              >
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-4 p-2 bg-white/40 rounded-xl border border-line animate-in fade-in slide-in-from-bottom-2">
                    {attachments.map((att, i) => {
                      const AttachmentIcon = getAttachmentIcon(att.type);
                      const isImage = att.type === 'image';

                      return (
                        <div key={i} className="relative group/att">
                          {isImage ? (
                            <img src={att.data} className="w-16 h-16 object-cover rounded-lg border border-line" alt={att.name} />
                          ) : (
                            <div className="w-16 h-16 flex flex-col items-center justify-center bg-neutral-100 rounded-lg border border-line p-2">
                              <AttachmentIcon className="w-6 h-6 text-neutral-500 mb-1" />
                              <span className="text-[8px] text-neutral-500 truncate w-full text-center uppercase">{att.extension}</span>
                            </div>
                          )}
                          <div className="absolute -bottom-1 left-0 right-0 bg-black/70 text-white text-[8px] px-1 py-0.5 rounded truncate opacity-0 group-hover/att:opacity-100 transition-opacity">
                            {att.name}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeAttachment(i)}
                            className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover/att:opacity-100 transition-opacity"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="absolute inset-0 bg-ink/5 rounded-2xl blur-xl group-focus-within:bg-ink/10 transition-all" />
                <div className="relative bg-white border border-line rounded-2xl shadow-lg flex items-end p-2 pr-4">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                    accept=".jpg,.jpeg,.png,.gif,.webp,.svg,.pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md,.json,.xml,.yaml,.yml,.html,.htm,.js,.ts,.jsx,.tsx,.py,.java,.c,.cpp,.h,.hpp,.cs,.go,.rs,.php,.rb,.sql,.sh,.bash,.zsh,.ps1,.bat,.cmd,.swift,.kt,.scala,.r,.pl,.lua,.vue,.svelte,.astro,.css,.scss,.sass,.less,.toml,.ini,.conf,.cfg,.env,.dockerfile,.makefile,.gradle,.properties,.gitignore,.lock,.mod,.sum"
                    multiple
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mb-2 p-3 hover:bg-black/5 rounded-xl transition-colors text-ink/40 hover:text-ink"
                    title="Attach files (images, documents, code)"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>
                  <textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmit(e);
                      }
                    }}
                    placeholder="Describe a complex task for Omniclaw..."
                    className="flex-1 bg-transparent border-none focus:ring-0 p-4 min-h-[60px] max-h-[200px] resize-none text-lg placeholder:opacity-30"
                    rows={1}
                  />
                  <button
                    type="button"
                    onClick={toggleVoiceMode}
                    className={cn(
                      "mb-2 p-3 rounded-xl transition-all shadow-sm",
                      isVoiceMode ? "bg-red-500 text-white animate-pulse" : "hover:bg-black/5 text-ink/40 hover:text-ink"
                    )}
                  >
                    {isVoiceMode ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>
                  <button
                    type="submit"
                    disabled={!isProcessing && !input.trim()}
                    className={cn(
                      "mb-2 p-3 rounded-xl transition-all shadow-md",
                      isProcessing
                        ? "bg-red-500 text-white hover:bg-red-600"
                        : "bg-ink text-white hover:opacity-90 disabled:opacity-20"
                    )}
                  >
                    {isProcessing ? <Square className="w-5 h-5 fill-current" /> : <Send className="w-5 h-5" />}
                  </button>
                </div>
                <div className="flex flex-wrap justify-between gap-2 mt-3 px-2">
                  <div className="flex gap-4">
                    <div className="flex items-center gap-1.5 opacity-40">
                      <Info className="w-3 h-3" />
                      <span className="text-[10px] font-mono uppercase tracking-wider">Ready for Objective</span>
                    </div>
                  </div>
                  <p className="text-[10px] font-mono opacity-30 uppercase tracking-widest hidden sm:block">Shift + Enter for new line</p>
                </div>
              </form>
            </div>
          </>
        )}
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onSave={(newSettings) => {
          setSettings(newSettings);
          setCliConfigs(storage.getCLIConfigs());

          // Refresh Omniclaw services with new config
          getOmniclawService({
            autoConnect: true,
            channels: storage.getChannelConfig()
          });
        }}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        settings={settings}
        onSave={setSettings}
      />
      <FileSystemPermissions
        isOpen={isFsPermissionsOpen}
        onClose={() => setIsFsPermissionsOpen(false)}
      />
      <CanvasContainer
        sessionId={activeSessionId || 'default'}
        messages={messages}
        isOpen={isCanvasOpen}
        onClose={() => setIsCanvasOpen(false)}
        initialMessage={canvasMessage || undefined}
      />

      <SkillPermissionDialog
        requests={permissionRequests}
        onRespond={handlePermissionResponse}
      />
    </div >
  );
}
