/**
 * Omniclaw Browser Control
 * Chrome DevTools Protocol integration for browser automation
 */

export * from './types.ts';
export * from './controller.ts';

/**
 * Create browser tool executor for use with agent
 */
export function createBrowserTool(controller: any) {
  return async function executeBrowserTool(action: string, params: any) {
    return controller.executeCommand({ action, params });
  };
}
