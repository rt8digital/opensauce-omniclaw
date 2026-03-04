/**
 * Omniclaw Canvas Host
 * Renders A2UI canvas documents and handles interactions
 */

import {
  CanvasDocument,
  CanvasContent,
  CanvasComponent,
  CanvasCommand,
  CanvasSnapshot,
  CanvasState,
  CanvasInteraction,
  A2UIMessage,
} from './types.ts';

export interface CanvasHostConfig {
  containerId: string;
  gatewayUrl?: string;
  sessionId?: string;
  theme?: 'light' | 'dark' | 'auto';
}

export class CanvasHost {
  private config: CanvasHostConfig;
  private document: CanvasDocument | null = null;
  private state: CanvasState = {
    selectedItems: [],
    formData: {},
  };
  private interactions: CanvasInteraction[] = [];
  private listeners: Set<(message: A2UIMessage) => void> = new Set();
  private container: HTMLElement | null = null;

  constructor(config: CanvasHostConfig) {
    this.config = config;
  }

  /**
   * Initialize the canvas host
   */
  async initialize(): Promise<void> {
    this.container = document.getElementById(this.config.containerId);

    if (!this.container) {
      throw new Error(`Canvas container not found: ${this.config.containerId}`);
    }

    console.log('[CanvasHost] Initialized with container:', this.config.containerId);
  }

  /**
   * Push new canvas content
   */
  push(content: CanvasContent): void {
    const now = Date.now();

    if (!this.document) {
      // Create new document
      this.document = {
        id: this.generateId(),
        version: 1,
        content,
        metadata: {
          sessionId: this.config.sessionId,
        },
        createdAt: now,
        updatedAt: now,
      };
    } else {
      // Update existing document
      this.document.version++;
      this.document.content = content;
      this.document.updatedAt = now;
    }

    this.render();
    this.notifyListeners({
      type: 'canvas',
      payload: { action: 'push', document: this.document },
      sessionId: this.config.sessionId,
      timestamp: now,
    });
  }

  /**
   * Apply a patch to a specific component
   */
  async patch(componentId: string, patch: any): Promise<void> {
    if (!this.document) return;

    const component = this.findComponent(this.document.content.components, componentId);
    if (!component) {
      console.warn(`[CanvasHost] Component not found for patch: ${componentId}`);
      return;
    }

    // Merge patch into props
    component.props = { ...component.props, ...patch };

    // Increment version
    this.document.version++;
    this.document.updatedAt = Date.now();

    this.render();
    this.notifyListeners({
      type: 'canvas',
      payload: { action: 'update', document: this.document },
      sessionId: this.config.sessionId,
      timestamp: this.document.updatedAt,
    });
  }

  /**
   * Find a component by ID recursively
   */
  private findComponent(components: CanvasComponent[], id: string): CanvasComponent | null {
    for (const comp of components) {
      if (comp.id === id) return comp;
      if (comp.children) {
        const found = this.findComponent(comp.children, id);
        if (found) return found;
      }
    }
    return null;
  }

  /**
   * Reset canvas
   */
  reset(): void {
    this.document = null;
    this.state = {
      selectedItems: [],
      formData: {},
    };
    this.interactions = [];

    if (this.container) {
      this.container.innerHTML = '';
    }

    this.notifyListeners({
      type: 'canvas-command',
      payload: { action: 'reset' },
      sessionId: this.config.sessionId,
      timestamp: Date.now(),
    });
  }

  /**
   * Update canvas component
   */
  update(componentId: string, props: Record<string, any>): void {
    if (!this.document) return;

    const component = this.findComponent(this.document.content.components, componentId);
    if (component) {
      component.props = { ...component.props, ...props };
      this.document.updatedAt = Date.now();
      this.render();
    }
  }

  /**
   * Execute JavaScript in canvas context
   */
  eval(code: string): any {
    try {
      // Safe evaluation context
      const context = {
        document: this.document,
        state: this.state,
        interactions: this.interactions,
      };

      // eslint-disable-next-line no-new-func
      const fn = new Function('context', `with(context) { ${code} }`);
      return fn(context);
    } catch (error: any) {
      console.error('[CanvasHost] Eval error:', error);
      throw error;
    }
  }

  /**
   * Get canvas snapshot
   */
  snapshot(): CanvasSnapshot {
    return {
      document: this.document!,
      state: { ...this.state },
      interactions: [...this.interactions],
    };
  }

  /**
   * Handle component interaction
   */
  handleInteraction(componentId: string, eventType: string, payload?: any): void {
    const interaction: CanvasInteraction = {
      type: eventType,
      componentId,
      timestamp: Date.now(),
      payload,
    };

    this.interactions.push(interaction);

    // Update state based on interaction
    if (eventType === 'change') {
      this.state.formData[componentId] = payload;
    } else if (eventType === 'click') {
      if (payload?.selectable) {
        if (this.state.selectedItems.includes(componentId)) {
          this.state.selectedItems = this.state.selectedItems.filter(id => id !== componentId);
        } else {
          this.state.selectedItems.push(componentId);
        }
      }
    }

    // Notify listeners
    this.notifyListeners({
      type: 'canvas-event',
      payload: { interaction, state: this.state },
      sessionId: this.config.sessionId,
      timestamp: interaction.timestamp,
    });
  }

  /**
   * Subscribe to canvas events
   */
  subscribe(listener: (message: A2UIMessage) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Render the canvas
   */
  private render(): void {
    if (!this.container || !this.document) return;

    this.container.innerHTML = '';
    this.container.className = 'canvas-host';

    // Apply theme
    if (this.config.theme === 'dark') {
      this.container.classList.add('canvas-theme-dark');
    } else if (this.config.theme === 'light') {
      this.container.classList.add('canvas-theme-light');
    }

    // Render content
    const contentEl = this.renderContent(this.document.content);
    this.container.appendChild(contentEl);
  }

  /**
   * Render canvas content
   */
  private renderContent(content: CanvasContent): HTMLElement {
    const container = document.createElement('div');
    container.className = `canvas-content canvas-content--${content.type}`;

    // Apply layout
    if (content.layout) {
      if (content.layout.type === 'flex') {
        container.style.display = 'flex';
        container.style.flexDirection = content.layout.direction || 'row';
        container.style.gap = `${content.layout.gap || 0}px`;
      } else if (content.layout.type === 'grid') {
        container.style.display = 'grid';
        container.style.gridTemplateColumns = `repeat(${content.layout.columns || 1}, 1fr)`;
        container.style.gap = `${content.layout.gap || 0}px`;
      }
    }

    // Apply style
    if (content.style) {
      Object.assign(container.style, this.styleToCSS(content.style));
    }

    // Render components
    for (const component of content.components) {
      container.appendChild(this.renderComponent(component));
    }

    return container;
  }

  /**
   * Render a single component
   */
  private renderComponent(component: CanvasComponent): HTMLElement {
    const el = document.createElement('div');
    el.id = component.id;
    el.className = `canvas-component canvas-component--${component.type}`;

    // Apply style
    if (component.style) {
      Object.assign(el.style, this.styleToCSS(component.style));
    }

    // Render based on type
    switch (component.type) {
      // Layout components
      case 'container':
      case 'grid':
      case 'stack':
        return this.renderContainer(component);

      // Text components
      case 'text':
        el.textContent = component.props.text || '';
        break;

      case 'heading':
        el.innerHTML = `<h${component.props.level || 1} class="text-${component.props.size || 'xl'} font-bold">${component.props.text || ''}</h${component.props.level || 1}>`;
        break;

      case 'paragraph':
        el.innerHTML = `<p class="text-gray-600">${component.props.text || ''}</p>`;
        break;

      // Data display
      case 'table':
        return this.renderTable(component);

      case 'card':
        return this.renderCard(component);

      case 'stat':
        return this.renderStat(component);

      case 'badge':
        return this.renderBadge(component);

      // Charts
      case 'lineChart':
      case 'barChart':
      case 'pieChart':
        return this.renderChart(component);

      // Forms
      case 'input':
        return this.renderInput(component);

      case 'button':
        return this.renderButton(component);

      // Legal specific
      case 'caseTimeline':
        return this.renderCaseTimeline(component);

      case 'clauseList':
        return this.renderClauseList(component);

      case 'citationList':
        return this.renderCitationList(component);

      case 'documentViewer':
        return this.renderDocumentViewer(component);

      case 'redlineViewer':
        return this.renderRedlineViewer(component);
      case 'markdown':
        return this.renderMarkdown(component);
      case 'spreadsheet':
        return this.renderSpreadsheet(component);
      case 'slideshow':
        return this.renderSlideshow(component);

      // Default
      default:
        el.innerHTML = `<div class="p-4 border rounded bg-gray-50">
          <strong>${component.type}</strong>
          <pre class="text-xs mt-2">${JSON.stringify(component.props, null, 2)}</pre>
        </div>`;
    }

    // Attach events
    this.attachEvents(el, component);

    return el;
  }

  /**
   * Render container component
   */
  private renderContainer(component: CanvasComponent): HTMLElement {
    const container = document.createElement('div');
    container.className = `canvas-container canvas-container--${component.type}`;

    if (component.style) {
      Object.assign(container.style, this.styleToCSS(component.style));
    }

    if (component.children) {
      for (const child of component.children) {
        container.appendChild(this.renderComponent(child));
      }
    }

    return container;
  }

  /**
   * Render table component
   */
  private renderTable(component: CanvasComponent): HTMLElement {
    const { columns = [], data = [] } = component.props;

    const table = document.createElement('table');
    table.className = 'w-full text-left border-collapse';

    // Header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.className = 'bg-gray-100 border-b';

    for (const col of columns) {
      const th = document.createElement('th');
      th.className = 'p-3 font-semibold text-sm text-gray-700';
      th.textContent = col.header || col.key;
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    for (const row of data) {
      const tr = document.createElement('tr');
      tr.className = 'border-b hover:bg-gray-50';

      for (const col of columns) {
        const td = document.createElement('td');
        td.className = 'p-3 text-sm';
        td.textContent = row[col.key] || '';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    return table;
  }

  /**
   * Render card component
   */
  private renderCard(component: CanvasComponent): HTMLElement {
    const card = document.createElement('div');
    card.className = 'bg-white rounded-lg shadow-md p-6';

    if (component.style) {
      Object.assign(card.style, this.styleToCSS(component.style));
    }

    const title = component.props.title;
    if (title) {
      const titleEl = document.createElement('h3');
      titleEl.className = 'text-lg font-semibold mb-2';
      titleEl.textContent = title;
      card.appendChild(titleEl);
    }

    const content = component.props.content;
    if (content) {
      const contentEl = document.createElement('p');
      contentEl.className = 'text-gray-600';
      contentEl.textContent = content;
      card.appendChild(contentEl);
    }

    return card;
  }

  /**
   * Render stat component
   */
  private renderStat(component: CanvasComponent): HTMLElement {
    const stat = document.createElement('div');
    stat.className = 'bg-gradient-to-br from-blue-500 to-blue-600 rounded-lg p-6 text-white';

    const label = component.props.label || '';
    const value = component.props.value || '0';

    const labelEl = document.createElement('p');
    labelEl.className = 'text-sm opacity-80';
    labelEl.textContent = label;

    const valueEl = document.createElement('p');
    valueEl.className = 'text-3xl font-bold mt-1';
    valueEl.textContent = String(value);

    stat.appendChild(labelEl);
    stat.appendChild(valueEl);

    return stat;
  }

  /**
   * Render badge component
   */
  private renderBadge(component: CanvasComponent): HTMLElement {
    const badge = document.createElement('span');
    const variant = component.props.variant || 'default';

    const variants: Record<string, string> = {
      default: 'bg-gray-100 text-gray-800',
      success: 'bg-green-100 text-green-800',
      warning: 'bg-yellow-100 text-yellow-800',
      error: 'bg-red-100 text-red-800',
      info: 'bg-blue-100 text-blue-800',
    };

    badge.className = `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${variants[variant]}`;
    badge.textContent = component.props.text || '';

    return badge;
  }

  /**
   * Render chart component
   */
  private renderChart(component: CanvasComponent): HTMLElement {
    const chart = document.createElement('div');
    chart.className = 'w-full h-64 bg-gray-50 rounded-lg flex items-center justify-center';

    const { title, data = [] } = component.props;

    if (title) {
      const titleEl = document.createElement('h4');
      titleEl.className = 'text-sm font-semibold mb-2';
      titleEl.textContent = title;
      chart.appendChild(titleEl);
    }

    const placeholder = document.createElement('p');
    placeholder.className = 'text-gray-500 text-sm';
    placeholder.textContent = `Chart: ${component.type} (${data.length} data points)`;
    chart.appendChild(placeholder);

    // In production, use a charting library like Chart.js or Recharts
    // For now, show placeholder

    return chart;
  }

  /**
   * Render input component
   */
  private renderInput(component: CanvasComponent): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'mb-4';

    const label = component.props.label;
    if (label) {
      const labelEl = document.createElement('label');
      labelEl.className = 'block text-sm font-medium text-gray-700 mb-1';
      labelEl.textContent = label;
      wrapper.appendChild(labelEl);
    }

    const input = document.createElement('input');
    input.type = component.props.type || 'text';
    input.className = 'w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500';
    input.placeholder = component.props.placeholder || '';
    input.value = this.state.formData[component.id] || component.props.defaultValue || '';

    input.onchange = (e) => {
      this.handleInteraction(component.id, 'change', (e.target as HTMLInputElement).value);
    };

    wrapper.appendChild(input);

    return wrapper;
  }

  /**
   * Render button component
   */
  private renderButton(component: CanvasComponent): HTMLElement {
    const button = document.createElement('button');

    const variant = component.props.variant || 'primary';
    const variants: Record<string, string> = {
      primary: 'bg-blue-600 hover:bg-blue-700 text-white',
      secondary: 'bg-gray-200 hover:bg-gray-300 text-gray-800',
      success: 'bg-green-600 hover:bg-green-700 text-white',
      danger: 'bg-red-600 hover:bg-red-700 text-white',
    };

    button.className = `px-4 py-2 rounded-md font-medium transition ${variants[variant]}`;
    button.textContent = component.props.text || component.props.label || 'Button';
    button.disabled = component.props.disabled || false;

    button.onclick = () => {
      this.handleInteraction(component.id, 'click', component.events?.onClick?.payload);
    };

    return button;
  }

  /**
   * Render case timeline component
   */
  private renderCaseTimeline(component: CanvasComponent): HTMLElement {
    const timeline = document.createElement('div');
    timeline.className = 'space-y-4';

    const { cases = [] } = component.props;

    for (const caseEntry of cases) {
      const entry = document.createElement('div');
      entry.className = 'flex gap-4 p-4 bg-white rounded-lg shadow';

      const date = document.createElement('div');
      date.className = 'flex-shrink-0 w-24 text-sm text-gray-500';
      date.textContent = new Date(caseEntry.date).toLocaleDateString();

      const content = document.createElement('div');
      content.className = 'flex-1';

      const title = document.createElement('h4');
      title.className = 'font-semibold';
      title.textContent = caseEntry.title;

      const description = document.createElement('p');
      description.className = 'text-sm text-gray-600 mt-1';
      description.textContent = caseEntry.description || '';

      content.appendChild(title);
      content.appendChild(description);
      entry.appendChild(date);
      entry.appendChild(content);

      timeline.appendChild(entry);
    }

    return timeline;
  }

  /**
   * Render clause list component
   */
  private renderClauseList(component: CanvasComponent): HTMLElement {
    const list = document.createElement('div');
    list.className = 'space-y-2';

    const { clauses = [] } = component.props;

    for (const clause of clauses) {
      const item = document.createElement('div');
      item.className = 'flex items-center justify-between p-3 bg-white rounded border hover:shadow-sm cursor-pointer';

      const left = document.createElement('div');

      const title = document.createElement('span');
      title.className = 'font-medium';
      title.textContent = clause.title;

      const type = document.createElement('span');
      type.className = 'text-sm text-gray-500 ml-2';
      type.textContent = clause.type;

      left.appendChild(title);
      left.appendChild(type);

      const badge = this.renderBadge({
        id: `${clause.id}-badge`,
        type: 'badge',
        props: {
          text: clause.riskLevel || clause.status || '',
          variant: this.getRiskVariant(clause.riskLevel),
        },
      });

      item.appendChild(left);
      item.appendChild(badge);

      item.onclick = () => {
        this.handleInteraction(clause.id, 'click', { clause });
      };

      list.appendChild(item);
    }

    return list;
  }

  /**
   * Render citation list component
   */
  private renderCitationList(component: CanvasComponent): HTMLElement {
    const list = document.createElement('div');
    list.className = 'space-y-2';

    const { citations = [] } = component.props;

    for (const citation of citations) {
      const item = document.createElement('div');
      item.className = 'p-3 bg-white rounded border hover:shadow-sm cursor-pointer';

      const citationText = document.createElement('p');
      citationText.className = 'font-mono text-sm';
      citationText.textContent = citation.citation;

      const title = document.createElement('p');
      title.className = 'text-sm text-gray-600 mt-1';
      title.textContent = citation.title || '';

      item.appendChild(citationText);
      item.appendChild(title);

      item.onclick = () => {
        this.handleInteraction(citation.id, 'click', { citation });
      };

      list.appendChild(item);
    }

    return list;
  }

  /**
   * Render document viewer component
   */
  private renderDocumentViewer(component: CanvasComponent): HTMLElement {
    const viewer = document.createElement('div');
    viewer.className = 'w-full h-96 bg-gray-100 rounded-lg flex items-center justify-center';

    const { title, type } = component.props;

    if (title) {
      const titleEl = document.createElement('h4');
      titleEl.className = 'text-lg font-semibold mb-4';
      titleEl.textContent = title;
      viewer.appendChild(titleEl);
    }

    const placeholder = document.createElement('p');
    placeholder.className = 'text-gray-500';
    placeholder.textContent = `Document Viewer (${type})`;
    viewer.appendChild(placeholder);

    return viewer;
  }

  /**
   * Render redline viewer component
   */
  private renderRedlineViewer(component: CanvasComponent): HTMLElement {
    const viewer = document.createElement('div');
    viewer.className = 'grid grid-cols-2 gap-4';

    const { original, revised, viewMode = 'side-by-side' } = component.props;

    const originalPanel = document.createElement('div');
    originalPanel.className = 'p-4 bg-red-50 rounded border border-red-200';

    const originalTitle = document.createElement('h5');
    originalTitle.className = 'font-semibold text-red-800 mb-2';
    originalTitle.textContent = 'Original';

    const originalContent = document.createElement('pre');
    originalContent.className = 'text-sm whitespace-pre-wrap';
    originalContent.textContent = original || '';

    originalPanel.appendChild(originalTitle);
    originalPanel.appendChild(originalContent);

    const revisedPanel = document.createElement('div');
    revisedPanel.className = 'p-4 bg-green-50 rounded border border-green-200';

    const revisedTitle = document.createElement('h5');
    revisedTitle.className = 'font-semibold text-green-800 mb-2';
    revisedTitle.textContent = 'Revised';

    const revisedContent = document.createElement('pre');
    revisedContent.className = 'text-sm whitespace-pre-wrap';
    revisedContent.textContent = revised || '';

    revisedPanel.appendChild(revisedTitle);
    revisedPanel.appendChild(revisedContent);

    if (viewMode === 'side-by-side') {
      viewer.appendChild(originalPanel);
      viewer.appendChild(revisedPanel);
    } else {
      viewer.appendChild(originalPanel);
      viewer.appendChild(revisedPanel);
    }

    return viewer;
  }

  /**
   * Attach events to component
   */
  private attachEvents(el: HTMLElement, component: CanvasComponent): void {
    if (component.events?.onClick) {
      el.onclick = () => {
        this.handleInteraction(component.id, 'click', component.events.onClick.payload);
      };
    }

    if (component.events?.onChange && el.tagName === 'INPUT') {
      el.onchange = (e) => {
        this.handleInteraction(component.id, 'change', (e.target as HTMLInputElement).value);
      };
    }
  }

  /**
   * Convert CanvasStyle to CSS properties
   */
  private styleToCSS(style: any): Partial<CSSStyleDeclaration> {
    const css: any = {};

    if (style.width) css.width = typeof style.width === 'number' ? `${style.width}px` : style.width;
    if (style.height) css.height = typeof style.height === 'number' ? `${style.height}px` : style.height;
    if (style.backgroundColor) css.backgroundColor = style.backgroundColor;
    if (style.color) css.color = style.color;
    if (style.fontSize) css.fontSize = typeof style.fontSize === 'number' ? `${style.fontSize}px` : style.fontSize;
    if (style.borderRadius) css.borderRadius = typeof style.borderRadius === 'number' ? `${style.borderRadius}px` : style.borderRadius;

    return css;
  }

  /**
   * Render Markdown component
   */
  private renderMarkdown(component: CanvasComponent): HTMLElement {
    const el = document.createElement('div');
    el.id = component.id;
    el.className = 'a2-markdown p-6 prose max-w-none';

    const { text = '', title } = component.props;

    if (title) {
      const titleEl = document.createElement('h2');
      titleEl.className = 'text-2xl font-bold mb-4 border-b pb-2';
      titleEl.textContent = title;
      el.appendChild(titleEl);
    }

    const contentEl = document.createElement('div');
    contentEl.className = 'markdown-content';
    // In production, use a markdown renderer like marked
    contentEl.innerHTML = text.replace(/\n/g, '<br>');
    el.appendChild(contentEl);

    return el;
  }

  /**
   * Render Spreadsheet component
   */
  private renderSpreadsheet(component: CanvasComponent): HTMLElement {
    const el = document.createElement('div');
    el.id = component.id;
    el.className = 'a2-spreadsheet bg-white rounded-xl shadow-sm overflow-hidden border border-gray-200';

    const { columns = [], rows = [], title } = component.props;

    if (title) {
      const titleEl = document.createElement('div');
      titleEl.className = 'bg-gray-50 border-b p-3 font-semibold text-gray-700';
      titleEl.textContent = title;
      el.appendChild(titleEl);
    }

    const tableContainer = document.createElement('div');
    tableContainer.className = 'overflow-x-auto';

    const table = document.createElement('table');
    table.className = 'w-full text-left border-collapse text-sm';

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.className = 'bg-gray-100';

    for (const col of columns) {
      const th = document.createElement('th');
      th.className = 'p-3 border-b border-gray-200 font-bold text-gray-600';
      th.textContent = typeof col === 'string' ? col : col.header || col.key;
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr');
      tr.className = 'border-b border-gray-100 hover:bg-gray-50';

      const rowData = Array.isArray(row) ? row : columns.map((c: any) => row[c.key] || '');
      for (const cell of rowData) {
        const td = document.createElement('td');
        td.className = 'p-3 text-gray-600';
        td.textContent = String(cell);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    tableContainer.appendChild(table);
    el.appendChild(tableContainer);

    return el;
  }

  /**
   * Render Slideshow component
   */
  private renderSlideshow(component: CanvasComponent): HTMLElement {
    const el = document.createElement('div');
    el.id = component.id;
    el.className = 'a2-slideshow bg-neutral-900 text-white rounded-2xl overflow-hidden aspect-video flex flex-col shadow-2xl';

    const { slides = [], currentSlide = 0, title } = component.props;

    if (title) {
      const header = document.createElement('div');
      header.className = 'p-4 bg-black/40 backdrop-blur-sm border-b border-white/10 flex justify-between items-center';
      header.innerHTML = `<span class="font-bold tracking-tight">${title}</span>`;
      el.appendChild(header);
    }

    const stage = document.createElement('div');
    stage.className = 'flex-1 flex items-center justify-center p-12 text-center';

    if (slides[currentSlide]) {
      const slide = slides[currentSlide];
      const content = document.createElement('div');
      content.className = 'max-w-3xl transform transition-all duration-500';
      content.innerHTML = slide.html || `<h1 class="text-5xl font-bold mb-6">${slide.title || ''}</h1><p class="text-2xl text-white/60">${slide.content || ''}</p>`;
      stage.appendChild(content);
    }
    el.appendChild(stage);

    const controls = document.createElement('div');
    controls.className = 'p-4 bg-black/40 backdrop-blur-sm border-t border-white/10 flex justify-between items-center';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'px-4 py-2 hover:bg-white/10 rounded-lg transition-colors disabled:opacity-20';
    prevBtn.textContent = '← Previous';
    prevBtn.disabled = currentSlide === 0;
    prevBtn.onclick = () => this.handleInteraction(component.id, 'nav', { index: currentSlide - 1 });

    const indicator = document.createElement('span');
    indicator.className = 'font-mono text-sm opacity-50';
    indicator.textContent = `${currentSlide + 1} / ${slides.length}`;

    const nextBtn = document.createElement('button');
    nextBtn.className = 'px-4 py-2 hover:bg-white/10 rounded-lg transition-colors disabled:opacity-20';
    nextBtn.textContent = 'Next →';
    nextBtn.disabled = currentSlide >= slides.length - 1;
    nextBtn.onclick = () => this.handleInteraction(component.id, 'nav', { index: currentSlide + 1 });

    controls.appendChild(prevBtn);
    controls.appendChild(indicator);
    controls.appendChild(nextBtn);
    el.appendChild(controls);

    return el;
  }

  /**
   * Get badge variant for risk level
   */
  private getRiskVariant(riskLevel?: string): string {
    switch (riskLevel) {
      case 'critical': return 'error';
      case 'high': return 'error';
      case 'medium': return 'warning';
      case 'low': return 'success';
      default: return 'default';
    }
  }

  /**
   * Notify listeners
   */
  private notifyListeners(message: A2UIMessage): void {
    for (const listener of this.listeners) {
      try {
        listener(message);
      } catch (error) {
        console.error('[CanvasHost] Error in listener:', error);
      }
    }
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15);
  }
}

/**
 * Create canvas host instance
 */
export function createCanvasHost(config: CanvasHostConfig): CanvasHost {
  return new CanvasHost(config);
}
