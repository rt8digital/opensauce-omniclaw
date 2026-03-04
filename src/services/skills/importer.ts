/**
 * OpenClaw Skill Importer
 * Fetches and imports skills from the awesome-openclaw-skills GitHub repository
 */

import type { SkillManifest } from './types.ts';
import { parseSkillMarkdown } from './loader';

// GitHub raw content URLs
const AWESOME_LIST_BASE_URL = 'https://raw.githubusercontent.com/VoltAgent/awesome-openclaw-skills/main/categories';
const OPENCLAW_SKILLS_REPO = 'https://raw.githubusercontent.com/openclaw/skills/main/skills';

// Local storage path for imported skills
const IMPORTED_SKILLS_DIR = 'e:/Code/Code/omniclaw/openclaw/skills';

export interface AvailableSkill {
    name: string;
    description: string;
    category: string;
    author?: string;
    githubUrl: string;
    skillPath: string;
}

export interface ImportResult {
    success: boolean;
    skillName?: string;
    error?: string;
    manifest?: SkillManifest;
}

/**
 * Fetch available skills from awesome-openclaw-skills categories
 */
export async function fetchAvailableSkills(category?: string): Promise<AvailableSkill[]> {
    const skills: AvailableSkill[] = [];

    try {
        // If category specified, fetch only that category
        if (category) {
            const categorySkills = await fetchCategorySkills(category);
            return categorySkills;
        }

        // Otherwise fetch all categories
        const categories = [
            'browser-and-automation',
            'git-and-github',
            'data-and-analytics',
            'communication',
            'pdf-and-documents',
            'search-and-research',
            'ai-and-llms',
            'calendar-and-scheduling',
            'devops-and-cloud',
            'marketing-and-sales',
        ];

        for (const cat of categories) {
            try {
                const catSkills = await fetchCategorySkills(cat);
                skills.push(...catSkills);
            } catch (error) {
                console.warn(`[SkillImporter] Failed to fetch category ${cat}:`, error);
            }
        }

        return skills;
    } catch (error) {
        console.error('[SkillImporter] Failed to fetch available skills:', error);
        return [];
    }
}

/**
 * Fetch skills from a specific category markdown file
 */
async function fetchCategorySkills(category: string): Promise<AvailableSkill[]> {
    const url = `${AWESOME_LIST_BASE_URL}/${category}.md`;

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const markdown = await response.text();
        return parseAwesomeListMarkdown(markdown, category);
    } catch (error) {
        console.warn(`[SkillImporter] Failed to fetch ${category}:`, error);
        return [];
    }
}

/**
 * Parse awesome-list markdown format to extract skill information
 */
function parseAwesomeListMarkdown(markdown: string, category: string): AvailableSkill[] {
    const skills: AvailableSkill[] = [];

    // Match markdown list items with links: - [skill-name](url) - description
    const regex = /^-\s*\[([^\]]+)\]\(([^)]+)\)\s*-?\s*(.*)$/gm;
    let match;

    while ((match = regex.exec(markdown)) !== null) {
        const name = match[1].trim();
        const githubUrl = match[2].trim();
        const description = match[3].trim();

        // Extract skill path from GitHub URL
        const skillPath = extractSkillPath(githubUrl);

        if (skillPath) {
            skills.push({
                name: sanitizeSkillName(name),
                description,
                category,
                githubUrl,
                skillPath,
            });
        }
    }

    return skills;
}

/**
 * Extract skill path from GitHub URL
 */
function extractSkillPath(githubUrl: string): string | null {
    // Handle tree/main format
    const treeMatch = githubUrl.match(/github\.com\/(.+?)\/(.+?)\/tree\/main\/(.+)/);
    if (treeMatch) {
        const [, owner, repo, path] = treeMatch;
        if (owner === 'openclaw' && repo === 'skills') {
            return path.replace('skills/', '');
        }
        return `${owner}/${path}`;
    }

    // Handle blob/main format (direct file)
    const blobMatch = githubUrl.match(/github\.com\/(.+?)\/(.+?)\/blob\/main\/(.+)/);
    if (blobMatch) {
        const [, owner, repo, path] = blobMatch;
        return path.replace('SKILL.md', '').replace(/\/$/, '');
    }

    return null;
}

/**
 * Sanitize skill name for use as identifier
 */
function sanitizeSkillName(name: string): string {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}

/**
 * Import a skill from OpenClaw repository
 */
export async function importSkill(skillIdentifier: string): Promise<ImportResult> {
    try {
        // Check if already imported
        const exists = await checkSkillExists(skillIdentifier);
        if (exists) {
            return {
                success: false,
                error: `Skill "${skillIdentifier}" is already imported`,
            };
        }

        // Fetch SKILL.md content
        const skillMdContent = await fetchSkillMarkdown(skillIdentifier);
        if (!skillMdContent) {
            return {
                success: false,
                error: `Could not fetch skill: ${skillIdentifier}`,
            };
        }

        // Parse manifest
        let manifest: SkillManifest;
        try {
            const result = parseSkillMarkdown(skillMdContent);
            manifest = result.manifest;
            if (!manifest.name) {
                return {
                    success: false,
                    error: 'Invalid skill manifest: missing name',
                };
            }
        } catch (parseError) {
            return {
                success: false,
                error: `Failed to parse skill manifest: ${parseError instanceof Error ? parseError.message : 'Unknown error'}`,
            };
        }

        // Save to local storage
        await saveSkillLocally(manifest.name, skillMdContent);

        return {
            success: true,
            skillName: manifest.name,
            manifest,
        };
    } catch (error) {
        console.error('[SkillImporter] Import failed:', error);
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
        };
    }
}

/**
 * Fetch SKILL.md content from GitHub
 */
async function fetchSkillMarkdown(skillIdentifier: string): Promise<string | null> {
    // Try different URL patterns
    const urls = [
        // Pattern 1: openclaw/skills repo format
        `${OPENCLAW_SKILLS_REPO}/${skillIdentifier}/SKILL.md`,
        // Pattern 2: Direct user repo format
        `https://raw.githubusercontent.com/${skillIdentifier}/main/SKILL.md`,
        `https://raw.githubusercontent.com/${skillIdentifier}/SKILL.md`,
    ];

    for (const url of urls) {
        try {
            const response = await fetch(url, {
                headers: { 'Accept': 'text/plain' },
            });

            if (response.ok) {
                return await response.text();
            }
        } catch (error) {
            // Continue to next URL
        }
    }

    return null;
}

/**
 * Check if skill already exists locally
 */
async function checkSkillExists(skillName: string): Promise<boolean> {
    if (typeof window === 'undefined' || !window.electronAPI) {
        // Browser mode - check using localStorage or memory
        return false;
    }

    try {
        const skillPath = `${IMPORTED_SKILLS_DIR}/${skillName}`;
        return await window.electronAPI.fsExists(skillPath);
    } catch {
        return false;
    }
}

/**
 * Save skill to local storage
 */
async function saveSkillLocally(skillName: string, content: string): Promise<void> {
    if (typeof window === 'undefined' || !window.electronAPI) {
        // Browser mode - save to localStorage
        localStorage.setItem(`skill:${skillName}`, content);
        return;
    }

    // Electron mode - save to file system
    const electronAPI = window.electronAPI;
    const skillDir = `${IMPORTED_SKILLS_DIR}/${skillName}`;

    try {
        // Create directory if it doesn't exist
        await electronAPI.fsCreateDirectory(skillDir);

        // Write SKILL.md
        const skillMdPath = `${skillDir}/SKILL.md`;
        await electronAPI.fsWriteFile(skillMdPath, content);

        console.log(`[SkillImporter] Saved skill to ${skillMdPath}`);
    } catch (error) {
        console.error('[SkillImporter] Failed to save skill:', error);
        throw error;
    }
}

/**
 * Get imported skills from local storage
 */
export async function getImportedSkills(): Promise<SkillManifest[]> {
    const skills: SkillManifest[] = [];

    if (typeof window === 'undefined' || !window.electronAPI) {
        // Browser mode - read from localStorage
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith('skill:')) {
                const content = localStorage.getItem(key);
                if (content) {
                    try {
                        const { manifest } = parseSkillMarkdown(content);
                        if (manifest.name) {
                            skills.push(manifest);
                        }
                    } catch {
                        // Skip invalid skills
                    }
                }
            }
        }
        return skills;
    }

    // Electron mode - read from file system
    const electronAPI = window.electronAPI;

    try {
        const exists = await electronAPI.fsExists(IMPORTED_SKILLS_DIR);
        if (!exists) return [];

        const entries = await electronAPI.fsReadDirectory(IMPORTED_SKILLS_DIR);

        for (const entry of entries) {
            if (entry.isDir) {
                const skillMdPath = `${IMPORTED_SKILLS_DIR}/${entry.name}/SKILL.md`;
                const hasSkillMd = await electronAPI.fsExists(skillMdPath);

                if (hasSkillMd) {
                    try {
                        const content = await electronAPI.fsReadFile(skillMdPath);
                        const { manifest } = parseSkillMarkdown(content);
                        if (manifest.name) {
                            skills.push(manifest);
                        }
                    } catch (error) {
                        console.warn(`[SkillImporter] Failed to parse skill ${entry.name}:`, error);
                    }
                }
            }
        }
    } catch (error) {
        console.error('[SkillImporter] Failed to get imported skills:', error);
    }

    return skills;
}

/**
 * Delete an imported skill
 */
export async function deleteImportedSkill(skillName: string): Promise<boolean> {
    if (typeof window === 'undefined' || !window.electronAPI) {
        // Browser mode
        localStorage.removeItem(`skill:${skillName}`);
        return true;
    }

    // Electron mode
    const electronAPI = window.electronAPI;
    const skillDir = `${IMPORTED_SKILLS_DIR}/${skillName}`;

    try {
        // Delete the skill directory and all contents
        await electronAPI.fsDelete(skillDir);
        return true;
    } catch (error) {
        console.error('[SkillImporter] Failed to delete skill:', error);
        return false;
    }
}

// Global skill importer instance
class SkillImporter {
    private importedSkills: Map<string, SkillManifest> = new Map();

    async initialize(): Promise<void> {
        const skills = await getImportedSkills();
        for (const skill of skills) {
            this.importedSkills.set(skill.name, skill);
        }
        console.log(`[SkillImporter] Initialized with ${skills.length} imported skills`);
    }

    async import(skillIdentifier: string): Promise<ImportResult> {
        const result = await importSkill(skillIdentifier);
        if (result.success && result.manifest) {
            this.importedSkills.set(result.manifest.name, result.manifest);
        }
        return result;
    }

    getImported(): SkillManifest[] {
        return Array.from(this.importedSkills.values());
    }

    isImported(skillName: string): boolean {
        return this.importedSkills.has(skillName);
    }
}

export const skillImporter = new SkillImporter();
