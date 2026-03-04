/**
 * AI Secretary - Notes Management Skill
 * Handles notes, memos, and documentation
 */

export interface NoteArgs {
  action: 'create' | 'list' | 'get' | 'update' | 'delete' | 'search';
  title: string;
  content?: string;
  noteId?: string;
  category?: string;
  tags?: string[];
  query?: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  category?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export async function manageNotes(args: NoteArgs): Promise<any> {
  const { action, title, content, noteId, category, tags, query } = args;
  
  const notesData = await loadNotesData();
  
  switch (action) {
    case 'create': {
      const newNote: Note = {
        id: generateId(),
        title,
        content: content || '',
        category,
        tags: tags || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      notesData.notes.push(newNote);
      await saveNotesData(notesData);
      return { success: true, note: newNote, message: `Note "${title}" created` };
    }
    
    case 'list': {
      let notes = [...notesData.notes];
      
      if (category) {
        notes = notes.filter((n: Note) => n.category === category);
      }
      if (tags && tags.length > 0) {
        notes = notes.filter((n: Note) => 
          tags.some(tag => n.tags.includes(tag))
        );
      }
      
      const sortedNotes = notes.sort((a: Note, b: Note) => 
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      
      return {
        success: true,
        notes: sortedNotes.map((n: Note) => ({
          id: n.id,
          title: n.title,
          category: n.category,
          tags: n.tags,
          preview: n.content.substring(0, 100),
          updatedAt: n.updatedAt,
        })),
        count: sortedNotes.length,
      };
    }
    
    case 'get': {
      const note = notesData.notes.find((n: Note) => n.id === noteId);
      if (!note) {
        return { success: false, error: 'Note not found' };
      }
      return { success: true, note };
    }
    
    case 'update': {
      const noteIndex = notesData.notes.findIndex((n: Note) => n.id === noteId);
      if (noteIndex === -1) {
        return { success: false, error: 'Note not found' };
      }
      const updatedNote = {
        ...notesData.notes[noteIndex],
        title: title || notesData.notes[noteIndex].title,
        content: content ?? notesData.notes[noteIndex].content,
        category: category ?? notesData.notes[noteIndex].category,
        tags: tags || notesData.notes[noteIndex].tags,
        updatedAt: new Date().toISOString(),
      };
      notesData.notes[noteIndex] = updatedNote;
      await saveNotesData(notesData);
      return { success: true, note: updatedNote, message: 'Note updated' };
    }
    
    case 'delete': {
      const initialLength = notesData.notes.length;
      notesData.notes = notesData.notes.filter((n: Note) => n.id !== noteId);
      if (notesData.notes.length === initialLength) {
        return { success: false, error: 'Note not found' };
      }
      await saveNotesData(notesData);
      return { success: true, message: 'Note deleted' };
    }
    
    case 'search': {
      const searchTerm = (query || '').toLowerCase();
      const results = notesData.notes.filter((n: Note) =>
        n.title.toLowerCase().includes(searchTerm) ||
        n.content.toLowerCase().includes(searchTerm) ||
        n.tags.some(tag => tag.toLowerCase().includes(searchTerm))
      );
      
      return {
        success: true,
        results: results.map((n: Note) => ({
          id: n.id,
          title: n.title,
          preview: n.content.substring(0, 150),
          matchedIn: [
            n.title.toLowerCase().includes(searchTerm) ? 'title' : null,
            n.content.toLowerCase().includes(searchTerm) ? 'content' : null,
            n.tags.some(t => t.toLowerCase().includes(searchTerm)) ? 'tags' : null,
          ].filter(Boolean),
        })),
        count: results.length,
      };
    }
    
    default:
      return { success: false, error: 'Invalid action' };
  }
}

export async function getNoteCategories(): Promise<any> {
  const notesData = await loadNotesData();
  
  const categories = new Set<string>();
  const tags = new Set<string>();
  
  notesData.notes.forEach((n: Note) => {
    if (n.category) categories.add(n.category);
    n.tags.forEach(tag => tags.add(tag));
  });
  
  return {
    success: true,
    categories: Array.from(categories),
    tags: Array.from(tags),
    noteCount: notesData.notes.length,
  };
}

async function loadNotesData(): Promise<any> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const exists = await (window as any).electronAPI.fsExists('~/.omniclaw/notes.json');
      if (exists) {
        const content = await (window as any).electronAPI.fsReadFile('~/.omniclaw/notes.json');
        return JSON.parse(content);
      }
    }
  } catch {}
  return { notes: [] };
}

async function saveNotesData(data: any): Promise<void> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      await (window as any).electronAPI.fsWriteFile('~/.omniclaw/notes.json', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.error('Failed to save notes:', e);
  }
}

function generateId(): string {
  return 'note_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const noteTools = [
  {
    name: 'manageNotes',
    description: 'Create, list, get, update, delete, or search notes and documents',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'get', 'update', 'delete', 'search'], description: 'Action to perform' },
        title: { type: 'string', description: 'Note title' },
        content: { type: 'string', description: 'Note content' },
        noteId: { type: 'string', description: 'Note ID (for get/update/delete)' },
        category: { type: 'string', description: 'Note category' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Note tags' },
        query: { type: 'string', description: 'Search query (for search action)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'getNoteCategories',
    description: 'Get all note categories and tags',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
];
