/**
 * AI Secretary - Contacts & CRM Skill
 * Manages business contacts and customer relationships
 */

export interface ContactArgs {
  action: 'create' | 'list' | 'get' | 'update' | 'delete' | 'search';
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  address?: string;
  website?: string;
  notes?: string;
  tags?: string[];
  contactId?: string;
  query?: string;
}

export interface Contact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  address?: string;
  website?: string;
  notes?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  lastContacted?: string;
}

export async function manageContacts(args: ContactArgs): Promise<any> {
  const { action, name, email, phone, company, title, address, website, notes, tags, contactId, query } = args;
  
  const contactsData = await loadContactsData();
  
  switch (action) {
    case 'create': {
      if (!email && !phone) {
        return { success: false, error: 'At least email or phone is required' };
      }
      const newContact: Contact = {
        id: generateId(),
        name,
        email,
        phone,
        company,
        title,
        address,
        website,
        notes,
        tags: tags || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      contactsData.contacts.push(newContact);
      await saveContactsData(contactsData);
      return { success: true, contact: newContact, message: `Contact "${name}" created` };
    }
    
    case 'list': {
      let contacts = [...contactsData.contacts];
      
      if (company) {
        contacts = contacts.filter((c: Contact) => c.company === company);
      }
      if (tags && tags.length > 0) {
        contacts = contacts.filter((c: Contact) =>
          tags.some(tag => c.tags.includes(tag))
        );
      }
      
      const sortedContacts = contacts.sort((a: Contact, b: Contact) =>
        a.name.localeCompare(b.name)
      );
      
      return {
        success: true,
        contacts: sortedContacts.map((c: Contact) => ({
          id: c.id,
          name: c.name,
          email: c.email,
          phone: c.phone,
          company: c.company,
          title: c.title,
          tags: c.tags,
        })),
        count: sortedContacts.length,
      };
    }
    
    case 'get': {
      const contact = contactsData.contacts.find((c: Contact) => c.id === contactId);
      if (!contact) {
        return { success: false, error: 'Contact not found' };
      }
      return { success: true, contact };
    }
    
    case 'update': {
      const contactIndex = contactsData.contacts.findIndex((c: Contact) => c.id === contactId);
      if (contactIndex === -1) {
        return { success: false, error: 'Contact not found' };
      }
      const updatedContact = {
        ...contactsData.contacts[contactIndex],
        name: name || contactsData.contacts[contactIndex].name,
        email: email ?? contactsData.contacts[contactIndex].email,
        phone: phone ?? contactsData.contacts[contactIndex].phone,
        company: company ?? contactsData.contacts[contactIndex].company,
        title: title ?? contactsData.contacts[contactIndex].title,
        address: address ?? contactsData.contacts[contactIndex].address,
        website: website ?? contactsData.contacts[contactIndex].website,
        notes: notes ?? contactsData.contacts[contactIndex].notes,
        tags: tags || contactsData.contacts[contactIndex].tags,
        updatedAt: new Date().toISOString(),
      };
      contactsData.contacts[contactIndex] = updatedContact;
      await saveContactsData(contactsData);
      return { success: true, contact: updatedContact, message: 'Contact updated' };
    }
    
    case 'delete': {
      const initialLength = contactsData.contacts.length;
      contactsData.contacts = contactsData.contacts.filter((c: Contact) => c.id !== contactId);
      if (contactsData.contacts.length === initialLength) {
        return { success: false, error: 'Contact not found' };
      }
      await saveContactsData(contactsData);
      return { success: true, message: 'Contact deleted' };
    }
    
    case 'search': {
      const searchTerm = (query || '').toLowerCase();
      const results = contactsData.contacts.filter((c: Contact) =>
        c.name.toLowerCase().includes(searchTerm) ||
        (c.email && c.email.toLowerCase().includes(searchTerm)) ||
        (c.company && c.company.toLowerCase().includes(searchTerm)) ||
        (c.notes && c.notes.toLowerCase().includes(searchTerm)) ||
        c.tags.some(tag => tag.toLowerCase().includes(searchTerm))
      );
      
      return {
        success: true,
        results: results.map((c: Contact) => ({
          id: c.id,
          name: c.name,
          email: c.email,
          company: c.company,
          title: c.title,
          matchedIn: [
            c.name.toLowerCase().includes(searchTerm) ? 'name' : null,
            c.email?.toLowerCase().includes(searchTerm) ? 'email' : null,
            c.company?.toLowerCase().includes(searchTerm) ? 'company' : null,
          ].filter(Boolean),
        })),
        count: results.length,
      };
    }
    
    default:
      return { success: false, error: 'Invalid action' };
  }
}

export async function getContactStats(): Promise<any> {
  const contactsData = await loadContactsData();
  
  const companies = new Set<string>();
  const allTags = new Set<string>();
  
  contactsData.contacts.forEach((c: Contact) => {
    if (c.company) companies.add(c.company);
    c.tags.forEach(tag => allTags.add(tag));
  });
  
  return {
    success: true,
    stats: {
      totalContacts: contactsData.contacts.length,
      uniqueCompanies: companies.size,
      tags: Array.from(allTags),
    },
  };
}

async function loadContactsData(): Promise<any> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const exists = await (window as any).electronAPI.fsExists('~/.omniclaw/contacts.json');
      if (exists) {
        const content = await (window as any).electronAPI.fsReadFile('~/.omniclaw/contacts.json');
        return JSON.parse(content);
      }
    }
  } catch {}
  return { contacts: [] };
}

async function saveContactsData(data: any): Promise<void> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      await (window as any).electronAPI.fsWriteFile('~/.omniclaw/contacts.json', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.error('Failed to save contacts:', e);
  }
}

function generateId(): string {
  return 'contact_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const contactTools = [
  {
    name: 'manageContacts',
    description: 'Create, list, get, update, delete, or search business contacts and CRM entries',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'get', 'update', 'delete', 'search'], description: 'Action to perform' },
        name: { type: 'string', description: 'Contact name' },
        email: { type: 'string', description: 'Email address' },
        phone: { type: 'string', description: 'Phone number' },
        company: { type: 'string', description: 'Company name' },
        title: { type: 'string', description: 'Job title' },
        address: { type: 'string', description: 'Physical address' },
        website: { type: 'string', description: 'Website URL' },
        notes: { type: 'string', description: 'Notes about the contact' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Contact tags' },
        contactId: { type: 'string', description: 'Contact ID (for get/update/delete)' },
        query: { type: 'string', description: 'Search query (for search action)' },
      },
      required: ['action', 'name'],
    },
  },
  {
    name: 'getContactStats',
    description: 'Get statistics about your contacts',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
];
