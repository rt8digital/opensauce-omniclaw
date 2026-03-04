/**
 * Omniclaw Skills System Types
 */

export interface SkillManifest {
  name: string;
  version?: string;
  description: string;
  author?: string;
  tools?: SkillToolDefinition[];
  triggers?: SkillTrigger[];
  constraints?: SkillConstraints;
  dependencies?: SkillDependencies;
  tags?: string[];
  category?: string;
  homepage?: string;
  license?: string;
  metadata?: any;
}

export interface SkillToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, ToolParameter>;
    required?: string[];
  };
}

export interface ToolParameter {
  type: string;
  description?: string;
  enum?: string[];
  items?: ToolParameter;
}

export interface SkillTrigger {
  pattern?: string;
  keyword?: string;
  intent?: string;
  description?: string;
}

export interface SkillConstraints {
  sandbox?: boolean;
  requirePermission?: boolean;
  maxExecutionsPerMinute?: number;
  allowedDomains?: string[];
  allowedFileExtensions?: string[];
  requiresCredentials?: string[];
  allowedApplications?: string[];
}

export interface SkillDependencies {
  npm?: string[];
  env?: string[];
}

export interface LoadedSkill {
  manifest: SkillManifest;
  path: string;
  tools: Map<string, SkillTool>;
  enabled: boolean;
  loadedAt: number;
}

export interface SkillTool {
  name: string;
  definition: SkillToolDefinition;
  handler: (args: any) => Promise<SkillToolResult>;
}

export interface SkillToolResult {
  success: boolean;
  result: any;
  error?: string;
}

export interface SkillRegistry {
  skills: Map<string, LoadedSkill>;
  tools: Map<string, { skillName: string; tool: SkillTool }>;
}

export interface SkillLoadError {
  skillPath: string;
  error: string;
  details?: any;
}

export interface SkillEvent {
  type: 'skill:loaded' | 'skill:unloaded' | 'skill:error' | 'skill:reloaded' | 'tool:permission_request';
  skillName: string;
  timestamp: number;
  error?: SkillLoadError;
  toolName?: string;
  permissionRequest?: SkillPermissionRequest;
}

export interface SkillPermissionRequest {
  toolName: string;
  skillName: string;
  description: string;
  args: any;
  resolve: (approved: boolean) => void;
}

export interface SkillListener {
  (event: SkillEvent): void;
}
