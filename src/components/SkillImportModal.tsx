import React, { useState, useEffect } from 'react';
import { X, Download, Search, Globe, Loader2, Check, ExternalLink, RefreshCw } from 'lucide-react';
import { clsx } from 'clsx';
import { fetchAvailableSkills, importSkill, skillImporter } from '../services/skills';
import type { AvailableSkill } from '../services/skills/importer';

interface SkillImportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onImport: () => void;
}

const CATEGORIES = [
    { id: 'all', name: 'All Categories' },
    { id: 'browser-and-automation', name: 'Browser & Automation' },
    { id: 'git-and-github', name: 'Git & GitHub' },
    { id: 'data-and-analytics', name: 'Data & Analytics' },
    { id: 'communication', name: 'Communication' },
    { id: 'pdf-and-documents', name: 'PDF & Documents' },
    { id: 'search-and-research', name: 'Search & Research' },
    { id: 'ai-and-llms', name: 'AI & LLMs' },
    { id: 'calendar-and-scheduling', name: 'Calendar & Scheduling' },
    { id: 'devops-and-cloud', name: 'DevOps & Cloud' },
    { id: 'marketing-and-sales', name: 'Marketing & Sales' },
];

export default function SkillImportModal({ isOpen, onClose, onImport }: SkillImportModalProps) {
    const [skills, setSkills] = useState<AvailableSkill[]>([]);
    const [filteredSkills, setFilteredSkills] = useState<AvailableSkill[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [isLoading, setIsLoading] = useState(false);
    const [importingSkill, setImportingSkill] = useState<string | null>(null);
    const [importedSkills, setImportedSkills] = useState<Set<string>>(new Set());
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen) {
            loadAvailableSkills();
            loadImportedSkills();
        }
    }, [isOpen]);

    useEffect(() => {
        filterSkills();
    }, [skills, searchQuery, selectedCategory]);

    const loadAvailableSkills = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const available = await fetchAvailableSkills();
            setSkills(available);
        } catch (err) {
            setError('Failed to load available skills. Please try again.');
            console.error('[SkillImportModal] Failed to load skills:', err);
        } finally {
            setIsLoading(false);
        }
    };

    const loadImportedSkills = async () => {
        await skillImporter.initialize();
        const imported = skillImporter.getImported();
        setImportedSkills(new Set(imported.map(s => s.name)));
    };

    const filterSkills = () => {
        let filtered = skills;

        // Filter by category
        if (selectedCategory !== 'all') {
            filtered = filtered.filter(s => s.category === selectedCategory);
        }

        // Filter by search query
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(s =>
                s.name.toLowerCase().includes(query) ||
                s.description.toLowerCase().includes(query)
            );
        }

        setFilteredSkills(filtered);
    };

    const handleImport = async (skill: AvailableSkill) => {
        setImportingSkill(skill.name);
        setError(null);

        try {
            const result = await importSkill(skill.skillPath);

            if (result.success) {
                setImportedSkills(prev => new Set([...prev, result.skillName!]));
                onImport();
            } else {
                setError(result.error || 'Failed to import skill');
            }
        } catch (err) {
            setError('Failed to import skill. Please try again.');
            console.error('[SkillImportModal] Import error:', err);
        } finally {
            setImportingSkill(null);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[80vh] flex flex-col m-4">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-gray-200">
                    <div>
                        <h2 className="text-xl font-bold text-gray-900">Import Skills</h2>
                        <p className="text-sm text-gray-500 mt-1">
                            Import skills from the OpenClaw community registry
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                    >
                        <X className="w-5 h-5 text-gray-500" />
                    </button>
                </div>

                {/* Search and Filter */}
                <div className="p-4 border-b border-gray-200 space-y-4">
                    <div className="flex gap-4">
                        <div className="flex-1 relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Search skills..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                        <button
                            onClick={loadAvailableSkills}
                            disabled={isLoading}
                            className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-2"
                        >
                            <RefreshCw className={clsx("w-4 h-4", isLoading && "animate-spin")} />
                            <span className="text-sm">Refresh</span>
                        </button>
                    </div>

                    {/* Category Filter */}
                    <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
                        {CATEGORIES.map(cat => (
                            <button
                                key={cat.id}
                                onClick={() => setSelectedCategory(cat.id)}
                                className={clsx(
                                    "px-3 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors",
                                    selectedCategory === cat.id
                                        ? "bg-blue-600 text-white"
                                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                )}
                            >
                                {cat.name}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                        {error}
                    </div>
                )}

                {/* Skills List */}
                <div className="flex-1 overflow-y-auto p-4">
                    {isLoading ? (
                        <div className="flex flex-col items-center justify-center h-48">
                            <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-3" />
                            <p className="text-gray-500">Loading available skills...</p>
                        </div>
                    ) : filteredSkills.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-48 text-gray-500">
                            <Globe className="w-12 h-12 mb-3 text-gray-300" />
                            <p>No skills found</p>
                            {searchQuery && (
                                <p className="text-sm mt-1">Try adjusting your search or filters</p>
                            )}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {filteredSkills.map(skill => {
                                const isImported = importedSkills.has(skill.name);
                                const isImporting = importingSkill === skill.name;

                                return (
                                    <div
                                        key={skill.name}
                                        className={clsx(
                                            "border rounded-xl p-4 transition-all",
                                            isImported
                                                ? "border-green-200 bg-green-50/50"
                                                : "border-gray-200 hover:border-blue-300 hover:shadow-md"
                                        )}
                                    >
                                        <div className="flex items-start justify-between mb-2">
                                            <div>
                                                <h3 className="font-semibold text-gray-900">{skill.name}</h3>
                                                <span className="text-xs text-gray-500 uppercase tracking-wider">
                                                    {skill.category.replace(/-/g, ' ')}
                                                </span>
                                            </div>
                                            {isImported ? (
                                                <span className="flex items-center gap-1 text-green-600 text-sm">
                                                    <Check className="w-4 h-4" />
                                                    Imported
                                                </span>
                                            ) : (
                                                <button
                                                    onClick={() => handleImport(skill)}
                                                    disabled={isImporting}
                                                    className={clsx(
                                                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                                                        isImporting
                                                            ? "bg-gray-100 text-gray-400 cursor-not-allowed"
                                                            : "bg-blue-600 text-white hover:bg-blue-700"
                                                    )}
                                                >
                                                    {isImporting ? (
                                                        <>
                                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                            Importing...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Download className="w-3.5 h-3.5" />
                                                            Import
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                        </div>

                                        <p className="text-sm text-gray-600 mb-3 line-clamp-2">
                                            {skill.description}
                                        </p>

                                        <a
                                            href={skill.githubUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
                                        >
                                            <ExternalLink className="w-3 h-3" />
                                            View on GitHub
                                        </a>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-gray-200 bg-gray-50 rounded-b-2xl">
                    <div className="flex items-center justify-between">
                        <p className="text-sm text-gray-500">
                            {filteredSkills.length} skills available
                            {importedSkills.size > 0 && ` • ${importedSkills.size} imported`}
                        </p>
                        <button
                            onClick={onClose}
                            className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors text-sm font-medium"
                        >
                            Done
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
