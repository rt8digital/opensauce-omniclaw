import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Folder, FolderOpen, X, Shield, Plus, Trash2, ExternalLink, AlertTriangle } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface FileSystemPermissionsProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function FileSystemPermissions({ isOpen, onClose }: FileSystemPermissionsProps) {
  const [allowedDirectories, setAllowedDirectories] = useState<string[]>([]);
  const [isElectron, setIsElectron] = useState(false);

  useEffect(() => {
    const checkElectron = async () => {
      if (typeof window !== 'undefined' && (window as any).electronAPI) {
        setIsElectron(true);
        loadAllowedDirectories();
      }
    };
    checkElectron();
  }, [isOpen]);

  const loadAllowedDirectories = async () => {
    if (!isElectron) return;
    try {
      const dirs = await (window as any).electronAPI.fsGetAllowedDirectories();
      setAllowedDirectories(dirs);
    } catch (error) {
      console.error('Failed to load allowed directories:', error);
    }
  };

  const handleAllowDirectory = async () => {
    if (!isElectron) return;
    try {
      const result = await (window as any).electronAPI.fsAllowDirectory();
      if (result.success) {
        setAllowedDirectories(prev => [...prev, result.path!]);
      }
    } catch (error) {
      console.error('Failed to allow directory:', error);
    }
  };

  const handleRemoveDirectory = async (dirPath: string) => {
    if (!isElectron) return;
    try {
      await (window as any).electronAPI.fsRemoveAllowedDirectory(dirPath);
      setAllowedDirectories(prev => prev.filter(d => d !== dirPath));
    } catch (error) {
      console.error('Failed to remove directory:', error);
    }
  };

  const formatPath = (path: string) => {
    // Shorten long paths for display
    if (path.length > 50) {
      return `...${path.slice(-47)}`;
    }
    return path;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-0 md:p-8 bg-black/40 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            className="bg-white md:rounded-3xl w-full h-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-line"
          >
            {/* Header */}
            <div className="p-6 border-b border-line flex items-center justify-between bg-white z-20">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-ink flex items-center justify-center shadow-sm">
                  <Shield className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">File System Security</h2>
                  <p className="text-xs opacity-50 font-medium uppercase tracking-wider">Manage directory permissions</p>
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
              <div className="w-72 border-r border-line bg-gray-50/50 p-6 space-y-8 overflow-y-auto">
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-ink/40">
                    <Shield className="w-4 h-4" />
                    <p className="text-[10px] font-bold uppercase tracking-widest">Security Model</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-line shadow-sm space-y-3">
                    <p className="text-xs leading-relaxed text-ink/70">
                      Omniclaw uses an <strong>explicit permission</strong> system. The AI can only see and interact with folders you've manually approved.
                    </p>
                    <p className="text-xs leading-relaxed text-ink/70">
                      This keeps your sensitive personal data safe while allowing the AI to help with specific project tasks.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-ink/40">
                    <AlertTriangle className="w-4 h-4" />
                    <p className="text-[10px] font-bold uppercase tracking-widest">Important Notes</p>
                  </div>
                  <ul className="space-y-3">
                    {[
                      "Subdirectories are automatically accessible.",
                      "AI can read, write, and create files.",
                      "System folders are blocked by default.",
                      "Permissions reset when you clear app data."
                    ].map((note, i) => (
                      <li key={i} className="flex gap-2 text-[10px] text-ink/50 leading-tight">
                        <div className="w-1 h-1 rounded-full bg-ink/20 mt-1.5 flex-shrink-0" />
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 mt-auto">
                  <button
                    onClick={onClose}
                    className="w-full py-3 bg-ink text-white rounded-xl text-xs font-bold shadow-md hover:opacity-90 transition-opacity"
                  >
                    Close Permissions
                  </button>
                </div>
              </div>

              {/* Main Content */}
              <div className="flex-1 p-8 lg:p-12 overflow-y-auto bg-white">
                <div className="max-w-3xl space-y-10">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-2xl font-bold tracking-tight text-ink">Allowed Directories</h3>
                      <p className="text-sm text-gray-500 mt-1">Folders that the AI is authorized to access.</p>
                    </div>
                    <button
                      onClick={handleAllowDirectory}
                      disabled={!isElectron}
                      className="flex items-center gap-2 px-6 py-3 bg-ink text-white rounded-2xl text-sm font-bold hover:opacity-90 transition-all shadow-lg active:scale-95 disabled:opacity-20 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-4 h-4" />
                      Add New Directory
                    </button>
                  </div>

                  {!isElectron ? (
                    <div className="p-12 border-2 border-dashed border-line rounded-[2.5rem] bg-amber-50/50 flex flex-col items-center text-center space-y-4">
                      <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center">
                        <AlertTriangle className="w-8 h-8 text-amber-600" />
                      </div>
                      <div className="space-y-2">
                        <p className="text-xl font-bold text-amber-900">Desktop App Required</p>
                        <p className="text-sm text-amber-800/60 max-w-sm">
                          Direct file system access is only available in the Electron desktop version.
                          The web version uses a virtual sandboxed environment.
                        </p>
                      </div>
                      <button className="px-6 py-3 bg-amber-600 text-white rounded-xl text-sm font-bold shadow-md flex items-center gap-2">
                        <ExternalLink className="w-4 h-4" />
                        Download Omniclaw Desktop
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {allowedDirectories.length === 0 ? (
                        <div className="p-20 border-2 border-dashed border-line rounded-[2.5rem] bg-gray-50/30 flex flex-col items-center text-center space-y-4">
                          <FolderOpen className="w-12 h-12 opacity-10" />
                          <div className="space-y-1">
                            <p className="text-lg font-semibold opacity-40">Safe and Secure</p>
                            <p className="text-xs opacity-30 max-w-xs">Grant the AI access to specific project folders to begin working with your local files.</p>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3">
                          <AnimatePresence>
                            {allowedDirectories.map((dirPath) => (
                              <motion.div
                                key={dirPath}
                                layout
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                className="group flex items-center gap-4 p-4 bg-white border border-line rounded-3xl hover:border-ink/20 hover:shadow-xl transition-all"
                              >
                                <div className="w-14 h-14 rounded-2xl bg-gray-50 group-hover:bg-ink group-hover:text-white flex items-center justify-center transition-colors">
                                  <Folder className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-mono font-bold truncate text-ink">
                                    {dirPath.split(/[\\/]/).pop()}
                                  </p>
                                  <p className="text-[10px] font-mono opacity-40 truncate" title={dirPath}>
                                    {dirPath}
                                  </p>
                                </div>
                                <button
                                  onClick={() => handleRemoveDirectory(dirPath)}
                                  className="w-12 h-12 flex items-center justify-center text-red-500 hover:bg-red-50 rounded-2xl transition-all opacity-0 group-hover:opacity-100"
                                >
                                  <Trash2 className="w-5 h-5" />
                                </button>
                              </motion.div>
                            ))}
                          </AnimatePresence>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-6 bg-blue-50/50 rounded-3xl border border-blue-100 flex gap-4">
                    <div className="w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center flex-shrink-0 text-white shadow-sm">
                      <Shield className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-blue-900 mb-1">Privacy Guarantee</p>
                      <p className="text-xs text-blue-800/70 leading-relaxed">
                        Omniclaw never uploads your files to our servers. Files are only processed by the local agent or the
                        AI provider you've selected in your settings. Your code and data stay under your control.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
