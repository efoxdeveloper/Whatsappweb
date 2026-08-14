import type { ApiKey, Contact, ContactFieldDefinition, ContactGroup, Conversation, Message, MessageRecurrence, MessageTemplate, PlatformUsersOverview, Tenant, WalletAdminOverview, WalletOverview, Webhook, WhatsAppSession } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:5002/api/v1' : '/api/v1');

function getStoredToken() {
  try {
    const raw = localStorage.getItem('relaywa-auth');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { token?: string } };
    return parsed.state?.token ?? null;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}) {
  const token = getStoredToken();
  const isFormData = options.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorCode = typeof data.error === 'string' ? data.error : 'request_failed';
    const friendlyErrors: Record<string, string> = {
      insufficient_wallet_balance: 'Your wallet balance is too low to send this message.',
      platform_admin_required: 'Platform administrator access is required.',
      wallet_not_found: 'The workspace wallet could not be found.',
      amount_too_small: 'Enter a wallet amount of at least $0.000001.',
      cannot_remove_own_admin_access: 'You cannot suspend yourself or remove your own platform-admin access.',
      last_platform_admin_required: 'At least one active platform administrator is required.',
      user_inactive: 'This user account has been suspended.',
      email_already_exists: 'A user with this email address already exists.',
      workspace_not_found: 'The selected workspace could not be found.',
    };
    throw new Error(friendlyErrors[errorCode] ?? errorCode);
  }
  return data as T;
}

export type BackendUser = { id: string; tenantId: string; name: string; email: string; role: string; isPlatformAdmin?: boolean };
type BackendTenant = { id: string; name: string; plan: string };
type AuthResponse = { token: string; user: BackendUser; tenant: BackendTenant };
type MeResponse = { user: BackendUser; tenant: BackendTenant };
type BackendSession = {
  id: string;
  name: string;
  phone_number: string | null;
  status: WhatsAppSession['status'];
  api_access: boolean;
  qr_expires_at?: string | null;
  last_connected_at: string | null;
  created_at: string;
  updated_at: string;
};
type BackendContact = {
  id: string;
  tenant_id: string;
  session_id: string | null;
  name: string;
  phone_number: string;
  email: string | null;
  status: Contact['status'];
  tags: string[] | null;
  group_ids: string[] | null;
  group_name: string | null;
  custom_fields: Record<string, string | number | boolean> | null;
  last_contacted_at: string | null;
  created_at: string;
  updated_at: string;
};
type BackendContactField = {
  id: string;
  key: string;
  label: string;
  field_type: ContactFieldDefinition['fieldType'];
  required: boolean;
  default_value: string | null;
};
type BackendGroup = {
  id: string;
  tenant_id: string;
  parent_id: string | null;
  name: string;
  description: string;
  contact_ids: string[] | null;
  created_at: string;
  updated_at: string;
};
type BackendTemplate = {
  id: string;
  tenant_id: string;
  name: string;
  category: MessageTemplate['category'];
  message_type: MessageTemplate['messageType'];
  language: string;
  body: string;
  variables: string[] | null;
  usage_count: number;
  status: MessageTemplate['status'];
  created_at: string;
  updated_at: string;
};
type BackendApiKey = {
  id: string;
  tenant_id: string;
  name: string;
  prefix: string;
  description: string | null;
  allowed_session_ids: string[] | null;
  scopes: string[] | null;
  created_by: string;
  last_used_at: string | null;
  expires_at: string | null;
  status: ApiKey['status'];
  ip_restrictions: string[] | null;
};
type BackendWebhook = {
  id: string;
  tenant_id: string;
  name: string;
  endpoint_url: string;
  signing_secret: string;
  events: string[] | null;
  status: Webhook['status'];
  last_status_code: number | null;
  last_response_time_ms: number | null;
  last_retry_count: number | null;
  last_delivered_at: string | null;
};
type BackendMessage = {
  id: string;
  session_id: string;
  session_name: string;
  contact_name: string | null;
  recipient_phone: string | null;
  recipient_jid: string | null;
  direction: Message['direction'];
  type: Message['type'];
  content: string;
  status: Message['status'];
  error: string | null;
  scheduled_at: string | null;
  recurrence?: MessageRecurrence;
  recurrence_started_at?: string | null;
  sent_at: string | null;
  created_at: string;
};
type BackendConversation = {
  session_id: string;
  session_name: string;
  participant: string;
  recipient_phone: string | null;
  recipient_jid: string | null;
  contact_id: string | null;
  contact_name: string;
  contact_email: string | null;
  contact_tags: string[] | null;
  custom_fields: Record<string, string | number | boolean> | null;
  group_name: string;
  last_message: string;
  last_message_type: Message['type'];
  last_direction: Message['direction'];
  last_status: Message['status'];
  last_message_at: string;
  unread_count: number | string;
};

function mapSession(session: BackendSession): WhatsAppSession {
  return {
    id: session.id,
    tenantId: '',
    name: session.name,
    phoneNumber: session.phone_number ?? 'Waiting for scan',
    status: session.status,
    apiAccess: session.api_access,
    messagesToday: 0,
    failedToday: 0,
    lastConnectedAt: session.last_connected_at ?? session.updated_at ?? session.created_at,
  };
}

function mapContact(contact: BackendContact): Contact {
  return {
    id: contact.id,
    tenantId: contact.tenant_id,
    sessionId: contact.session_id ?? '',
    name: contact.name,
    phoneNumber: contact.phone_number,
    email: contact.email ?? undefined,
    groupIds: contact.group_ids ?? [],
    groupName: contact.group_name ?? undefined,
    tags: contact.tags ?? [],
    customFields: Object.fromEntries(Object.entries(contact.custom_fields ?? {}).map(([key, value]) => [key, String(value)])),
    lastContactedAt: contact.last_contacted_at ?? contact.updated_at ?? contact.created_at,
    status: contact.status,
  };
}

function mapContactField(field: BackendContactField): ContactFieldDefinition {
  return {
    id: field.id,
    key: field.key,
    label: field.label,
    fieldType: field.field_type,
    required: field.required,
    defaultValue: field.default_value ?? undefined,
  };
}

function mapGroup(group: BackendGroup): ContactGroup {
  return {
    id: group.id,
    tenantId: group.tenant_id,
    parentId: group.parent_id ?? undefined,
    name: group.name,
    description: group.description,
    contactIds: group.contact_ids ?? [],
  };
}

function mapTemplate(template: BackendTemplate): MessageTemplate {
  return {
    id: template.id,
    tenantId: template.tenant_id,
    name: template.name,
    category: template.category,
    messageType: template.message_type,
    language: template.language,
    body: template.body,
    variables: template.variables ?? [],
    updatedAt: template.updated_at,
    usageCount: template.usage_count,
    status: template.status,
  };
}

function mapApiKey(apiKey: BackendApiKey): ApiKey {
  return {
    id: apiKey.id,
    tenantId: apiKey.tenant_id,
    name: apiKey.name,
    prefix: apiKey.prefix,
    description: apiKey.description ?? undefined,
    allowedSessionIds: apiKey.allowed_session_ids ?? [],
    permissions: apiKey.scopes ?? [],
    createdBy: apiKey.created_by,
    lastUsedAt: apiKey.last_used_at ?? undefined,
    expiresAt: apiKey.expires_at ?? undefined,
    status: apiKey.status,
    ipRestrictions: apiKey.ip_restrictions ?? [],
  };
}

function mapWebhook(webhook: BackendWebhook): Webhook {
  return {
    id: webhook.id,
    tenantId: webhook.tenant_id,
    name: webhook.name,
    endpointUrl: webhook.endpoint_url,
    signingSecret: webhook.signing_secret,
    events: webhook.events ?? [],
    status: webhook.status,
    lastDelivery: webhook.last_status_code === null ? undefined : {
      statusCode: webhook.last_status_code,
      responseTimeMs: webhook.last_response_time_ms ?? 0,
      retryCount: webhook.last_retry_count ?? 0,
      deliveredAt: webhook.last_delivered_at ?? new Date().toISOString(),
    },
  };
}

export type CreateApiKeyPayload = {
  name: string;
  description?: string;
  allowedSessionIds: string[];
  permissions: string[];
  expiresAt?: string;
  ipRestrictions?: string[];
};

function mapMessage(message: BackendMessage): Message {
  const participant = message.recipient_phone ?? message.recipient_jid ?? message.id;
  return {
    id: message.id,
    tenantId: '',
    sessionId: message.session_id,
    conversationId: `${message.session_id}:${participant}`,
    recipientLabel: message.contact_name ?? message.recipient_phone ?? message.recipient_jid ?? 'Unknown recipient',
    recipientPhone: message.recipient_phone ?? undefined,
    sessionName: message.session_name,
    direction: message.direction,
    type: message.type,
    content: message.content,
    scheduledAt: message.scheduled_at ?? undefined,
    recurrence: message.recurrence ?? 'once',
    sentAt: message.sent_at ?? message.scheduled_at ?? message.created_at,
    status: message.status,
  };
}

function mapConversation(conversation: BackendConversation): Conversation {
  return {
    id: `${conversation.session_id}:${conversation.participant}`,
    tenantId: '',
    sessionId: conversation.session_id,
    contactId: conversation.contact_id ?? '',
    contactName: conversation.contact_name,
    phoneNumber: conversation.recipient_phone ?? conversation.recipient_jid ?? conversation.participant,
    participant: conversation.participant,
    sessionName: conversation.session_name,
    contactEmail: conversation.contact_email ?? undefined,
    contactTags: conversation.contact_tags ?? [],
    groupName: conversation.group_name || undefined,
    customFields: Object.fromEntries(Object.entries(conversation.custom_fields ?? {}).map(([key, value]) => [key, String(value)])),
    lastMessage: conversation.last_message,
    lastMessageAt: conversation.last_message_at,
    unreadCount: Number(conversation.unread_count),
    archived: false,
    labels: [],
    deliveryStatus: conversation.last_status,
  };
}

export const authApi = {
  signIn: (email: string, password: string) => request<AuthResponse>('/auth/signin', { method: 'POST', body: JSON.stringify({ email, password }) }),
  signUp: (payload: { name: string; email: string; password: string }) => request<AuthResponse>('/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request<MeResponse>('/auth/me'),
};

export const backendWalletService = {
  getWallet: async () => {
    const data = await request<{ wallet: WalletOverview }>('/wallet');
    return data.wallet;
  },
  getAdminWallet: () => request<WalletAdminOverview>('/admin/wallet'),
  updatePricing: (messagesPerUsd: number) => request<{ settings: WalletAdminOverview['settings'] }>('/admin/wallet/settings', {
    method: 'PATCH',
    body: JSON.stringify({ messagesPerUsd }),
  }),
  adjustBalance: (payload: { userId: string; type: 'credit' | 'debit'; amountUsd: number; note?: string }) => request<{ wallet: { tenantId: string; balanceUsd: string } }>('/admin/wallet/adjustments', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
};

export const backendAdminUserService = {
  getUsers: () => request<PlatformUsersOverview>('/admin/users'),
  createUser: (payload: { name: string; email: string; password: string; role: string; tenantId?: string; workspaceName?: string }) => request<{ userId: string }>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  updateUser: (userId: string, payload: { name?: string; role?: string; status?: 'active' | 'inactive'; isPlatformAdmin?: boolean }) => request<{ status: string }>(`/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  }),
  resetPassword: (userId: string, password: string) => request<{ status: string }>(`/admin/users/${userId}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  }),
};

export function mapTenant(tenant: BackendTenant): Tenant {
  const normalizedPlan = tenant.plan.toLowerCase();
  return {
    id: tenant.id,
    name: tenant.name,
    plan: normalizedPlan === 'growth' ? 'Growth' : normalizedPlan === 'scale' ? 'Scale' : 'Starter',
  };
}

export const backendSessionService = {
  getSessions: async () => {
    const data = await request<{ sessions: BackendSession[] }>('/sessions');
    return data.sessions.map(mapSession);
  },
  getSession: async (sessionId: string) => {
    const data = await request<{ session: BackendSession }>(`/sessions/${sessionId}`);
    return mapSession(data.session);
  },
  createSession: async (payload: { name: string; apiAccess: boolean }) => {
    const data = await request<{ session: BackendSession }>('/sessions', { method: 'POST', body: JSON.stringify(payload) });
    return mapSession(data.session);
  },
  getQr: (sessionId: string) => request<{ status: WhatsAppSession['status']; qr: string | null; qrImage: string | null; expiresAt: string | null }>(`/sessions/${sessionId}/qr`),
  reconnect: (sessionId: string) => request<{ status: string }>(`/sessions/${sessionId}/reconnect`, { method: 'POST' }),
  disconnect: (sessionId: string) => request<{ status: string }>(`/sessions/${sessionId}/disconnect`, { method: 'POST' }),
  deleteSession: (sessionId: string) => request<Record<string, never>>(`/sessions/${sessionId}`, { method: 'DELETE' }),
};

export const backendContactService = {
  getContacts: async () => {
    const data = await request<{ contacts: BackendContact[] }>('/contacts');
    return data.contacts.map(mapContact);
  },
  createContact: async (payload: { name: string; phoneNumber: string; email?: string; sessionId?: string; tags: string[]; customFields?: Record<string, string> }) => {
    const data = await request<{ contact: BackendContact }>('/contacts', { method: 'POST', body: JSON.stringify(payload) });
    return mapContact(data.contact);
  },
  syncWhatsAppContacts: (sessionId: string) => request<{ imported: number; cached: number }>('/contacts/sync-whatsapp', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  renameContact: async (id: string, name: string) => {
    const data = await request<{ contact: BackendContact }>(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
    return mapContact(data.contact);
  },
  updateContact: async (id: string, payload: { name?: string; email?: string; sessionId?: string; tags?: string[]; customFields?: Record<string, string>; status?: Contact['status'] }) => {
    const data = await request<{ contact: BackendContact }>(`/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    return mapContact(data.contact);
  },
  deleteContact: (id: string) => request<Record<string, never>>(`/contacts/${id}`, { method: 'DELETE' }),
};

export const backendContactFieldService = {
  getFields: async () => {
    const data = await request<{ fields: BackendContactField[] }>('/contact-fields');
    return data.fields.map(mapContactField);
  },
  createField: async (payload: { key: string; label: string; fieldType: ContactFieldDefinition['fieldType']; required: boolean; defaultValue?: string }) => {
    const data = await request<{ field: BackendContactField }>('/contact-fields', { method: 'POST', body: JSON.stringify(payload) });
    return mapContactField(data.field);
  },
  updateField: async (id: string, payload: { label?: string; fieldType?: ContactFieldDefinition['fieldType']; required?: boolean; defaultValue?: string }) => {
    const data = await request<{ field: BackendContactField }>(`/contact-fields/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    return mapContactField(data.field);
  },
  deleteField: (id: string) => request<Record<string, never>>(`/contact-fields/${id}`, { method: 'DELETE' }),
};

export type WorkspaceSettings = {
  syncContactsEnabled: boolean;
};

export const backendSettingsService = {
  getSettings: () => request<WorkspaceSettings>('/settings'),
  updateSettings: (settings: WorkspaceSettings) => request<WorkspaceSettings>('/settings', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  }),
};

export const backendGroupService = {
  getGroups: async () => {
    const data = await request<{ groups: BackendGroup[] }>('/groups');
    return data.groups.map(mapGroup);
  },
  createGroup: async (payload: { name: string; description?: string; parentId?: string }) => {
    const data = await request<{ group: BackendGroup }>('/groups', { method: 'POST', body: JSON.stringify(payload) });
    return mapGroup(data.group);
  },
  addContacts: (groupId: string, contactIds: string[]) => request<{ added: number }>(`/groups/${groupId}/contacts`, { method: 'POST', body: JSON.stringify({ contactIds }) }),
  removeContact: (groupId: string, contactId: string) => request<Record<string, never>>(`/groups/${groupId}/contacts/${contactId}`, { method: 'DELETE' }),
  deleteGroup: (id: string) => request<Record<string, never>>(`/groups/${id}`, { method: 'DELETE' }),
};

export const backendTemplateService = {
  getTemplates: async () => {
    const data = await request<{ templates: BackendTemplate[] }>('/templates');
    return data.templates.map(mapTemplate);
  },
  createTemplate: async (payload: Omit<MessageTemplate, 'id' | 'tenantId' | 'updatedAt' | 'usageCount'>) => {
    const data = await request<{ template: BackendTemplate }>('/templates', { method: 'POST', body: JSON.stringify(payload) });
    return mapTemplate(data.template);
  },
  updateTemplate: async (id: string, payload: Partial<Omit<MessageTemplate, 'id' | 'tenantId' | 'updatedAt' | 'usageCount'>>) => {
    const data = await request<{ template: BackendTemplate }>(`/templates/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    return mapTemplate(data.template);
  },
  deleteTemplate: (id: string) => request<Record<string, never>>(`/templates/${id}`, { method: 'DELETE' }),
};

export const backendApiKeyService = {
  getApiKeys: async () => {
    const data = await request<{ apiKeys: BackendApiKey[] }>('/api-keys');
    return data.apiKeys.map(mapApiKey);
  },
  createApiKey: async (payload: CreateApiKeyPayload) => {
    const data = await request<{ apiKey: BackendApiKey; secret: string }>('/api-keys', { method: 'POST', body: JSON.stringify(payload) });
    return { record: mapApiKey(data.apiKey), secret: data.secret };
  },
  revokeApiKey: (id: string) => request<Record<string, never>>(`/api-keys/${id}`, { method: 'DELETE' }),
};

export type WebhookPayload = {
  name: string;
  endpointUrl: string;
  events: string[];
  status: Webhook['status'];
};

export const backendWebhookService = {
  getWebhooks: async () => {
    const data = await request<{ webhooks: BackendWebhook[] }>('/webhooks');
    return data.webhooks.map(mapWebhook);
  },
  createWebhook: async (payload: WebhookPayload) => {
    const data = await request<{ webhook: BackendWebhook }>('/webhooks', { method: 'POST', body: JSON.stringify(payload) });
    return mapWebhook(data.webhook);
  },
  updateWebhook: async (id: string, payload: Partial<WebhookPayload>) => {
    const data = await request<{ webhook: BackendWebhook }>(`/webhooks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    return mapWebhook(data.webhook);
  },
  rotateSecret: async (id: string) => {
    const data = await request<{ webhook: BackendWebhook }>(`/webhooks/${id}/rotate-secret`, { method: 'POST' });
    return mapWebhook(data.webhook);
  },
  testWebhook: (id: string) => request<{ delivered: boolean; statusCode: number; responseTimeMs: number }>(`/webhooks/${id}/test`, { method: 'POST' }),
  deleteWebhook: (id: string) => request<Record<string, never>>(`/webhooks/${id}`, { method: 'DELETE' }),
};

export const backendMessageService = {
  getConversations: async () => {
    const data = await request<{ conversations: BackendConversation[] }>('/messages/conversations');
    return data.conversations.map(mapConversation);
  },
  getConversationMessages: async (sessionId: string, participant: string) => {
    const query = new URLSearchParams({ participant });
    const data = await request<{ messages: BackendMessage[] }>(`/messages/conversations/${sessionId}/messages?${query}`);
    return data.messages.map(mapMessage);
  },
  markConversationRead: (sessionId: string, participant: string) => {
    const query = new URLSearchParams({ participant });
    return request<{ updated: number }>(`/messages/conversations/${sessionId}/read?${query}`, { method: 'PATCH' });
  },
  deleteConversation: (sessionId: string, participant: string) => {
    const query = new URLSearchParams({ participant });
    return request<{ deleted: number }>(`/messages/conversations/${sessionId}?${query}`, { method: 'DELETE' });
  },
  replyToConversation: (payload: { sessionId: string; participant: string; text: string }) => request<{ messageId: string; status: string }>('/messages/reply', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  getMessages: async () => {
    const data = await request<{ messages: BackendMessage[] }>('/messages');
    return data.messages.map(mapMessage);
  },
  getScheduledMessages: async () => {
    const data = await request<{ messages: BackendMessage[] }>('/messages/scheduled');
    return data.messages.map(mapMessage);
  },
  cancelScheduledMessage: (messageId: string) => request<{ status: 'cancelled' }>(`/messages/scheduled/${messageId}/cancel`, { method: 'POST' }),
  sendText: (payload: { sessionId: string; to: string; text: string; templateId?: string; scheduledAt?: string; recurrence?: MessageRecurrence; attachment?: File | null; variableValues?: Record<string, string> }) => {
    if (payload.attachment) {
      const form = new FormData();
      form.append('sessionId', payload.sessionId);
      form.append('to', payload.to);
      form.append('text', payload.text);
      if (payload.templateId) form.append('templateId', payload.templateId);
      if (payload.scheduledAt) form.append('scheduledAt', payload.scheduledAt);
      if (payload.recurrence) form.append('recurrence', payload.recurrence);
      if (payload.variableValues && Object.keys(payload.variableValues).length) form.append('variableValues', JSON.stringify(payload.variableValues));
      form.append('attachment', payload.attachment);
      return request<{ messageId: string; status: string; recipientJid: string; providerMessageId: string | null }>('/messages/send', { method: 'POST', body: form });
    }
    return request<{ messageId: string; status: string; recipientJid: string | null; providerMessageId: string | null }>('/messages/send', { method: 'POST', body: JSON.stringify({ sessionId: payload.sessionId, to: payload.to, text: payload.text, templateId: payload.templateId, scheduledAt: payload.scheduledAt, recurrence: payload.recurrence, variableValues: payload.variableValues }) });
  },
};
