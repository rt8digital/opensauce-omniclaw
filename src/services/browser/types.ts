/**
 * Omniclaw Browser Control (CDP) Types
 * Chrome DevTools Protocol integration for browser automation
 */

export interface BrowserConfig {
  enabled: boolean;
  headless: boolean;
  executablePath?: string;
  userDataDir?: string;
  cdpPort: number;
  defaultProfile: string;
  profiles: Record<string, BrowserProfile>;
  remoteCdpTimeoutMs: number;
  evaluateEnabled: boolean;
}

export interface BrowserProfile {
  cdpPort: number;
  cdpUrl?: string;
  color?: string;
  name?: string;
}

export interface BrowserState {
  running: boolean;
  profile: string | null;
  currentUrl: string;
  tabs: BrowserTab[];
  lastActivity: number;
}

export interface BrowserTab {
  index: number;
  id: string;
  targetId: string;
  url: string;
  title: string;
  favicon?: string;
}

export interface BrowserSnapshot {
  url: string;
  title: string;
  timestamp: number;
  elements: SnapshotElement[];
  screenshot?: string;
}

export interface SnapshotElement {
  ref: string;
  tag: string;
  id?: string;
  className?: string;
  text?: string;
  attributes: Record<string, string>;
  bounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  children?: SnapshotElement[];
}

export interface BrowserConsoleMessage {
  type: 'log' | 'warning' | 'error' | 'info' | 'debug';
  text: string;
  timestamp: number;
  source?: string;
  lineNumber?: number;
}

export interface BrowserNetworkRequest {
  id: string;
  url: string;
  method: string;
  status: number;
  type: string;
  timestamp: number;
  duration?: number;
}

export interface BrowserCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Strict' | 'Lax' | 'None';
}

// Browser commands
export interface BrowserCommand {
  action: BrowserAction;
  params?: Record<string, any>;
}

export type BrowserAction =
  | 'start'
  | 'stop'
  | 'restart'
  | 'navigate'
  | 'tabs'
  | 'tabNew'
  | 'tabSelect'
  | 'tabClose'
  | 'focus'
  | 'close'
  | 'snapshot'
  | 'screenshot'
  | 'click'
  | 'type'
  | 'press'
  | 'hover'
  | 'drag'
  | 'select'
  | 'upload'
  | 'scroll'
  | 'highlight'
  | 'cookies'
  | 'storage'
  | 'wait'
  | 'evaluate'
  | 'console'
  | 'errors'
  | 'trace'
  | 'extract'
  | 'run_script';

// Command-specific params
export interface NavigateParams {
  url: string;
  waitForLoad?: boolean;
}

export interface ClickParams {
  ref: string;
  button?: 'left' | 'right' | 'middle';
  clickCount?: number;
}

export interface TypeParams {
  ref: string;
  text: string;
  delay?: number;
  submit?: boolean;
}

export interface PressParams {
  key: string;
  modifiers?: ('Shift' | 'Control' | 'Alt' | 'Meta')[];
}

export interface WaitParams {
  text?: string;
  url?: string;
  selector?: string;
  load?: 'load' | 'domcontentloaded' | 'networkidle';
  fn?: string;
  timeout?: number;
}

export interface EvaluateParams {
  code: string;
  awaitPromise?: boolean;
}

export interface ScreenshotParams {
  fullPage?: boolean;
  ref?: string;
  format?: 'png' | 'jpeg';
  quality?: number;
}

export interface SnapshotParams {
  interactive?: boolean;
  efficient?: boolean;
  verbose?: boolean;
}

export interface CookieParams {
  domain?: string;
  name?: string;
  value?: string;
}

export interface StorageParams {
  key?: string;
  value?: string;
}

// Browser events
export interface BrowserEvent {
  type: BrowserEventType;
  payload: any;
  timestamp: number;
}

export type BrowserEventType =
  | 'navigation'
  | 'load'
  | 'console'
  | 'error'
  | 'request'
  | 'response'
  | 'dialog'
  | 'download'
  | 'tabChanged';

export interface NavigationEvent {
  url: string;
  title: string;
  navigationType: 'navigate' | 'reload' | 'back_forward' | 'replace';
}

export interface DialogEvent {
  type: 'alert' | 'confirm' | 'prompt' | 'beforeunload';
  message: string;
  defaultValue?: string;
}

// CDP Protocol types
export interface CDPRequest {
  id: number;
  method: string;
  params?: Record<string, any>;
}

export interface CDPResponse {
  id: number;
  result?: any;
  error?: {
    code: number;
    message: string;
  };
}

export interface CDPNotification {
  method: string;
  params: any;
}

// Browser tool result
export interface BrowserToolResult {
  success: boolean;
  result: any;
  error?: string;
  screenshot?: string;
  snapshot?: BrowserSnapshot;
}
