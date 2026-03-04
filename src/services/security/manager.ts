/**
 * Omniclaw Security Model
 * Sandboxing, pairing, allowlists, and security auditing
 */

export interface SecurityConfig {
  // DM Policy
  dmPolicy: DMPolicy;

  // Access Control
  allowFrom: string[];
  denyFrom: string[];

  // Tool Security
  toolAllowlist: string[];
  toolDenylist: string[];

  // Sandbox Config
  sandbox: SandboxConfig;

  // Browser Security
  browser: BrowserSecurityConfig;

  // File System Security
  filesystem: FileSystemSecurityConfig;

  // Network Security
  network: NetworkSecurityConfig;

  // Audit Config
  audit: AuditConfig;
}

export interface DMPolicy {
  mode: 'open' | 'pairing' | 'closed';
  requireApproval: boolean;
  allowUnknown: boolean;
  pairingCodeLength: number;
  pairingCodeExpiry: number;
}

export interface SandboxConfig {
  enabled: boolean;
  mode: 'none' | 'non-main' | 'all';
  dockerImage?: string;
  resourceLimits: ResourceLimits;
  allowedTools: string[];
  deniedTools: string[];
}

export interface ResourceLimits {
  maxCpu: number;
  maxMemory: string;
  maxDisk: string;
  maxNetworkRequests: number;
  maxExecutionTime: number;
}

export interface BrowserSecurityConfig {
  allowedDomains: string[];
  deniedDomains: string[];
  blockDownloads: boolean;
  blockPopups: boolean;
  disableJavaScript: boolean;
  sandboxMode: boolean;
}

export interface FileSystemSecurityConfig {
  allowedDirectories: string[];
  deniedDirectories: string[];
  allowedExtensions: string[];
  deniedExtensions: string[];
  maxFileSize: number;
  requirePermission: boolean;
}

export interface NetworkSecurityConfig {
  allowedHosts: string[];
  deniedHosts: string[];
  allowedPorts: number[];
  requireHTTPS: boolean;
  blockInternalNetwork: boolean;
}

export interface AuditConfig {
  enabled: boolean;
  logLevel: 'none' | 'error' | 'warn' | 'info' | 'debug';
  logFile?: string;
  retentionDays: number;
  sensitiveDataMasking: boolean;
}

export interface SecurityAuditResult {
  passed: boolean;
  timestamp: number;
  checks: SecurityCheck[];
  warnings: SecurityWarning[];
  errors: SecurityError[];
  recommendations: string[];
}

export interface SecurityCheck {
  id: string;
  name: string;
  description: string;
  passed: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details?: any;
}

export interface SecurityWarning {
  code: string;
  message: string;
  recommendation: string;
  severity: 'low' | 'medium' | 'high';
}

export interface SecurityError {
  code: string;
  message: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  remediation?: string;
}

export interface PairingRequest {
  id: string;
  channelId: string;
  peerId: string;
  code: string;
  createdAt: number;
  expiresAt: number;
  approved: boolean;
  approvedAt?: number;
}

export interface PermissionRequest {
  id: string;
  sessionId: string;
  action: string;
  tool: string;
  params: any;
  reason: string;
  createdAt: number;
  granted: boolean;
  grantedAt?: number;
}

export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  dmPolicy: {
    mode: 'pairing',
    requireApproval: true,
    allowUnknown: false,
    pairingCodeLength: 6,
    pairingCodeExpiry: 5 * 60 * 1000, // 5 minutes
  },
  allowFrom: [],
  denyFrom: [],
  toolAllowlist: ['*'], // Allow all by default
  toolDenylist: [],
  sandbox: {
    enabled: true,
    mode: 'non-main',
    resourceLimits: {
      maxCpu: 50, // 50%
      maxMemory: '512MB',
      maxDisk: '1GB',
      maxNetworkRequests: 100,
      maxExecutionTime: 60000, // 1 minute
    },
    allowedTools: [
      'googleSearch',
      'webBrowser',
      'codeInterpreter',
      'fileOperation',
      'read',
      'write',
      'edit',
    ],
    deniedTools: [
      'browser',
      'canvas',
      'nodes',
      'cron',
      'gateway',
    ],
  },
  browser: {
    allowedDomains: ['*'],
    deniedDomains: [],
    blockDownloads: true,
    blockPopups: true,
    disableJavaScript: false,
    sandboxMode: false,
  },
  filesystem: {
    allowedDirectories: [],
    deniedDirectories: [
      '/system', '/etc', '/proc',
      // Protect development folders
      'e:/Code/Code/omniclaw',
      'E:/Code/Code/omniclaw',
      'e:\\Code\\Code\\omniclaw',
      'E:\\Code\\Code\\omniclaw',
      // Common project paths
      '/omniclaw',
      'omniclaw',
    ],
    allowedExtensions: ['*'],
    deniedExtensions: ['.exe', '.bat', '.sh', '.cmd'],
    maxFileSize: 10 * 1024 * 1024, // 10MB
    requirePermission: true,
  },
  network: {
    allowedHosts: ['*'],
    deniedHosts: [],
    allowedPorts: [80, 443],
    requireHTTPS: false,
    blockInternalNetwork: true,
  },
  audit: {
    enabled: true,
    logLevel: 'info',
    retentionDays: 30,
    sensitiveDataMasking: true,
  },
};

export class SecurityManager {
  private config: SecurityConfig;
  private pairingRequests: Map<string, PairingRequest> = new Map();
  private permissionRequests: Map<string, PermissionRequest> = new Map();
  private auditLog: any[] = [];

  constructor(config: Partial<SecurityConfig> = {}) {
    this.config = { ...DEFAULT_SECURITY_CONFIG, ...config };
  }

  /**
   * Check if peer is allowed
   */
  isPeerAllowed(peerId: string): boolean {
    // Check deny list first
    if (this.config.denyFrom.includes(peerId) || this.config.denyFrom.includes('*')) {
      return false;
    }

    // Check allow list
    if (this.config.allowFrom.includes('*') || this.config.allowFrom.includes(peerId)) {
      return true;
    }

    // Check DM policy
    switch (this.config.dmPolicy.mode) {
      case 'open':
        return true;
      case 'closed':
        return false;
      case 'pairing':
        // Check if peer is paired
        return this.isPeerPaired(peerId);
    }
  }

  /**
   * Check if peer is paired
   */
  isPeerPaired(peerId: string): boolean {
    // In production, check persistent storage
    // For now, check active pairing requests
    for (const request of this.pairingRequests.values()) {
      if (request.peerId === peerId && request.approved) {
        return true;
      }
    }
    return false;
  }

  /**
   * Generate pairing code
   */
  generatePairingCode(channelId: string, peerId: string): PairingRequest {
    const code = this.generateCode(this.config.dmPolicy.pairingCodeLength);
    const now = Date.now();

    const request: PairingRequest = {
      id: this.generateId(),
      channelId,
      peerId,
      code,
      createdAt: now,
      expiresAt: now + this.config.dmPolicy.pairingCodeExpiry,
      approved: false,
    };

    this.pairingRequests.set(request.id, request);

    // Clean up expired requests
    this.cleanupPairingRequests();

    return request;
  }

  /**
   * Approve pairing request
   */
  approvePairing(code: string): boolean {
    const request = Array.from(this.pairingRequests.values()).find(
      r => r.code === code && !r.approved && r.expiresAt > Date.now()
    );

    if (!request) {
      return false;
    }

    request.approved = true;
    request.approvedAt = Date.now();

    this.logAudit('pairing:approved', { peerId: request.peerId, channelId: request.channelId });

    return true;
  }

  /**
   * Request permission for action
   */
  requestPermission(sessionId: string, action: string, tool: string, params: any, reason: string): PermissionRequest {
    const request: PermissionRequest = {
      id: this.generateId(),
      sessionId,
      action,
      tool,
      params,
      reason,
      createdAt: Date.now(),
      granted: false,
    };

    this.permissionRequests.set(request.id, request);

    this.logAudit('permission:requested', request);

    return request;
  }

  /**
   * Grant permission
   */
  grantPermission(requestId: string): boolean {
    const request = this.permissionRequests.get(requestId);
    if (!request) return false;

    request.granted = true;
    request.grantedAt = Date.now();

    this.logAudit('permission:granted', request);

    return true;
  }

  /**
   * Check if tool is allowed
   */
  isToolAllowed(toolName: string, sessionMode?: string): boolean {
    // Check deny list
    if (this.config.toolDenylist.includes(toolName) || this.config.toolDenylist.includes('*')) {
      return false;
    }

    // Check allow list
    if (this.config.toolAllowlist.includes('*')) {
      return true;
    }

    if (!this.config.toolAllowlist.includes(toolName)) {
      return false;
    }

    // Check sandbox restrictions
    if (this.config.sandbox.enabled && sessionMode && this.isSandboxed(sessionMode)) {
      if (this.config.sandbox.deniedTools.includes(toolName)) {
        return false;
      }
      if (!this.config.sandbox.allowedTools.includes(toolName) &&
        !this.config.sandbox.allowedTools.includes('*')) {
        return false;
      }
    }

    return true;
  }

  /**
   * Check if domain is allowed
   */
  isDomainAllowed(domain: string): boolean {
    // Check denied domains
    for (const denied of this.config.browser.deniedDomains) {
      if (this.matchesDomain(domain, denied)) {
        return false;
      }
    }

    // Check allowed domains
    if (this.config.browser.allowedDomains.includes('*')) {
      return true;
    }

    for (const allowed of this.config.browser.allowedDomains) {
      if (this.matchesDomain(domain, allowed)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Check if file path is allowed
   */
  isFilePathAllowed(path: string): { allowed: boolean; reason?: string } {
    // Check denied directories
    for (const denied of this.config.filesystem.deniedDirectories) {
      if (path.startsWith(denied)) {
        return { allowed: false, reason: `Path is in denied directory: ${denied}` };
      }
    }

    // Check allowed directories
    if (this.config.filesystem.allowedDirectories.length > 0) {
      let inAllowedDir = false;
      for (const allowed of this.config.filesystem.allowedDirectories) {
        if (path.startsWith(allowed)) {
          inAllowedDir = true;
          break;
        }
      }
      if (!inAllowedDir) {
        return { allowed: false, reason: 'Path is not in allowed directories' };
      }
    }

    // Check file extension
    const ext = path.slice(path.lastIndexOf('.')).toLowerCase();
    if (this.config.filesystem.deniedExtensions.includes(ext)) {
      return { allowed: false, reason: `File extension not allowed: ${ext}` };
    }

    if (!this.config.filesystem.allowedExtensions.includes('*') &&
      !this.config.filesystem.allowedExtensions.includes(ext)) {
      return { allowed: false, reason: `File extension not in allow list: ${ext}` };
    }

    return { allowed: true };
  }

  /**
   * Run security audit
   */
  async runAudit(): Promise<SecurityAuditResult> {
    const checks: SecurityCheck[] = [];
    const warnings: SecurityWarning[] = [];
    const errors: SecurityError[] = [];
    const recommendations: string[] = [];

    // Check 1: DM Policy
    checks.push({
      id: 'dm-policy',
      name: 'DM Policy Check',
      description: 'Verify DM policy is properly configured',
      passed: this.config.dmPolicy.mode !== 'open' || this.config.dmPolicy.allowUnknown === false,
      severity: 'high',
      details: { mode: this.config.dmPolicy.mode, allowUnknown: this.config.dmPolicy.allowUnknown },
    });

    if (this.config.dmPolicy.mode === 'open' && this.config.dmPolicy.allowUnknown) {
      warnings.push({
        code: 'DM-001',
        message: 'DM policy allows unknown senders',
        recommendation: 'Set dmPolicy.mode to "pairing" or set allowUnknown to false',
        severity: 'high',
      });
    }

    // Check 2: Tool Allowlist
    checks.push({
      id: 'tool-allowlist',
      name: 'Tool Allowlist Check',
      description: 'Verify tool allowlist is properly configured',
      passed: !this.config.toolAllowlist.includes('*') || this.config.sandbox.enabled,
      severity: 'medium',
    });

    if (this.config.toolAllowlist.includes('*') && !this.config.sandbox.enabled) {
      warnings.push({
        code: 'TL-001',
        message: 'All tools allowed without sandbox',
        recommendation: 'Enable sandbox mode or restrict tool allowlist',
        severity: 'medium',
      });
    }

    // Check 3: Sandbox Mode
    checks.push({
      id: 'sandbox-mode',
      name: 'Sandbox Mode Check',
      description: 'Verify sandbox is enabled for non-main sessions',
      passed: this.config.sandbox.enabled && this.config.sandbox.mode === 'non-main',
      severity: 'high',
    });

    if (!this.config.sandbox.enabled) {
      errors.push({
        code: 'SB-001',
        message: 'Sandbox mode is disabled',
        severity: 'critical',
        remediation: 'Enable sandbox mode: config.sandbox.enabled = true',
      });
      recommendations.push('Enable sandbox mode for non-main sessions to isolate untrusted operations');
    }

    // Check 4: Browser Security
    checks.push({
      id: 'browser-security',
      name: 'Browser Security Check',
      description: 'Verify browser security settings',
      passed: this.config.browser.allowedDomains.includes('*') === false ||
        this.config.browser.sandboxMode === true,
      severity: 'medium',
    });

    if (this.config.browser.allowedDomains.includes('*')) {
      warnings.push({
        code: 'BR-001',
        message: 'Browser allows all domains',
        recommendation: 'Restrict allowedDomains to specific trusted domains',
        severity: 'medium',
      });
    }

    // Check 5: File System Security
    checks.push({
      id: 'filesystem-security',
      name: 'File System Security Check',
      description: 'Verify file system access is restricted',
      passed: this.config.filesystem.allowedDirectories.length > 0 ||
        this.config.filesystem.requirePermission === true,
      severity: 'high',
    });

    if (this.config.filesystem.allowedDirectories.length === 0) {
      warnings.push({
        code: 'FS-001',
        message: 'No allowed directories configured',
        recommendation: 'Configure allowedDirectories to restrict file system access',
        severity: 'high',
      });
    }

    // Check 6: Network Security
    checks.push({
      id: 'network-security',
      name: 'Network Security Check',
      description: 'Verify network access is restricted',
      passed: this.config.network.blockInternalNetwork === true &&
        this.config.network.requireHTTPS === true,
      severity: 'medium',
    });

    if (!this.config.network.blockInternalNetwork) {
      warnings.push({
        code: 'NW-001',
        message: 'Internal network access not blocked',
        recommendation: 'Enable blockInternalNetwork to prevent SSRF attacks',
        severity: 'medium',
      });
    }

    // Check 7: Audit Logging
    checks.push({
      id: 'audit-logging',
      name: 'Audit Logging Check',
      description: 'Verify audit logging is enabled',
      passed: this.config.audit.enabled === true,
      severity: 'low',
    });

    if (!this.config.audit.enabled) {
      recommendations.push('Enable audit logging for security monitoring');
    }

    const passed = errors.length === 0;

    return {
      passed,
      timestamp: Date.now(),
      checks,
      warnings,
      errors,
      recommendations,
    };
  }

  /**
   * Log audit event
   */
  logAudit(event: string, data: any): void {
    if (!this.config.audit.enabled) return;

    const entry = {
      timestamp: Date.now(),
      event,
      data: this.config.audit.sensitiveDataMasking ? this.maskSensitiveData(data) : data,
    };

    this.auditLog.push(entry);

    // Trim old entries
    const cutoff = Date.now() - (this.config.audit.retentionDays * 24 * 60 * 60 * 1000);
    this.auditLog = this.auditLog.filter(entry => entry.timestamp > cutoff);
  }

  /**
   * Get audit log
   */
  getAuditLog(since?: number): any[] {
    if (!since) return [...this.auditLog];
    return this.auditLog.filter(entry => entry.timestamp > since);
  }

  /**
   * Get current config
   */
  getConfig(): SecurityConfig {
    return { ...this.config };
  }

  /**
   * Update config
   */
  updateConfig(updates: Partial<SecurityConfig>): void {
    Object.assign(this.config, updates);
    this.logAudit('config:updated', { updates });
  }

  /**
   * Helper: Check if session mode is sandboxed
   */
  private isSandboxed(sessionMode: string): boolean {
    switch (this.config.sandbox.mode) {
      case 'all':
        return true;
      case 'non-main':
        return sessionMode !== 'main';
      default:
        return false;
    }
  }

  /**
   * Helper: Match domain pattern
   */
  private matchesDomain(domain: string, pattern: string): boolean {
    if (pattern === '*') return true;
    if (pattern.startsWith('*.')) {
      return domain.endsWith(pattern.slice(1));
    }
    return domain === pattern;
  }

  /**
   * Helper: Generate random code
   */
  private generateCode(length: number): string {
    const chars = '0123456789';
    let code = '';
    for (let i = 0; i < length; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  /**
   * Helper: Generate unique ID
   */
  private generateId(): string {
    return Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
  }

  /**
   * Helper: Mask sensitive data
   */
  private maskSensitiveData(data: any): any {
    const sensitive = ['password', 'secret', 'token', 'key', 'credential', 'api_key', 'apikey'];

    if (typeof data !== 'object' || data === null) return data;

    const masked = { ...data };
    for (const key of Object.keys(masked)) {
      if (sensitive.some(s => key.toLowerCase().includes(s))) {
        masked[key] = '[REDACTED]';
      } else if (typeof masked[key] === 'object') {
        masked[key] = this.maskSensitiveData(masked[key]);
      }
    }
    return masked;
  }

  /**
   * Helper: Clean up expired pairing requests
   */
  private cleanupPairingRequests(): void {
    const now = Date.now();
    for (const [id, request] of this.pairingRequests.entries()) {
      if (request.expiresAt < now) {
        this.pairingRequests.delete(id);
      }
    }
  }
}

// Export singleton instance
export const securityManager = new SecurityManager();
