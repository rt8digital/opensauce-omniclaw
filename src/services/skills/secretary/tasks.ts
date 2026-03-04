/**
 * AI Secretary - Task Management Skill
 * Handles todos, tasks, and action items
 */

export interface TaskArgs {
  action: 'create' | 'list' | 'update' | 'delete' | 'complete' | 'get';
  title: string;
  description?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  category?: string;
  tags?: string[];
  taskId?: string;
  completed?: boolean;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate?: string;
  category?: string;
  tags: string[];
  completed: boolean;
  createdAt: string;
  completedAt?: string;
}

export async function manageTasks(args: TaskArgs): Promise<any> {
  const { action, title, description, priority = 'medium', dueDate, category, tags, taskId, completed } = args;
  
  const tasksData = await loadTasksData();
  
  switch (action) {
    case 'create': {
      const newTask: Task = {
        id: generateId(),
        title,
        description,
        priority,
        dueDate,
        category,
        tags: tags || [],
        completed: false,
        createdAt: new Date().toISOString(),
      };
      tasksData.tasks.push(newTask);
      await saveTasksData(tasksData);
      return { success: true, task: newTask, message: `Task "${title}" created` };
    }
    
    case 'list': {
      let tasks = [...tasksData.tasks];
      
      if (completed !== undefined) {
        tasks = tasks.filter((t: Task) => t.completed === completed);
      }
      if (priority) {
        tasks = tasks.filter((t: Task) => t.priority === priority);
      }
      if (category) {
        tasks = tasks.filter((t: Task) => t.category === category);
      }
      
      const sortedTasks = tasks.sort((a: Task, b: Task) => {
        const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      });
      
      return { 
        success: true, 
        tasks: sortedTasks.map((t: Task) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          priority: t.priority,
          dueDate: t.dueDate,
          category: t.category,
          completed: t.completed,
        })),
        count: sortedTasks.length,
      };
    }
    
    case 'update': {
      const taskIndex = tasksData.tasks.findIndex((t: Task) => t.id === taskId);
      if (taskIndex === -1) {
        return { success: false, error: 'Task not found' };
      }
      const updatedTask = {
        ...tasksData.tasks[taskIndex],
        title: title || tasksData.tasks[taskIndex].title,
        description: description ?? tasksData.tasks[taskIndex].description,
        priority: priority || tasksData.tasks[taskIndex].priority,
        dueDate: dueDate ?? tasksData.tasks[taskIndex].dueDate,
        category: category ?? tasksData.tasks[taskIndex].category,
        tags: tags || tasksData.tasks[taskIndex].tags,
      };
      tasksData.tasks[taskIndex] = updatedTask;
      await saveTasksData(tasksData);
      return { success: true, task: updatedTask, message: 'Task updated' };
    }
    
    case 'complete': {
      const taskIndex = tasksData.tasks.findIndex((t: Task) => t.id === taskId);
      if (taskIndex === -1) {
        return { success: false, error: 'Task not found' };
      }
      tasksData.tasks[taskIndex].completed = true;
      tasksData.tasks[taskIndex].completedAt = new Date().toISOString();
      await saveTasksData(tasksData);
      return { success: true, task: tasksData.tasks[taskIndex], message: 'Task completed!' };
    }
    
    case 'delete': {
      const initialLength = tasksData.tasks.length;
      tasksData.tasks = tasksData.tasks.filter((t: Task) => t.id !== taskId);
      if (tasksData.tasks.length === initialLength) {
        return { success: false, error: 'Task not found' };
      }
      await saveTasksData(tasksData);
      return { success: true, message: 'Task deleted' };
    }
    
    case 'get': {
      const task = tasksData.tasks.find((t: Task) => t.id === taskId);
      if (!task) {
        return { success: false, error: 'Task not found' };
      }
      return { success: true, task };
    }
    
    default:
      return { success: false, error: 'Invalid action' };
  }
}

export async function getTaskSummary(): Promise<any> {
  const tasksData = await loadTasksData();
  
  const pending = tasksData.tasks.filter((t: Task) => !t.completed);
  const completed = tasksData.tasks.filter((t: Task) => t.completed);
  const overdue = pending.filter((t: Task) => t.dueDate && new Date(t.dueDate) < new Date());
  
  const byPriority = {
    urgent: pending.filter((t: Task) => t.priority === 'urgent').length,
    high: pending.filter((t: Task) => t.priority === 'high').length,
    medium: pending.filter((t: Task) => t.priority === 'medium').length,
    low: pending.filter((t: Task) => t.priority === 'low').length,
  };
  
  return {
    success: true,
    summary: {
      total: tasksData.tasks.length,
      pending: pending.length,
      completed: completed.length,
      overdue: overdue.length,
      byPriority,
    },
  };
}

export async function getTasksDueSoon(args: { days: number }): Promise<any> {
  const { days = 7 } = args;
  const tasksData = await loadTasksData();
  
  const now = new Date();
  const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  
  const dueSoon = tasksData.tasks.filter((t: Task) => {
    if (t.completed || !t.dueDate) return false;
    const dueDate = new Date(t.dueDate);
    return dueDate >= now && dueDate <= future;
  }).sort((a: Task, b: Task) => new Date(a.dueDate!).getTime() - new Date(b.dueDate!).getTime());
  
  return { success: true, tasks: dueSoon, count: dueSoon.length };
}

async function loadTasksData(): Promise<any> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      const exists = await (window as any).electronAPI.fsExists('~/.omniclaw/tasks.json');
      if (exists) {
        const content = await (window as any).electronAPI.fsReadFile('~/.omniclaw/tasks.json');
        return JSON.parse(content);
      }
    }
  } catch {}
  return { tasks: [] };
}

async function saveTasksData(data: any): Promise<void> {
  try {
    if (typeof window !== 'undefined' && (window as any).electronAPI) {
      await (window as any).electronAPI.fsWriteFile('~/.omniclaw/tasks.json', JSON.stringify(data, null, 2));
    }
  } catch (e) {
    console.error('Failed to save tasks:', e);
  }
}

function generateId(): string {
  return 'task_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
}

export const taskTools = [
  {
    name: 'manageTasks',
    description: 'Create, list, update, delete, or complete tasks and action items',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'list', 'update', 'delete', 'complete', 'get'], description: 'Action to perform' },
        title: { type: 'string', description: 'Task title' },
        description: { type: 'string', description: 'Task description' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'], description: 'Task priority' },
        dueDate: { type: 'string', description: 'Due date (ISO 8601)' },
        category: { type: 'string', description: 'Task category' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Task tags' },
        taskId: { type: 'string', description: 'Task ID (for update/delete/complete)' },
        completed: { type: 'boolean', description: 'Filter by completion status' },
      },
      required: ['action'],
    },
  },
  {
    name: 'getTaskSummary',
    description: 'Get a summary of all tasks including pending, completed, and overdue',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'getTasksDueSoon',
    description: 'Get tasks due within a specified number of days',
    parameters: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Number of days to look ahead (default: 7)' },
      },
    },
  },
];
