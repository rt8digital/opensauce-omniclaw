/**
 * Skill Prompt Injector — Loads SKILL.md instructions and injects them into the system prompt
 * This is how OpenClaw skills work: they're instruction sets that teach the AI how to use CLI tools.
 * The AI then uses the shell exec tool to actually run the commands.
 */

import { parseSkillMarkdown } from './loader.ts';

export interface SkillPromptEntry {
    name: string;
    description: string;
    emoji?: string;
    body: string; // The instruction content below the frontmatter
    requiresBins?: string[];
    os?: string[];
}

// Cache of loaded skill prompts
const loadedSkillPrompts = new Map<string, SkillPromptEntry>();
let skillPromptCache: string | null = null;

/**
 * Load all skill prompts from a directory
 */
export async function loadSkillPrompts(dirPath: string): Promise<SkillPromptEntry[]> {
    const electronAPI = (window as any)?.electronAPI;
    if (!electronAPI) return [];

    const entries: SkillPromptEntry[] = [];

    try {
        const exists = await electronAPI.fsExists(dirPath);
        if (!exists) return [];

        const dirEntries = await electronAPI.fsReadDirectory(dirPath);
        if (!dirEntries.success) return [];

        for (const entry of dirEntries.items) {
            if (!entry.isDirectory) continue;

            const skillMdPath = `${dirPath}/${entry.name}/SKILL.md`;
            const hasSkillMd = await electronAPI.fsExists(skillMdPath);
            if (!hasSkillMd) continue;

            try {
                const readResult = await electronAPI.fsReadFile(skillMdPath);
                if (!readResult.success) continue;

                const content = readResult.content;

                // Parse the markdown to extract frontmatter and body
                const { manifest, body } = parseSkillMarkdown(content);

                // Extract OpenClaw metadata if present
                let emoji: string | undefined;
                let requiresBins: string[] | undefined;
                let os: string[] | undefined;

                if (manifest.metadata?.openclaw) {
                    const oc = manifest.metadata.openclaw;
                    emoji = oc.emoji;
                    os = oc.os;
                    if (oc.requires?.bins) requiresBins = oc.requires.bins;
                    if (oc.requires?.anyBins) requiresBins = oc.requires.anyBins;
                }

                const skillEntry: SkillPromptEntry = {
                    name: manifest.name,
                    description: manifest.description,
                    emoji,
                    body: body.trim(),
                    requiresBins,
                    os,
                };

                entries.push(skillEntry);
                loadedSkillPrompts.set(manifest.name, skillEntry);
            } catch (error) {
                console.warn(`[SkillPrompt] Failed to load skill from ${skillMdPath}:`, error);
            }
        }
    } catch (error) {
        console.warn(`[SkillPrompt] Failed to scan directory ${dirPath}:`, error);
    }

    return entries;
}

/**
 * Check if a skill is eligible for the current platform
 */
function isSkillEligible(skill: SkillPromptEntry): boolean {
    // Check OS compatibility
    if (skill.os && skill.os.length > 0) {
        const platform = getPlatform();
        if (!skill.os.includes(platform)) {
            return false;
        }
    }
    return true;
}

function getPlatform(): string {
    // Map browser/Electron platform to OpenClaw's platform names
    const nav = (navigator as any);
    const platform = nav.platform?.toLowerCase() || '';
    if (platform.includes('win')) return 'win32';
    if (platform.includes('mac') || platform.includes('darwin')) return 'darwin';
    if (platform.includes('linux')) return 'linux';
    return 'unknown';
}

/**
 * Check if required binaries are available
 */
async function checkBinaries(bins: string[]): Promise<boolean> {
    const electronAPI = (window as any)?.electronAPI;
    if (!electronAPI?.cliCheckCommand) return false;

    for (const bin of bins) {
        try {
            const result = await electronAPI.cliCheckCommand(bin);
            if (!result.exists) return false;
        } catch {
            return false;
        }
    }
    return true;
}

/**
 * Build the skill instruction prompt to inject into the system prompt.
 * Only includes eligible skills whose required binaries are available.
 */
export async function buildSkillPromptInjection(
    skillDirs: string[] = []
): Promise<string> {
    // Return cached version if available
    if (skillPromptCache) return skillPromptCache;

    // Default skill directories
    const defaultDirs = [
        '~/.omniclaw/skills',
    ];
    const allDirs = [...defaultDirs, ...skillDirs];

    // Load skills from all directories
    const allSkills: SkillPromptEntry[] = [];
    for (const dir of allDirs) {
        const skills = await loadSkillPrompts(dir);
        allSkills.push(...skills);
    }

    if (allSkills.length === 0) {
        return '';
    }

    // Filter eligible skills
    const eligible: SkillPromptEntry[] = [];
    for (const skill of allSkills) {
        if (!isSkillEligible(skill)) continue;

        // Check binaries (but don't block — just note availability)
        let binsAvailable = true;
        if (skill.requiresBins && skill.requiresBins.length > 0) {
            binsAvailable = await checkBinaries(skill.requiresBins);
        }

        if (binsAvailable) {
            eligible.push(skill);
        }
    }

    if (eligible.length === 0) {
        return '';
    }

    // Build the prompt injection
    let prompt = '\n\n## Installed Skills\n\n';
    prompt += 'You have access to the following skills. Each skill provides instructions for using specific CLI tools. ';
    prompt += 'Use the `shellExec` tool to execute the commands described in each skill.\n\n';

    for (const skill of eligible) {
        const emoji = skill.emoji || '🔧';
        prompt += `### ${emoji} ${skill.name}\n`;
        prompt += `${skill.description}\n\n`;

        // Include the full instruction body (truncated if very long)
        const maxBodyLength = 3000;
        const body = skill.body.length > maxBodyLength
            ? skill.body.slice(0, maxBodyLength) + '\n...(truncated)'
            : skill.body;
        prompt += body + '\n\n---\n\n';
    }

    skillPromptCache = prompt;
    return prompt;
}

/**
 * Invalidate the cached skill prompt (call when skills are reloaded)
 */
export function invalidateSkillPromptCache(): void {
    skillPromptCache = null;
    loadedSkillPrompts.clear();
}

/**
 * Get list of currently loaded skill prompts
 */
export function getLoadedSkillPrompts(): SkillPromptEntry[] {
    return Array.from(loadedSkillPrompts.values());
}
