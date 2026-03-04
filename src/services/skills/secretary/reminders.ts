/**
 * AI Secretary - Reminders & Notifications Skill
 * Handles reminders, alerts, and scheduled notifications
 */

export interface ReminderArgs {
  action: 'create' | 'list' | 'complete' | 'delete' | 'snooze';
  title: string;
  message?: string;
  remindAt: string;
  recurrence?: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  channel?: 'notification' | 'email' | 'whatsapp' | 'sms';
  referenceType?: 'task' | 'event' | 'contact' | 'note';
  referenceId?: string;
  reminderId?: string;
  snoozeMinutes?: number;
}

export interface Reminder {
  id: string;
  title: string;
  message?: string;
  remindAt: string;
  recurrence: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  channel: 'notification' | 'email' | 'whatsapp' | 'sms';
  referenceType?: 'task' | 'event' | 'contact' | 'note';
  referenceId?: string;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
}

const activeReminders: Map<string, NodeJS.Timeout> = new Map();

export async function manageReminders(args: ReminderArgs): Promise<any> {
  const { action, title, message, remindAt, recurrence = 'once', channel = 'notification', 
          referenceType, referenceId, reminderId, snoozeMinutes = 15 } = args;
  
  const remindersData = await loadRemindersData();
  
  switch (action) {
    case 'create': {
      const newReminder: Reminder = {
        id: generateId(),
        title,
        message,
        remindAt,
        recurrence,
        channel,
        referenceType,
        referenceId,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      remindersData.reminders.push(newReminder);
      await saveRemindersData(remindersData);
      
      scheduleReminder(newReminder);
      
      return { success: true, reminder: newReminder, message: `Reminder "${title}" set for ${new Date(remindAt).toLocaleString()}` };
    }
    
    case 'list': {
      const now = new Date();
      const upcoming = remindersData.reminders
        .filter((r: Reminder) => !r.completed && new Date(r.remindAt) > now)
        .sort((a: Reminder, b: Reminder) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime());
      
      const past = remindersData.reminders
        .filter((r: Reminder) => r.completed || new Date(r.remindAt) <= now)
        .sort((a: Reminder, b: Reminder) => new Date(b.remindAt).getTime() - new Date(a.remindAt).getTime());
      
      return {
        success: true,
        upcoming: upcoming.map((r: Reminder) => ({
          id: r.id,
          title: r.title,
          message: r.message,
          remindAt: r.remindAt,
          recurrence: r.recurrence,
          channel: r.channel,
        })),
        past: past.slice(0, 10).map((r: Reminder) => ({
          id: r.id,
          title: r.title,
          completed: r.completed,
        })),
        upcomingCount: upcoming.length,
      };
    }
    
    case 'complete': {
      const reminderIndex = remindersData.reminders.findIndex((r: Reminder) => r.id === reminderId);
      if (reminderIndex === -1) {
        return { success: false, error: 'Reminder not found' };
      }
      
      const reminder = remindersData.reminders[reminderIndex];
      reminder.completed = true;
      reminder.completedAt = new Date().toISOString();
      
      if (reminder.recurrence !== 'once') {
        const nextRemindAt = calculateNextRecurrence(reminder.remindAt, reminder.recurrence);
        const newReminder: Reminder = {
          ...reminder,
          id: generateId(),
          remindAt: nextRemindAt,
          completed: false,
          completedAt: undefined,
          createdAt: new Date().toISOString(),
        };
        remindersData.reminders.push(newReminder);
        scheduleReminder(newReminder);
      }
      
      await saveRemindersData(remindersData);
      
      return { success: true, message: 'Reminder completed', nextRecurrence: reminder.recurrence !== 'once' ? 'scheduled' : null };
    }
    
    case 'snooze': {
      const reminderIndex = remindersData.reminders.findIndex((r: Reminder) => r.id === reminderId);
      if (reminderIndex === -1) {
        return { success: false, error: 'Reminder not found' };
      }
      
      const newTime = new Date(Date.now() + snoozeMinutes * 60000);
      remindersData.reminders[reminderIndex].remindAt = newTime.toISOString();
      
      await saveRemindersData(remindersData);
      
      return { success: true, message: `Reminder snoozed for ${snoozeMinutes} minutes`, newTime: newTime.toISOString() };
    }
    
    case 'delete': {
      const initialLength = remindersData.reminders.length;
      remindersData.reminders = remindersData.reminders.filter((r: Reminder) => r.id !== reminderId);
      if (remindersData.reminders.length === initialLength) {
        return { success: false, error: 'Reminder not found' };
      }
      await saveRemindersData(remindersData);
      
      return { success: true, message: 'Reminder deleted' };
    }
    
    default:
      return { success: false, error: 'Invalid action' };
  }
}

function calculateNextRecurrence(currentDate: string, recurrence: string): string {
  const date = new Date(currentDate);
  
  switch (recurrence) {
    case 'daily':
      date.setDate(date.getDate() + 1);
      break;
    case 'weekly':
      date.setDate(date.getDate() + 7);
      break;
    case 'monthly':
      date.setMonth(date.getMonth() + 1);
      break;
    case 'yearly':
      date.setFullYear(date.getFullYear() + 1);
      break;
  }
  
  return date.toISOString();
}

function scheduleReminder(reminder: Reminder): void {
  const reminderTime = new Date(reminder.remindAt).getTime();
  const now = Date.now();
  const delay = reminderTime - now;
  
  if (delay <= 0) return;
  
  const timeout = setTimeout(async () => {
    await triggerReminder(reminder);
  }, delay);
  
  activeReminders.set(reminder.id, timeout);
}

async function triggerReminder(reminder: Reminder): Promise<void> {
  console.log(`[Reminder] Triggering: ${reminder.title}`);
  
  try {
    if (typeof window !== 'undefined') {
      if (reminder.channel === 'notification' && (window as any).electronAPI?.showNotification) {
        await (window as any).electronAPI.showNotification({
          title: reminder.title,
          body: reminder.message || 'Reminder triggered',
        });
      }
    }
  } catch (e) {
    console.error('Failed to trigger reminder:', e);
  }
}

async function loadRemindersData(): Promise<any> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const exists = await (window as any).electronAPI.fsExists('~/.omniclaw/reminders.json');
      if (exists) {
        const content = await (window as any).electronAPI.fsReadFile('~/.omniclaw/reminders.json');
        return JSON.parse(content);
      }
    }
  } catch {}
  return { reminders: [] };
}

async function saveRemindersData(data: any): Promise<void> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      await (window as any).electronAPI.fsWriteFile('~/.omniclaw/reminders.json', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.error('Failed to save reminders:', e);
  }
}

function generateId(): string {
  return 'rem_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const reminderTools = [
  {
    name: 'manageReminders',
    description: 'Create, list, complete, snooze, or delete reminders and scheduled notifications',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'complete', 'delete', 'snooze'], description: 'Action to perform' },
        title: { type: 'string', description: 'Reminder title' },
        message: { type: 'string', description: 'Reminder message' },
        remindAt: { type: 'string', description: 'When to remind (ISO 8601)' },
        recurrence: { type: 'string', enum: ['once', 'daily', 'weekly', 'monthly', 'yearly'], description: 'Recurrence pattern' },
        channel: { type: 'string', enum: ['notification', 'email', 'whatsapp', 'sms'], description: 'Notification channel' },
        referenceType: { type: 'string', enum: ['task', 'event', 'contact', 'note'], description: 'Reference type' },
        referenceId: { type: 'string', description: 'Reference ID' },
        reminderId: { type: 'string', description: 'Reminder ID (for complete/snooze/delete)' },
        snoozeMinutes: { type: 'number', description: 'Minutes to snooze (default: 15)' },
      },
      required: ['action', 'title', 'remindAt'],
    },
  },
];
