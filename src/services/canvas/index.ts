/**
 * Omniclaw Canvas / A2UI
 * Agent-to-User Interface for visual workspaces
 */

export * from './types.ts';
export * from './host.ts';
export * from './universal-types.ts';
export { MarkdownParser } from './markdown-parser.ts';

/**
 * Create a canvas document from agent response
 */
export function createCanvasContent(
  type: 'dashboard' | 'table' | 'chart' | 'form' | 'timeline' | 'custom',
  components: any[],
  metadata?: any
): any {
  return {
    type,
    components,
    metadata,
  };
}

/**
 * Helper to create common components
 */
export const Components = {
  text: (text: string, props?: any) => ({
    id: `text-${Date.now()}`,
    type: 'text' as const,
    props: { text, ...props },
  }),

  heading: (text: string, level: number = 1, props?: any) => ({
    id: `heading-${Date.now()}`,
    type: 'heading' as const,
    props: { text, level, ...props },
  }),

  stat: (label: string, value: string | number, props?: any) => ({
    id: `stat-${Date.now()}`,
    type: 'stat' as const,
    props: { label, value, ...props },
  }),

  table: (columns: any[], data: any[], props?: any) => ({
    id: `table-${Date.now()}`,
    type: 'table' as const,
    props: { columns, data, ...props },
  }),

  card: (title: string, content: string, props?: any) => ({
    id: `card-${Date.now()}`,
    type: 'card' as const,
    props: { title, content, ...props },
  }),

  button: (text: string, action: string, props?: any) => ({
    id: `button-${Date.now()}`,
    type: 'button' as const,
    props: { text, action, ...props },
  }),

  input: (label: string, props?: any) => ({
    id: `input-${Date.now()}`,
    type: 'input' as const,
    props: { label, ...props },
  }),

  badge: (text: string, variant: 'default' | 'success' | 'warning' | 'error' | 'info' = 'default', props?: any) => ({
    id: `badge-${Date.now()}`,
    type: 'badge' as const,
    props: { text, variant, ...props },
  }),
};
