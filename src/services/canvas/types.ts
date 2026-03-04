/**
 * Omniclaw Canvas / A2UI Types
 * Agent-to-User Interface protocol definitions
 */

export interface CanvasDocument {
  id: string;
  title?: string;
  version: number;
  content: CanvasContent;
  metadata: CanvasMetadata;
  createdAt: number;
  updatedAt: number;
}

export interface CanvasContent {
  type: CanvasContentType;
  components: CanvasComponent[];
  layout?: CanvasLayout;
  style?: CanvasStyle;
}

export type CanvasContentType =
  | 'dashboard'
  | 'table'
  | 'chart'
  | 'form'
  | 'diff'
  | 'timeline'
  | 'kanban'
  | 'document'
  | 'custom';

export interface CanvasComponent {
  id: string;
  type: ComponentType;
  props: Record<string, any>;
  children?: CanvasComponent[];
  style?: CanvasStyle;
  events?: CanvasEvents;
}

export type ComponentType =
  // Layout
  | 'container'
  | 'grid'
  | 'stack'
  | 'divider'
  | 'spacer'

  // Data Display
  | 'text'
  | 'heading'
  | 'paragraph'
  | 'code'
  | 'table'
  | 'list'
  | 'card'
  | 'stat'
  | 'badge'
  | 'avatar'

  // Charts
  | 'lineChart'
  | 'barChart'
  | 'pieChart'
  | 'areaChart'
  | 'scatterChart'

  // Forms
  | 'input'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'radio'
  | 'switch'
  | 'button'
  | 'form'

  // Feedback
  | 'alert'
  | 'progress'
  | 'spinner'
  | 'toast'

  // Legal Specific
  | 'caseTimeline'
  | 'documentViewer'
  | 'clauseList'
  | 'citationList'
  | 'partyList'
  | 'docketEntry'
  | 'redlineViewer'
  | 'markdown'
  | 'spreadsheet'
  | 'slideshow';

export interface CanvasLayout {
  type: 'flex' | 'grid' | 'stack';
  direction?: 'row' | 'column';
  gap?: number;
  padding?: number;
  columns?: number;
}

export interface CanvasStyle {
  width?: string | number;
  height?: string | number;
  minWidth?: string | number;
  minHeight?: string | number;
  maxWidth?: string | number;
  maxHeight?: string | number;
  backgroundColor?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  borderRadius?: number;
  border?: string;
  shadow?: string;
  className?: string;
}

export interface CanvasEvents {
  onClick?: CanvasEventHandler;
  onChange?: CanvasEventHandler;
  onSubmit?: CanvasEventHandler;
  onKeyPress?: CanvasEventHandler;
  custom?: Record<string, CanvasEventHandler>;
}

export interface CanvasEventHandler {
  action: string;
  payload?: Record<string, any>;
}

export interface CanvasMetadata {
  title?: string;
  description?: string;
  tags?: string[];
  author?: string;
  sessionId?: string;
  skillName?: string;
  [key: string]: any;
}

// Legal-specific component props
export interface CaseTimelineProps {
  cases: CaseTimelineEntry[];
  selectedCaseId?: string;
  onCaseSelect?: (caseId: string) => void;
}

export interface CaseTimelineEntry {
  id: string;
  date: string;
  title: string;
  description?: string;
  type: 'filing' | 'hearing' | 'deadline' | 'decision' | 'other';
  caseNumber?: string;
  court?: string;
}

export interface DocumentViewerProps {
  url?: string;
  content?: string;
  type: 'pdf' | 'docx' | 'txt' | 'html';
  title?: string;
  annotations?: DocumentAnnotation[];
}

export interface DocumentAnnotation {
  id: string;
  type: 'highlight' | 'comment' | 'underline' | 'strikethrough';
  position: {
    page?: number;
    x: number;
    y: number;
    width?: number;
    height?: number;
  };
  content?: string;
  color?: string;
}

export interface ClauseListProps {
  clauses: ClauseEntry[];
  onClauseClick?: (clauseId: string) => void;
}

export interface ClauseEntry {
  id: string;
  title: string;
  type: string;
  riskLevel?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'approved' | 'reviewed' | 'flagged' | 'missing';
  text?: string;
  location?: string;
}

export interface CitationListProps {
  citations: CitationEntry[];
  onCitationClick?: (citationId: string) => void;
}

export interface CitationEntry {
  id: string;
  citation: string;
  title?: string;
  court?: string;
  date?: string;
  type: 'case' | 'statute' | 'regulation' | 'secondary';
  relevance?: number;
}

export interface PartyListProps {
  parties: PartyEntry[];
}

export interface PartyEntry {
  id: string;
  name: string;
  type: 'plaintiff' | 'defendant' | 'counsel' | 'judge' | 'other';
  role?: string;
  contact?: {
    email?: string;
    phone?: string;
    address?: string;
  };
}

export interface DocketEntryProps {
  entries: DocketEntry[];
  onEntryClick?: (entryId: string) => void;
}

export interface DocketEntry {
  id: string;
  number: number;
  date: string;
  description: string;
  type: 'filing' | 'order' | 'minute_entry' | 'notice';
  documentId?: string;
  hasAttachments?: boolean;
}

export interface RedlineViewerProps {
  original: string;
  revised: string;
  type: 'text' | 'document';
  viewMode?: 'side-by-side' | 'inline';
}

// Canvas commands (from agent to canvas)
export interface CanvasCommand {
  type: CanvasCommandType;
  payload: any;
  id?: string;
}

export type CanvasCommandType =
  | 'push'
  | 'reset'
  | 'eval'
  | 'snapshot'
  | 'update'
  | 'patch'
  | 'delete'
  | 'focus';

export interface CanvasSnapshot {
  document: CanvasDocument;
  state: CanvasState;
  interactions: CanvasInteraction[];
}

export interface CanvasState {
  focusedComponent?: string;
  selectedItems: string[];
  formData: Record<string, any>;
  scrollPosition?: { x: number; y: number };
}

export interface CanvasInteraction {
  type: string;
  componentId: string;
  timestamp: number;
  payload?: any;
}

// A2UI Protocol messages
export interface A2UIMessage {
  type: 'canvas' | 'canvas-command' | 'canvas-response' | 'canvas-event';
  payload: any;
  sessionId?: string;
  timestamp: number;
}
