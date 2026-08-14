import { activities, apiKeys, contacts, conversations, groups, messages, sessions, templates, webhooks } from '../mocks/data';
import type { ApiKey, Contact, Message, Webhook, WhatsAppSession } from '../types';

const delay = <T>(data: T, ms = 450) => new Promise<T>((resolve) => window.setTimeout(() => resolve(structuredClone(data)), ms));

export interface ContactFilters { query?: string; sessionId?: string; groupId?: string; status?: string }

export const sessionService = {
  getSessions: (tenantId: string) => delay(sessions.filter((item) => item.tenantId === tenantId)),
  getSession: (sessionId: string) => delay(sessions.find((item) => item.id === sessionId)),
  createSession: (payload: Omit<WhatsAppSession, 'id' | 'messagesToday' | 'failedToday' | 'lastConnectedAt'>) =>
    delay({ ...payload, id: `session-${crypto.randomUUID()}`, messagesToday: 0, failedToday: 0, lastConnectedAt: new Date().toISOString() }),
  generateQrCode: (sessionId: string) => delay({ sessionId, expiresIn: 60, token: crypto.randomUUID() }, 700),
};

export const contactService = {
  getContacts: (tenantId: string, filters: ContactFilters = {}) => delay(contacts.filter((contact) => {
    const query = filters.query?.toLowerCase();
    return contact.tenantId === tenantId && (!query || `${contact.name} ${contact.phoneNumber} ${contact.email}`.toLowerCase().includes(query)) &&
      (!filters.sessionId || contact.sessionId === filters.sessionId) && (!filters.groupId || contact.groupIds.includes(filters.groupId)) &&
      (!filters.status || contact.status === filters.status);
  })),
  createContact: (payload: Omit<Contact, 'id'>) => delay({ ...payload, id: `contact-${crypto.randomUUID()}` }),
  getGroups: (tenantId: string) => delay(groups.filter((item) => item.tenantId === tenantId)),
};

export const messageService = {
  getConversations: (tenantId: string, sessionId?: string) => delay(conversations.filter((item) => item.tenantId === tenantId && (!sessionId || item.sessionId === sessionId))),
  getMessages: (conversationId: string) => delay(messages.filter((item) => item.conversationId === conversationId)),
  sendMessage: (payload: Omit<Message, 'id' | 'sentAt' | 'status'>) => delay({ ...payload, id: `msg-${crypto.randomUUID()}`, sentAt: new Date().toISOString(), status: 'sent' as const }, 650),
  getTemplates: (tenantId: string) => delay(templates.filter((item) => item.tenantId === tenantId)),
};

export const developerService = {
  getApiKeys: (tenantId: string) => delay(apiKeys.filter((item) => item.tenantId === tenantId)),
  createApiKey: (payload: Omit<ApiKey, 'id' | 'prefix' | 'status'>) => delay({ record: { ...payload, id: `key-${crypto.randomUUID()}`, prefix: 'rwa_live_new', status: 'active' as const }, secret: `rwa_live_${crypto.randomUUID().replaceAll('-', '')}` }, 650),
  getWebhooks: (tenantId: string) => delay(webhooks.filter((item) => item.tenantId === tenantId)),
  createWebhook: (payload: Omit<Webhook, 'id'>) => delay({ ...payload, id: `hook-${crypto.randomUUID()}` }),
};

export const activityService = { getActivities: (tenantId: string) => delay(activities.filter((item) => item.tenantId === tenantId)) };
