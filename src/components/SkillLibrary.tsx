import React, { useState, useEffect } from 'react';
import {
    BookOpen,
    Search,
    ChevronRight,
    Layers,
    Terminal,
    FileText,
    Shield,
    Scale,
    Gavel,
    ClipboardCheck,
    Cpu,
    Zap,
    Plus,
    Check,
    Settings,
    Loader2,
    RefreshCw,
    Globe
} from 'lucide-react';
import { clsx } from 'clsx';
import { getOmniclawService } from '../services/omniclaw';
import { skillRegistry } from '../services/skills';
import { LoadedSkill } from '../services/skills/types';
import SkillImportModal from './SkillImportModal';

interface SkillLibraryProps {
    onSelectSkill?: (skill: LoadedSkill) => void;
}

export default function SkillLibrary({ onSelectSkill }: SkillLibraryProps) {
    const [skills, setSkills] = useState<LoadedSkill[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);

    const loadSkills = () => {
        const omniclaw = getOmniclawService();
        const skillList = omniclaw.listSkills();
        console.log('[SkillLibrary] Loaded skills:', skillList.length);
        setSkills(skillList);
        setIsLoading(false);
    };

    useEffect(() => {
        // Initial load
        loadSkills();

        // Listen for skill events to refresh the list
        const unsubscribe = skillRegistry.onEvent((event) => {
            if (event.type === 'skill:loaded' || event.type === 'skill:unloaded' || event.type === 'skill:error') {
                console.log('[SkillLibrary] Skill event received:', event.type, event.skillName);
                loadSkills();
            }
        });

        // Also refresh after a short delay to catch any async-loaded skills
        const timeoutId = setTimeout(loadSkills, 500);

        return () => {
            unsubscribe();
            clearTimeout(timeoutId);
        };
    }, []);

    const filteredSkills = skills.filter(s =>
        s.manifest.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.manifest.description?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.manifest.tags?.some(t => t.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    const getSkillIcon = (tags: string[] = []) => {
        if (tags.includes('legal')) return Scale;
        if (tags.includes('research')) return Search;
        if (tags.includes('contract')) return FileText;
        if (tags.includes('security')) return Shield;
        if (tags.includes('automation')) return Zap;
        if (tags.includes('openclaw')) return Globe;
        if (tags.includes('browser')) return Layers;
        if (tags.includes('web')) return Layers;
        if (tags.includes('scraping')) return Layers;
        if (tags.includes('git')) return Terminal;
        if (tags.includes('computer')) return Cpu;
        if (tags.includes('mouse')) return Cpu;
        if (tags.includes('keyboard')) return Cpu;
        return Cpu;
    };

    return (
        <div className="flex flex-col h-full bg-white rounded-2xl border border-line overflow-hidden shadow-sm">
            <div className="p-4 border-b border-line bg-gray-50/50">
                <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-blue-600" />
                        <h2 className="text-sm font-bold uppercase tracking-wider">Skill Library</h2>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={loadSkills}
                            className="p-1 hover:bg-blue-100 rounded-lg transition-colors"
                            title="Refresh skills"
                        >
                            <RefreshCw className={clsx("w-3.5 h-3.5 text-blue-600", isLoading && "animate-spin")} />
                        </button>
                        <span className="text-[10px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-bold">
                            {isLoading ? '...' : `${skills.length} Loaded`}
                        </span>
                    </div>
                </div>
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-40" />
                    <input
                        type="text"
                        placeholder="Search skills..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-white border border-line rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {filteredSkills.map((skill) => {
                    const Icon = getSkillIcon(skill.manifest.tags);
                    const isSelected = selectedSkillId === skill.manifest.name;

                    return (
                        <div key={skill.manifest.name} className="space-y-1">
                            <button
                                onClick={() => {
                                    setSelectedSkillId(isSelected ? null : skill.manifest.name);
                                    if (onSelectSkill) onSelectSkill(skill);
                                }}
                                className={clsx(
                                    "w-full text-left p-3 rounded-xl transition-all flex items-center gap-3 group relative overflow-hidden",
                                    isSelected
                                        ? "bg-blue-50 border border-blue-100 ring-1 ring-blue-100"
                                        : "hover:bg-gray-50 border border-transparent"
                                )}
                            >
                                <div className={clsx(
                                    "p-2 rounded-lg transition-colors",
                                    isSelected ? "bg-blue-100 text-blue-600" : "bg-gray-100 text-gray-400 group-hover:text-gray-600"
                                )}>
                                    <Icon className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-xs font-bold truncate uppercase tracking-tight">{skill.manifest.name}</h3>
                                    <p className="text-[10px] opacity-40 truncate">{skill.manifest.description || 'No description'}</p>
                                </div>
                                <ChevronRight className={clsx(
                                    "w-3 h-3 transition-transform opacity-20",
                                    isSelected ? "rotate-90 opacity-100 text-blue-600" : "group-hover:opacity-100"
                                )} />
                            </button>

                            {isSelected && (
                                <div className="pl-12 pr-4 pb-3 space-y-2 animate-in slide-in-from-top-2 duration-200">
                                    <div className="flex flex-wrap gap-1">
                                        {skill.manifest.tags?.map(tag => (
                                            <span key={tag} className="text-[9px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded font-mono uppercase">
                                                {tag}
                                            </span>
                                        ))}
                                    </div>
                                    <div className="space-y-1 pt-1">
                                        <p className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Available Tools</p>
                                        <div className="grid grid-cols-1 gap-1">
                                            {skill.manifest.tools.map(tool => (
                                                <div key={tool.name} className="flex items-center justify-between p-1.5 bg-white border border-line rounded-lg text-[10px] group/tool hover:border-blue-200 transition-colors">
                                                    <span className="font-mono text-gray-600 truncate">{tool.name}</span>
                                                    <Terminal className="w-3 h-3 opacity-0 group-hover/tool:opacity-40" />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <button
                                        className="w-full mt-2 py-1.5 bg-ink text-white rounded-lg text-[10px] font-bold uppercase tracking-wider hover:opacity-90 transition-opacity"
                                        onClick={() => {
                                            // Action for activating/focusing on this skill could go here
                                        }}
                                    >
                                        Inject Prompt Context
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })}

                {isLoading ? (
                    <div className="h-48 flex flex-col items-center justify-center opacity-40 text-center px-4">
                        <Loader2 className="w-8 h-8 mb-2 animate-spin" />
                        <p className="text-xs font-medium uppercase tracking-widest leading-loose">
                            Loading skills...
                        </p>
                    </div>
                ) : filteredSkills.length === 0 ? (
                    <div className="h-48 flex flex-col items-center justify-center opacity-30 text-center px-4">
                        <Cpu className="w-8 h-8 mb-2" />
                        <p className="text-xs font-medium uppercase tracking-widest leading-loose">
                            {searchQuery ? (
                                <>No skills matching<br />"{searchQuery}"</>
                            ) : (
                                <>No skills loaded<br />Check console for errors</>
                            )}
                        </p>
                    </div>
                ) : null}
            </div>

            <div className="p-3 bg-gray-50 border-t border-line">
                <button
                    onClick={() => setIsImportModalOpen(true)}
                    className="w-full flex items-center justify-center gap-2 py-2 border border-dashed border-blue-300 rounded-xl text-[10px] font-bold uppercase tracking-wider text-blue-600 hover:text-blue-700 hover:border-blue-400 transition-all"
                >
                    <Globe className="w-3 h-3" />
                    Import from OpenClaw
                </button>
            </div>

            <SkillImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onImport={loadSkills}
            />
        </div>
    );
}
