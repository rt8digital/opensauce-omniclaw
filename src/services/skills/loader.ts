/**
 * Omniclaw Skill Loader
 * Parses SKILL.md files and loads skill manifests
 */

import type { SkillManifest, SkillToolDefinition, SkillLoadError } from './types.ts';

/**
 * Parse YAML frontmatter from markdown content
 */
function parseFrontmatter(content: string): { data: Record<string, any>; body: string } {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);

  if (!match) {
    throw new Error('Invalid SKILL.md format: missing YAML frontmatter (--- delimiters)');
  }

  const yamlContent = match[1];
  const body = match[2];

  // Simple YAML parser (for production, use js-yaml)
  const data: Record<string, any> = {};
  const lines = yamlContent.split('\n');
  let currentKey: string | null = null;
  let currentArray: any[] | null = null;
  let currentObject: Record<string, any> | null = null;

  for (const line of lines) {
    // Skip empty lines and comments
    if (!line.trim() || line.trim().startsWith('#')) continue;

    // Check for array item
    const arrayMatch = line.match(/^\s+-\s*(.+)$/);
    if (arrayMatch && currentKey && currentArray) {
      const value = arrayMatch[1].trim();
      // Check if it's a nested object
      if (value.includes(':')) {
        const [key, val] = value.split(':').map(s => s.trim());
        currentArray.push({ [key]: parseValue(val) });
      } else {
        currentArray.push(parseValue(value));
      }
      continue;
    }

    // Check for key-value pair
    const kvMatch = line.match(/^(\w+):\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1];
      const value = kvMatch[2].trim();

      if (value === '') {
        // Start of array or nested object
        currentKey = key;
        currentArray = [];
        data[key] = currentArray;
      } else {
        data[key] = parseValue(value);
        currentKey = null;
        currentArray = null;
      }
    }
  }

  return { data, body };
}

/**
 * Parse YAML value to appropriate type
 */
function parseValue(value: string): any {
  // Remove quotes
  if ((value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }

  // Boolean
  if (value === 'true') return true;
  if (value === 'false') return false;

  // Number
  const num = Number(value);
  if (!isNaN(num)) return num;

  // Null
  if (value === 'null' || value === '~') return null;

  // String
  return value;
}

/**
 * Validate skill manifest
 */
function validateManifest(manifest: Partial<SkillManifest>): asserts manifest is SkillManifest {
  const errors: string[] = [];

  // Required fields
  if (!manifest.name) errors.push('Missing required field: name');
  // version, author, tools are optional to support OpenClaw skills
  if (!manifest.description) errors.push('Missing required field: description');

  // Validate name format
  if (manifest.name && !/^[a-z][a-z0-9-]*$/.test(manifest.name)) {
    errors.push('Invalid name format: must be lowercase alphanumeric with hyphens');
  }

  // Validate version format
  if (manifest.version && !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
    errors.push('Invalid version format: must be semver (e.g., 1.0.0)');
  }

  // Validate tools
  if (manifest.tools) {
    manifest.tools.forEach((tool, index) => {
      if (!tool.name) errors.push(`Tool ${index}: missing name`);
      if (!tool.description) errors.push(`Tool ${index}: missing description`);
      if (!tool.parameters) errors.push(`Tool ${index}: missing parameters`);
    });
  }

  // Validate constraints
  if (manifest.constraints) {
    if (manifest.constraints.maxExecutionsPerMinute &&
      (manifest.constraints.maxExecutionsPerMinute < 1 ||
        manifest.constraints.maxExecutionsPerMinute > 1000)) {
      errors.push('maxExecutionsPerMinute must be between 1 and 1000');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid skill manifest:\n${errors.join('\n')}`);
  }
}

/**
 * Parse SKILL.md content into manifest
 */
export function parseSkillMarkdown(content: string): {
  manifest: SkillManifest;
  body: string;
} {
  const { data, body } = parseFrontmatter(content);

  const manifest: SkillManifest = {
    name: data.name,
    version: data.version,
    description: data.description,
    author: data.author,
    tools: data.tools || [],
    triggers: data.triggers,
    constraints: data.constraints,
    dependencies: data.dependencies,
    tags: data.tags,
    category: data.category,
    homepage: data.homepage,
    license: data.license,
    metadata: data.metadata,
  };

  validateManifest(manifest);

  return { manifest, body };
}

/**
 * Load skill from SKILL.md file content
 */
export async function loadSkillFromMarkdown(
  content: string,
  skillPath: string
): Promise<{ manifest: SkillManifest; error?: SkillLoadError }> {
  try {
    const { manifest } = parseSkillMarkdown(content);
    return { manifest };
  } catch (error: any) {
    return {
      manifest: {} as SkillManifest,
      error: {
        skillPath,
        error: error.message,
        details: error,
      },
    };
  }
}

/**
 * Convert skill tool definition to provider-compatible format
 */
export function skillToolToProviderFormat(
  tool: SkillToolDefinition,
  provider: 'google' | 'openai' | 'anthropic' | 'openrouter' | 'alibaba'
): any {
  const convertType = (type: string) => {
    const typeMap: Record<string, string> = {
      'string': 'string',
      'number': 'number',
      'integer': 'integer',
      'boolean': 'boolean',
      'array': 'array',
      'object': 'object',
    };
    return typeMap[type] || 'string';
  };

  const convertProperties = (properties: Record<string, any>) => {
    const converted: Record<string, any> = {};
    for (const [key, value] of Object.entries(properties)) {
      converted[key] = {
        type: convertType(value.type),
        description: value.description,
      };
      if (value.enum) {
        converted[key].enum = value.enum;
      }
      if (value.items) {
        converted[key].items = convertProperties({ item: value.items }).item;
      }
    }
    return converted;
  };

  if (provider === 'google') {
    return {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'OBJECT',
        properties: convertProperties(tool.parameters.properties),
        required: tool.parameters.required || [],
      },
    };
  }

  // OpenAI, Anthropic, OpenRouter, Alibaba format
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: 'object',
        properties: convertProperties(tool.parameters.properties),
        required: tool.parameters.required || [],
      },
    },
  };
}
