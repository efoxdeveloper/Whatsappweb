export type EntityStatus = 'active' | 'inactive';
export type SessionStatus = 'connected' | 'connecting' | 'qr_required' | 'disconnected' | 'failed';

export interface Tenant {
  id: string;
  name: string;
  plan: 'Starter' | 'Growth' | 'Scale';
  logo?: string;
}

export interface Role {
  id: string;
  tenantId: string;
  name: 'Tenant Owner' | 'Administrator' | 'Manager' | 'Agent' | 'API Developer' | 'Viewer';
  permissions: string[];
}

export interface User {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  avatar?: string;
  role: Role['name'];
  status: EntityStatus;
  lastActiveAt: string;
  sessionIds: string[];
  isPlatformAdmin?: boolean;
}

export type WalletTransactionType = 'credit' | 'debit' | 'message_charge' | 'refund';

export interface WalletTransaction {
  id: string;
  type: WalletTransactionType;
  amountUsd: string;
  balanceAfterUsd: string;
  note: string;
  createdAt: string;
  workspaceName?: string;
  targetName?: string | null;
  targetEmail?: string | null;
  createdBy?: string | null;
}

export interface WalletOverview {
  tenantId: string;
  workspaceName: string;
  balanceUsd: string;
  messagesPerUsd: number;
  costPerMessageUsd: string;
  transactions: WalletTransaction[];
}

export interface WalletAdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  tenantId: string;
  workspaceName: string;
  balanceUsd: string;
  registeredAt: string;
  lastLoginAt: string | null;
}

export interface WalletAdminOverview {
  settings: { messagesPerUsd: number; costPerMessageUsd: string; updatedAt: string | null };
  users: WalletAdminUser[];
  transactions: WalletTransaction[];
}

export interface PlatformUser {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: 'owner' | 'admin' | 'manager' | 'agent' | 'viewer';
  status: 'active' | 'inactive';
  isPlatformAdmin: boolean;
  workspaceName: string;
  walletBalanceUsd: string;
  sessionCount: number;
  messageCount: number;
  registeredAt: string;
  lastLoginAt: string | null;
}

export interface PlatformWorkspace {
  id: string;
  name: string;
  userCount: number;
}

export interface PlatformUsersOverview {
  users: PlatformUser[];
  workspaces: PlatformWorkspace[];
}

export interface WhatsAppSession {
  id: string;
  tenantId: string;
  name: string;
  phoneNumber: string;
  description?: string;
  status: SessionStatus;
  apiAccess: boolean;
  messagesToday: number;
  failedToday: number;
  lastConnectedAt: string;
}

export interface Contact {
  id: string;
  tenantId: string;
  sessionId: string;
  name: string;
  phoneNumber: string;
  email?: string;
  groupIds: string[];
  groupName?: string;
  tags: string[];
  customFields?: Record<string, string>;
  lastContactedAt: string;
  status: EntityStatus;
}

export interface ContactFieldDefinition {
  id: string;
  key: string;
  label: string;
  fieldType: 'text' | 'number' | 'date' | 'boolean';
  required: boolean;
  defaultValue?: string;
}

export interface ContactGroup {
  id: string;
  tenantId: string;
  name: string;
  description: string;
  parentId?: string;
  contactIds: string[];
}

export interface Conversation {
  id: string;
  tenantId: string;
  sessionId: string;
  contactId: string;
  contactName: string;
  phoneNumber: string;
  participant?: string;
  sessionName?: string;
  contactEmail?: string;
  contactTags?: string[];
  groupName?: string;
  customFields?: Record<string, string>;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  assignedTo?: string;
  archived: boolean;
  labels: string[];
  deliveryStatus: Message['status'];
}

export type MessageRecurrence = 'once' | 'daily' | 'weekly' | 'monthly';

export interface Message {
  id: string;
  tenantId: string;
  sessionId: string;
  conversationId: string;
  recipientLabel?: string;
  recipientPhone?: string;
  sessionName?: string;
  direction: 'incoming' | 'outgoing';
  type: 'text' | 'image' | 'document' | 'video' | 'audio' | 'sticker' | 'contact' | 'location' | 'reaction' | 'unknown' | 'template';
  content: string;
  attachmentName?: string;
  scheduledAt?: string;
  recurrence?: MessageRecurrence;
  sentAt: string;
  status: 'queued' | 'scheduled' | 'processing' | 'received' | 'sent' | 'delivered' | 'read' | 'failed' | 'cancelled';
}

export interface MessageTemplate {
  id: string;
  tenantId: string;
  name: string;
  category: 'General' | 'Marketing' | 'Transactional' | 'Reminder' | 'Support';
  messageType: 'Text' | 'Image' | 'Document' | 'Video';
  language: string;
  body: string;
  variables: string[];
  updatedAt: string;
  usageCount: number;
  status: 'active' | 'draft' | 'archived';
}

export interface ScheduledMessage {
  id: string;
  tenantId: string;
  sessionId: string;
  recipientLabel: string;
  content: string;
  scheduledAt: string;
  recurrence?: MessageRecurrence;
  status: 'scheduled' | 'processing' | 'sent' | 'cancelled';
}

export interface ApiKey {
  id: string;
  tenantId: string;
  name: string;
  prefix: string;
  description?: string;
  allowedSessionIds: string[];
  permissions: string[];
  createdBy: string;
  lastUsedAt?: string;
  expiresAt?: string;
  status: EntityStatus | 'expired';
  ipRestrictions?: string[];
}

export interface Webhook {
  id: string;
  tenantId: string;
  name: string;
  endpointUrl: string;
  signingSecret: string;
  events: string[];
  status: EntityStatus;
  lastDelivery?: { statusCode: number; responseTimeMs: number; retryCount: number; deliveredAt: string };
}

export interface ActivityLog {
  id: string;
  tenantId: string;
  actor: string;
  action: string;
  detail: string;
  category: 'session' | 'message' | 'contact' | 'security' | 'team';
  createdAt: string;
}
