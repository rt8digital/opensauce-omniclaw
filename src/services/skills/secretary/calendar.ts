/**
 * AI Secretary - Calendar Management Skill
 * Handles calendar events, meetings, and scheduling
 */

export interface CalendarEventArgs {
  action: 'create' | 'list' | 'update' | 'delete' | 'get';
  title: string;
  description?: string;
  startTime: string;
  endTime?: string;
  attendees?: string[];
  location?: string;
  eventId?: string;
  timeZone?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end?: { dateTime: string; timeZone: string };
  attendees?: { email: string; responseStatus: string }[];
  location?: string;
  htmlLink: string;
}

export async function manageCalendar(args: CalendarEventArgs): Promise<any> {
  const { action, title, description, startTime, endTime, attendees, location, eventId, timeZone = 'UTC' } = args;
  
  const calendarData = await loadCalendarData();
  
  switch (action) {
    case 'create': {
      const newEvent: CalendarEvent = {
        id: generateId(),
        title,
        description,
        start: { dateTime: startTime, timeZone },
        end: endTime ? { dateTime: endTime, timeZone } : undefined,
        attendees: attendees?.map(email => ({ email, responseStatus: 'needsAction' })),
        location,
        htmlLink: `#event-${generateId()}`,
      };
      calendarData.events.push(newEvent);
      await saveCalendarData(calendarData);
      return { success: true, event: newEvent, message: `Event "${title}" created successfully` };
    }
    
    case 'list': {
      const events = calendarData.events.map((e: CalendarEvent) => ({
        id: e.id,
        title: e.title,
        start: e.start.dateTime,
        end: e.end?.dateTime,
        location: e.location,
      }));
      return { success: true, events, count: events.length };
    }
    
    case 'update': {
      const eventIndex = calendarData.events.findIndex((e: CalendarEvent) => e.id === eventId);
      if (eventIndex === -1) {
        return { success: false, error: 'Event not found' };
      }
      const updatedEvent = { ...calendarData.events[eventIndex], title, description, startTime, endTime, location };
      calendarData.events[eventIndex] = updatedEvent;
      await saveCalendarData(calendarData);
      return { success: true, event: updatedEvent, message: 'Event updated' };
    }
    
    case 'delete': {
      const filteredEvents = calendarData.events.filter((e: CalendarEvent) => e.id !== eventId);
      if (filteredEvents.length === calendarData.events.length) {
        return { success: false, error: 'Event not found' };
      }
      calendarData.events = filteredEvents;
      await saveCalendarData(calendarData);
      return { success: true, message: 'Event deleted' };
    }
    
    case 'get': {
      const event = calendarData.events.find((e: CalendarEvent) => e.id === eventId);
      if (!event) {
        return { success: false, error: 'Event not found' };
      }
      return { success: true, event };
    }
    
    default:
      return { success: false, error: 'Invalid action' };
  }
}

export async function findFreeSlots(args: { startDate: string; endDate: string; duration: number }): Promise<any> {
  const { startDate, endDate, duration } = args;
  const calendarData = await loadCalendarData();
  
  const busySlots = calendarData.events.map((e: CalendarEvent) => ({
    start: new Date(e.start.dateTime),
    end: e.end ? new Date(e.end.dateTime) : new Date(e.start.dateTime),
  }));
  
  const freeSlots: { start: string; end: string }[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  let current = new Date(start);
  while (current < end) {
    const slotEnd = new Date(current.getTime() + duration * 60000);
    const isFree = !busySlots.some(slot => 
      (current >= slot.start && current < slot.end) ||
      (slotEnd > slot.start && slotEnd <= slot.end) ||
      (current <= slot.start && slotEnd >= slot.end)
    );
    
    if (isFree && slotEnd <= end) {
      freeSlots.push({ start: current.toISOString(), end: slotEnd.toISOString() });
    }
    current = new Date(current.getTime() + 30 * 60000);
  }
  
  return { success: true, freeSlots };
}

async function loadCalendarData(): Promise<any> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const exists = await (window as any).electronAPI.fsExists('~/.omniclaw/calendar.json');
      if (exists) {
        const content = await (window as any).electronAPI.fsReadFile('~/.omniclaw/calendar.json');
        return JSON.parse(content);
      }
    }
  } catch {}
  return { events: [] };
}

async function saveCalendarData(data: any): Promise<void> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      await (window as any).electronAPI.fsWriteFile('~/.omniclaw/calendar.json', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.error('Failed to save calendar data:', e);
  }
}

function generateId(): string {
  return 'evt_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const calendarTools = [
  {
    name: 'manageCalendar',
    description: 'Create, list, update, or delete calendar events and meetings',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'update', 'delete', 'get'], description: 'Action to perform' },
        title: { type: 'string', description: 'Event title' },
        description: { type: 'string', description: 'Event description' },
        startTime: { type: 'string', description: 'Start time (ISO 8601 format)' },
        endTime: { type: 'string', description: 'End time (ISO 8601 format)' },
        attendees: { type: 'array', items: { type: 'string' }, description: 'Attendee email addresses' },
        location: { type: 'string', description: 'Event location' },
        eventId: { type: 'string', description: 'Event ID (for update/delete/get)' },
        timeZone: { type: 'string', description: 'Time zone (default: UTC)' },
      },
      required: ['action', 'title'],
    },
  },
  {
    name: 'findFreeSlots',
    description: 'Find available time slots for scheduling meetings',
    parameters: {
      type: 'object',
      properties: {
        startDate: { type: 'string', description: 'Start date to search (ISO 8601)' },
        endDate: { type: 'string', description: 'End date to search (ISO 8601)' },
        duration: { type: 'number', description: 'Meeting duration in minutes' },
      },
      required: ['startDate', 'endDate', 'duration'],
    },
  },
];
