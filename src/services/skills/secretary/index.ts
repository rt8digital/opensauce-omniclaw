/**
 * AI Secretary Skills Bundle
 * Complete personal assistant capabilities for business
 */

import { calendarTools } from './calendar.ts';
import { taskTools } from './tasks.ts';
import { noteTools } from './notes.ts';
import { contactTools } from './contacts.ts';
import { reminderTools } from './reminders.ts';

export { calendarTools, taskTools, noteTools, contactTools, reminderTools };

export const secretaryManifest = {
  name: 'ai-secretary',
  version: '1.0.0',
  description: 'AI Power Secretary - Calendar, Tasks, Notes, Contacts, and Reminders',
  author: 'Rotate Group',
  category: 'productivity',
  tags: ['secretary', 'personal-assistant', 'calendar', 'tasks', 'notes', 'contacts', 'crm'],
  tools: [
    ...calendarTools,
    ...taskTools,
    ...noteTools,
    ...contactTools,
    ...reminderTools,
  ],
};

export const allSecretaryTools = [
  ...calendarTools,
  ...taskTools,
  ...noteTools,
  ...contactTools,
  ...reminderTools,
];
