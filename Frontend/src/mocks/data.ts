import type {
  ActivityLog,
  ApiKey,
  Contact,
  ContactGroup,
  Conversation,
  Message,
  MessageTemplate,
  Tenant,
  User,
  Webhook,
  WhatsAppSession,
} from '../types';

export const tenants: Tenant[] = [
  { id: 'tenant-acme', name: 'Acme Fitness', plan: 'Scale' },
  { id: 'tenant-north', name: 'Northstar Retail', plan: 'Growth' },
  { id: 'tenant-clinic', name: 'Cedar Health', plan: 'Starter' },
];

export const currentUser: User = {
  id: 'user-1', tenantId: 'tenant-acme', name: 'Aarav Mehta', email: 'aarav@acmefitness.in',
  role: 'Tenant Owner', status: 'active', lastActiveAt: new Date().toISOString(), sessionIds: ['session-main', 'session-sales'],
};

export const sessions: WhatsAppSession[] = [
  { id: 'session-main', tenantId: 'tenant-acme', name: 'Main Support', phoneNumber: '+91 98765 41001', status: 'connected', apiAccess: true, messagesToday: 842, failedToday: 7, lastConnectedAt: '2026-07-22T08:12:00.000Z' },
  { id: 'session-sales', tenantId: 'tenant-acme', name: 'Sales Desk', phoneNumber: '+91 98765 41002', status: 'connected', apiAccess: true, messagesToday: 416, failedToday: 3, lastConnectedAt: '2026-07-22T06:45:00.000Z' },
  { id: 'session-mumbai', tenantId: 'tenant-acme', name: 'Mumbai Branch', phoneNumber: '+91 98765 41003', status: 'qr_required', apiAccess: false, messagesToday: 0, failedToday: 0, lastConnectedAt: '2026-07-20T12:10:00.000Z' },
  { id: 'session-archive', tenantId: 'tenant-acme', name: 'Legacy Support', phoneNumber: '+91 98765 41004', status: 'disconnected', apiAccess: false, messagesToday: 0, failedToday: 0, lastConnectedAt: '2026-07-15T09:22:00.000Z' },
];

export const groups: ContactGroup[] = [
  { id: 'group-gym', tenantId: 'tenant-acme', name: 'Gym Members', description: 'All enrolled members', contactIds: ['contact-1', 'contact-2', 'contact-3', 'contact-4'] },
  { id: 'group-active', tenantId: 'tenant-acme', parentId: 'group-gym', name: 'Active Members', description: 'Members with a current plan', contactIds: ['contact-1', 'contact-2'] },
  { id: 'group-expiring', tenantId: 'tenant-acme', parentId: 'group-gym', name: 'Expiring This Week', description: 'Renewal outreach for the next seven days', contactIds: ['contact-3'] },
  { id: 'group-expired', tenantId: 'tenant-acme', parentId: 'group-gym', name: 'Expired Members', description: 'Lapsed members for win-back campaigns', contactIds: ['contact-4'] },
  { id: 'group-leads', tenantId: 'tenant-acme', name: 'Leads', description: 'Prospective members', contactIds: ['contact-5', 'contact-6', 'contact-7'] },
  { id: 'group-new', tenantId: 'tenant-acme', parentId: 'group-leads', name: 'New Leads', description: 'Leads added in the last 14 days', contactIds: ['contact-5'] },
  { id: 'group-interested', tenantId: 'tenant-acme', parentId: 'group-leads', name: 'Interested', description: 'Qualified prospects', contactIds: ['contact-6'] },
  { id: 'group-follow', tenantId: 'tenant-acme', parentId: 'group-leads', name: 'Follow-up Required', description: 'Leads awaiting an agent response', contactIds: ['contact-7'] },
];

export const contacts: Contact[] = [
  { id: 'contact-1', tenantId: 'tenant-acme', sessionId: 'session-main', name: 'Priya Sharma', phoneNumber: '+91 99201 11442', email: 'priya.sharma@example.com', groupIds: ['group-gym', 'group-active'], groupName: 'Active Members', tags: ['Premium', 'Morning'], lastContactedAt: '2026-07-22T09:42:00.000Z', status: 'active', customFields: { 'Membership ID': 'AF-10521', Branch: 'Bandra' } },
  { id: 'contact-2', tenantId: 'tenant-acme', sessionId: 'session-main', name: 'Rohan Kapoor', phoneNumber: '+91 98110 22619', email: 'rohan.k@example.com', groupIds: ['group-gym', 'group-active'], groupName: 'Active Members', tags: ['Annual'], lastContactedAt: '2026-07-22T08:18:00.000Z', status: 'active' },
  { id: 'contact-3', tenantId: 'tenant-acme', sessionId: 'session-main', name: 'Meera Iyer', phoneNumber: '+91 98401 77320', email: 'meera.iyer@example.com', groupIds: ['group-gym', 'group-expiring'], groupName: 'Expiring This Week', tags: ['Renewal', 'Yoga'], lastContactedAt: '2026-07-21T15:08:00.000Z', status: 'active' },
  { id: 'contact-4', tenantId: 'tenant-acme', sessionId: 'session-sales', name: 'Kabir Singh', phoneNumber: '+91 98730 11882', email: 'kabir.s@example.com', groupIds: ['group-gym', 'group-expired'], groupName: 'Expired Members', tags: ['Win-back'], lastContactedAt: '2026-07-19T11:34:00.000Z', status: 'inactive' },
  { id: 'contact-5', tenantId: 'tenant-acme', sessionId: 'session-sales', name: 'Ananya Rao', phoneNumber: '+91 99870 44031', email: 'ananya.rao@example.com', groupIds: ['group-leads', 'group-new'], groupName: 'New Leads', tags: ['Website'], lastContactedAt: '2026-07-22T07:01:00.000Z', status: 'active' },
  { id: 'contact-6', tenantId: 'tenant-acme', sessionId: 'session-sales', name: 'Vikram Desai', phoneNumber: '+91 98203 99182', email: 'vikram.d@example.com', groupIds: ['group-leads', 'group-interested'], groupName: 'Interested', tags: ['Trial booked'], lastContactedAt: '2026-07-20T12:45:00.000Z', status: 'active' },
  { id: 'contact-7', tenantId: 'tenant-acme', sessionId: 'session-sales', name: 'Ishita Bose', phoneNumber: '+91 98310 66321', email: 'ishita.b@example.com', groupIds: ['group-leads', 'group-follow'], groupName: 'Follow-up Required', tags: ['Instagram'], lastContactedAt: '2026-07-18T16:12:00.000Z', status: 'active' },
];

export const conversations: Conversation[] = contacts.slice(0, 6).map((contact, index) => ({
  id: `conversation-${index + 1}`, tenantId: contact.tenantId, sessionId: contact.sessionId, contactId: contact.id,
  contactName: contact.name, phoneNumber: contact.phoneNumber,
  lastMessage: ['Yes, please send the renewal link.', 'Can I move my session to 7 PM?', 'Thank you, I received it.', 'What plans are available now?', 'I would like to book a trial.', 'Does the annual plan include yoga?'][index],
  lastMessageAt: `2026-07-22T${String(10 - index).padStart(2, '0')}:${index * 7 + 5}:00.000Z`,
  unreadCount: [2, 0, 1, 0, 4, 0][index], assignedTo: index < 3 ? 'Aarav Mehta' : 'Nisha Patel', archived: false,
  labels: index % 2 ? ['Sales'] : ['Support'], deliveryStatus: index % 3 === 0 ? 'read' : 'delivered',
}));

export const messages: Message[] = [
  { id: 'msg-1', tenantId: 'tenant-acme', sessionId: 'session-main', conversationId: 'conversation-1', direction: 'incoming', type: 'text', content: 'Hi, my membership expires this Friday. Can you help?', sentAt: '2026-07-22T09:31:00.000Z', status: 'read' },
  { id: 'msg-2', tenantId: 'tenant-acme', sessionId: 'session-main', conversationId: 'conversation-1', direction: 'outgoing', type: 'text', content: 'Hi Priya! Your annual plan is eligible for an early renewal discount. I can send you the secure renewal link.', sentAt: '2026-07-22T09:34:00.000Z', status: 'read' },
  { id: 'msg-3', tenantId: 'tenant-acme', sessionId: 'session-main', conversationId: 'conversation-1', direction: 'incoming', type: 'text', content: 'Yes, please send the renewal link.', sentAt: '2026-07-22T09:42:00.000Z', status: 'read' },
  { id: 'msg-4', tenantId: 'tenant-acme', sessionId: 'session-main', conversationId: 'conversation-1', direction: 'outgoing', type: 'document', content: 'Here is your renewal summary and payment link.', attachmentName: 'Acme_Renewal_AF-10521.pdf', sentAt: '2026-07-22T09:43:00.000Z', status: 'delivered' },
];

export const templates: MessageTemplate[] = [
  { id: 'tpl-1', tenantId: 'tenant-acme', name: 'Membership renewal', category: 'Reminder', messageType: 'Text', language: 'English', body: 'Hello {{name}},\n\nYour membership expires on {{expiry_date}}.\n\nContact {{branch_name}} to renew your membership.', variables: ['name', 'expiry_date', 'branch_name'], updatedAt: '2026-07-20T08:00:00.000Z', usageCount: 1264, status: 'active' },
  { id: 'tpl-2', tenantId: 'tenant-acme', name: 'Trial confirmation', category: 'Transactional', messageType: 'Text', language: 'English', body: 'Hi {{name}}, your trial at {{branch_name}} is confirmed for {{trial_time}}.', variables: ['name', 'branch_name', 'trial_time'], updatedAt: '2026-07-18T10:00:00.000Z', usageCount: 638, status: 'active' },
  { id: 'tpl-3', tenantId: 'tenant-acme', name: 'Class schedule update', category: 'General', messageType: 'Image', language: 'English', body: 'Hello {{name}}, here is the updated class schedule for this week.', variables: ['name'], updatedAt: '2026-07-15T12:00:00.000Z', usageCount: 311, status: 'draft' },
];

export const apiKeys: ApiKey[] = [
  { id: 'key-1', tenantId: 'tenant-acme', name: 'Production messaging', prefix: 'rwa_live_8HK2', allowedSessionIds: ['session-main', 'session-sales'], permissions: ['messages.send', 'messages.read', 'contacts.read'], createdBy: 'Aarav Mehta', lastUsedAt: '2026-07-22T09:49:00.000Z', expiresAt: '2027-01-01T00:00:00.000Z', status: 'active' },
  { id: 'key-2', tenantId: 'tenant-acme', name: 'CRM contact sync', prefix: 'rwa_live_2JM9', allowedSessionIds: ['session-main'], permissions: ['contacts.read', 'contacts.write'], createdBy: 'Devansh Shah', lastUsedAt: '2026-07-21T17:14:00.000Z', status: 'active' },
  { id: 'key-3', tenantId: 'tenant-acme', name: 'Legacy automation', prefix: 'rwa_live_7RD4', allowedSessionIds: ['session-archive'], permissions: ['messages.send'], createdBy: 'Aarav Mehta', expiresAt: '2026-06-30T00:00:00.000Z', status: 'expired' },
];

export const webhooks: Webhook[] = [
  { id: 'hook-1', tenantId: 'tenant-acme', name: 'CRM message events', endpointUrl: 'https://api.acmefitness.in/hooks/whatsapp', signingSecret: 'whsec_••••••••2fd1', events: ['message.received', 'message.delivered', 'message.failed'], status: 'active', lastDelivery: { statusCode: 200, responseTimeMs: 182, retryCount: 0, deliveredAt: '2026-07-22T09:51:00.000Z' } },
  { id: 'hook-2', tenantId: 'tenant-acme', name: 'Session monitoring', endpointUrl: 'https://status.acmefitness.in/session-events', signingSecret: 'whsec_••••••••77ab', events: ['session.connected', 'session.disconnected', 'session.qr_updated'], status: 'active', lastDelivery: { statusCode: 502, responseTimeMs: 2000, retryCount: 2, deliveredAt: '2026-07-22T08:14:00.000Z' } },
];

export const activities: ActivityLog[] = [
  { id: 'act-1', tenantId: 'tenant-acme', actor: 'System', action: 'Session connected', detail: 'Main Support is ready to send and receive messages', category: 'session', createdAt: '2026-07-22T08:12:00.000Z' },
  { id: 'act-2', tenantId: 'tenant-acme', actor: 'Aarav Mehta', action: 'API key created', detail: 'Created key Production messaging', category: 'security', createdAt: '2026-07-22T07:34:00.000Z' },
  { id: 'act-3', tenantId: 'tenant-acme', actor: 'Nisha Patel', action: 'Message sent', detail: 'Renewal reminder sent to Active Members', category: 'message', createdAt: '2026-07-22T06:52:00.000Z' },
  { id: 'act-4', tenantId: 'tenant-acme', actor: 'System', action: 'Message failed', detail: 'Recipient number could not be reached', category: 'message', createdAt: '2026-07-22T06:31:00.000Z' },
  { id: 'act-5', tenantId: 'tenant-acme', actor: 'Devansh Shah', action: 'Contacts imported', detail: '248 contacts added from members-july.csv', category: 'contact', createdAt: '2026-07-21T16:18:00.000Z' },
  { id: 'act-6', tenantId: 'tenant-acme', actor: 'Aarav Mehta', action: 'Team member invited', detail: 'Invited kavya@acmefitness.in as Agent', category: 'team', createdAt: '2026-07-21T12:08:00.000Z' },
];

export const teamMembers: User[] = [
  currentUser,
  { id: 'user-2', tenantId: 'tenant-acme', name: 'Nisha Patel', email: 'nisha@acmefitness.in', role: 'Manager', status: 'active', lastActiveAt: '2026-07-22T09:48:00.000Z', sessionIds: ['session-main', 'session-sales'] },
  { id: 'user-3', tenantId: 'tenant-acme', name: 'Devansh Shah', email: 'devansh@acmefitness.in', role: 'API Developer', status: 'active', lastActiveAt: '2026-07-22T08:31:00.000Z', sessionIds: ['session-main'] },
  { id: 'user-4', tenantId: 'tenant-acme', name: 'Kavya Nair', email: 'kavya@acmefitness.in', role: 'Agent', status: 'inactive', lastActiveAt: '2026-07-18T15:20:00.000Z', sessionIds: ['session-main'] },
];
