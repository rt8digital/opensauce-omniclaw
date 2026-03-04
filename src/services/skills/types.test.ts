import { describe, it, expect } from 'vitest';
import {
    ToolParameter,
    ToolResult,
    SkillManifest,
    validateSkillManifest
} from './types.ts';

describe('Skill Types', () => {
    describe('ToolParameter', () => {
        it('should validate required parameter', () => {
            const param: ToolParameter = {
                name: 'query',
                type: 'string',
                description: 'Search query',
                required: true
            };

            expect(param.name).toBe('query');
            expect(param.required).toBe(true);
            expect(param.type).toBe('string');
        });

        it('should allow optional parameter', () => {
            const param: ToolParameter = {
                name: 'limit',
                type: 'number',
                description: 'Result limit',
                required: false,
                default: 10
            };

            expect(param.required).toBe(false);
            expect(param.default).toBe(10);
        });
    });

    describe('ToolResult', () => {
        it('should handle successful result', () => {
            const result: ToolResult = {
                success: true,
                data: { items: [] },
                metadata: {
                    executionTime: 100,
                    timestamp: new Date().toISOString()
                }
            };

            expect(result.success).toBe(true);
            expect(result.data).toBeDefined();
            expect(result.metadata?.executionTime).toBe(100);
        });

        it('should handle error result', () => {
            const result: ToolResult = {
                success: false,
                error: 'Invalid parameter',
                errorCode: 'VALIDATION_ERROR'
            };

            expect(result.success).toBe(false);
            expect(result.error).toBe('Invalid parameter');
            expect(result.errorCode).toBe('VALIDATION_ERROR');
        });
    });

    describe('SkillManifest', () => {
        it('should validate complete manifest', () => {
            const manifest: SkillManifest = {
                name: 'test-skill',
                version: '1.0.0',
                description: 'Test skill',
                author: 'Test Author',
                tools: [
                    {
                        name: 'testTool',
                        description: 'Test tool',
                        parameters: [
                            { name: 'input', type: 'string', description: 'Input', required: true }
                        ]
                    }
                ]
            };

            expect(manifest.name).toBe('test-skill');
            expect(manifest.tools).toHaveLength(1);
            expect(manifest.tools[0].name).toBe('testTool');
        });
    });

    describe('validateSkillManifest', () => {
        it('should return true for valid manifest', () => {
            const manifest: SkillManifest = {
                name: 'valid-skill',
                version: '1.0.0',
                description: 'Valid skill',
                tools: []
            };

            expect(validateSkillManifest(manifest)).toBe(true);
        });

        it('should return false for manifest without name', () => {
            const manifest = {
                version: '1.0.0',
                description: 'Invalid skill',
                tools: []
            } as SkillManifest;

            expect(validateSkillManifest(manifest)).toBe(false);
        });

        it('should return false for manifest without version', () => {
            const manifest = {
                name: 'invalid-skill',
                description: 'Invalid skill',
                tools: []
            } as SkillManifest;

            expect(validateSkillManifest(manifest)).toBe(false);
        });
    });
});
