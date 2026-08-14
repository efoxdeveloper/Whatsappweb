import { pool } from './pool.js';

const statements = [
  `create extension if not exists pgcrypto`,
  `create extension if not exists citext`,
  `create table if not exists tenants (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    plan text not null default 'starter',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `alter table tenants add column if not exists sync_contacts_enabled boolean not null default false`,
  `alter table tenants add column if not exists wallet_balance_microusd bigint not null default 0`,
  `create table if not exists users (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    email citext not null unique,
    password_hash text not null,
    role text not null default 'owner',
    status text not null default 'active',
    last_login_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `alter table users add column if not exists is_platform_admin boolean not null default false`,
  `update users set is_platform_admin = true
   where id = (
     select id from users order by last_login_at desc nulls last, created_at asc limit 1
   ) and not exists (select 1 from users where is_platform_admin = true)`,
  `create table if not exists whatsapp_sessions (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    phone_number text,
    status text not null default 'qr_required',
    api_access boolean not null default true,
    qr_code text,
    qr_expires_at timestamptz,
    last_connected_at timestamptz,
    last_disconnected_at timestamptz,
    created_by uuid references users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tenant_id, name)
  )`,
  `create table if not exists contacts (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    phone_number text not null,
    email citext,
    status text not null default 'active',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tenant_id, phone_number)
  )`,
  `alter table contacts add column if not exists session_id uuid references whatsapp_sessions(id) on delete set null`,
  `alter table contacts add column if not exists tags text[] not null default '{}'`,
  `alter table contacts add column if not exists last_contacted_at timestamptz`,
  `alter table contacts add column if not exists custom_fields jsonb not null default '{}'`,
  `create table if not exists contact_field_definitions (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    key text not null,
    label text not null,
    field_type text not null default 'text' check (field_type in ('text', 'number', 'date', 'boolean')),
    required boolean not null default false,
    default_value text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tenant_id, key)
  )`,
  `create index if not exists idx_contact_field_definitions_tenant on contact_field_definitions(tenant_id, created_at)`,
  `insert into contact_field_definitions(tenant_id, key, label)
   select distinct c.tenant_id, field.key, initcap(replace(field.key, '_', ' '))
   from contacts c
   cross join lateral jsonb_object_keys(c.custom_fields) as field(key)
   where field.key ~ '^[a-z][a-z0-9_]{1,59}$'
     and field.key not in ('name', 'phone', 'email')
   on conflict (tenant_id, key) do nothing`,
  `create table if not exists contact_groups (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    parent_id uuid references contact_groups(id) on delete set null,
    name text not null,
    description text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tenant_id, name)
  )`,
  `create table if not exists contact_group_members (
    group_id uuid not null references contact_groups(id) on delete cascade,
    contact_id uuid not null references contacts(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (group_id, contact_id)
  )`,
  `create table if not exists messages (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    session_id uuid not null references whatsapp_sessions(id) on delete cascade,
    contact_id uuid references contacts(id) on delete set null,
    direction text not null check (direction in ('incoming', 'outgoing')),
    recipient_phone text,
    recipient_jid text,
    type text not null default 'text',
    content text not null,
    provider_message_id text,
    status text not null default 'queued',
    error text,
    scheduled_at timestamptz,
    sent_at timestamptz,
    delivered_at timestamptz,
    read_at timestamptz,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists message_templates (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    category text not null default 'General',
    message_type text not null default 'Text',
    language text not null default 'English',
    body text not null,
    variables text[] not null default '{}',
    usage_count integer not null default 0,
    status text not null default 'active',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (tenant_id, name)
  )`,
  `insert into contact_field_definitions(tenant_id, key, label)
   select distinct t.tenant_id, variable.key, initcap(replace(variable.key, '_', ' '))
   from message_templates t
   cross join lateral unnest(t.variables) as variable(key)
   where variable.key ~ '^[a-z][a-z0-9_]{1,59}$'
     and variable.key not in ('name', 'phone', 'email')
   on conflict (tenant_id, key) do nothing`,
  `create table if not exists api_keys (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    key_hash text not null unique,
    prefix text not null,
    scopes text[] not null default '{}',
    status text not null default 'active',
    created_by uuid references users(id) on delete set null,
    created_at timestamptz not null default now(),
    last_used_at timestamptz
  )`,
  `alter table api_keys add column if not exists description text`,
  `alter table api_keys add column if not exists allowed_session_ids uuid[] not null default '{}'`,
  `alter table api_keys add column if not exists expires_at timestamptz`,
  `alter table api_keys add column if not exists ip_restrictions text[] not null default '{}'`,
  `create table if not exists webhooks (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    name text not null,
    endpoint_url text not null,
    signing_secret text not null,
    events text[] not null default '{}',
    status text not null default 'active',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `alter table webhooks add column if not exists last_status_code integer`,
  `alter table webhooks add column if not exists last_response_time_ms integer`,
  `alter table webhooks add column if not exists last_retry_count integer not null default 0`,
  `alter table webhooks add column if not exists last_delivered_at timestamptz`,
  `create table if not exists activity_logs (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid references tenants(id) on delete cascade,
    actor_id uuid references users(id) on delete set null,
    action text not null,
    entity_type text,
    entity_id uuid,
    metadata jsonb not null default '{}',
    created_at timestamptz not null default now()
  )`,
  `create index if not exists idx_users_tenant_id on users(tenant_id)`,
  `create index if not exists idx_sessions_tenant_status on whatsapp_sessions(tenant_id, status)`,
  `create index if not exists idx_contact_groups_tenant_parent on contact_groups(tenant_id, parent_id)`,
  `create index if not exists idx_contact_group_members_contact on contact_group_members(contact_id)`,
  `create index if not exists idx_messages_session_created on messages(session_id, created_at desc)`,
  `create index if not exists idx_messages_conversation_phone
    on messages(tenant_id, session_id, recipient_phone, created_at desc)`,
  `create index if not exists idx_messages_conversation_jid
    on messages(tenant_id, session_id, recipient_jid, created_at desc)`,
  `create unique index if not exists idx_messages_session_provider_id
    on messages(session_id, provider_message_id)
    where provider_message_id is not null`,
  `create index if not exists idx_messages_tenant_created on messages(tenant_id, created_at desc)`,
  `alter table messages add column if not exists scheduled_at timestamptz`,
  `alter table messages add column if not exists sender_name text`,
  `alter table messages add column if not exists recurrence text not null default 'once'`,
  `alter table messages add column if not exists recurrence_started_at timestamptz`,
  `alter table messages add column if not exists created_by uuid references users(id) on delete set null`,
  `do $$ begin
     if not exists (select 1 from pg_constraint where conname = 'messages_recurrence_check') then
       alter table messages add constraint messages_recurrence_check check (recurrence in ('once', 'daily', 'weekly', 'monthly'));
     end if;
   end $$`,
  `create index if not exists idx_messages_scheduled_due on messages(status, scheduled_at) where scheduled_at is not null`,
  `create index if not exists idx_message_templates_tenant_updated on message_templates(tenant_id, updated_at desc)`,
  `create index if not exists idx_activity_tenant_created on activity_logs(tenant_id, created_at desc)`,
  `create table if not exists wallet_settings (
    id boolean primary key default true check (id = true),
    messages_per_usd integer not null default 1000 check (messages_per_usd between 1 and 1000000),
    updated_by uuid references users(id) on delete set null,
    updated_at timestamptz not null default now()
  )`,
  `insert into wallet_settings(id, messages_per_usd) values(true, 1000) on conflict (id) do nothing`,
  `create table if not exists wallet_transactions (
    id uuid primary key default gen_random_uuid(),
    tenant_id uuid not null references tenants(id) on delete cascade,
    target_user_id uuid references users(id) on delete set null,
    transaction_type text not null check (transaction_type in ('credit', 'debit', 'message_charge', 'refund')),
    amount_microusd bigint not null,
    balance_after_microusd bigint not null,
    reference_id uuid,
    related_transaction_id uuid references wallet_transactions(id) on delete set null,
    note text not null default '',
    created_by uuid references users(id) on delete set null,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists idx_wallet_transactions_tenant_created on wallet_transactions(tenant_id, created_at desc)`,
  `create unique index if not exists idx_wallet_transactions_refund_once on wallet_transactions(related_transaction_id) where transaction_type = 'refund'`,
];

export async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('begin');
    for (const statement of statements) await client.query(statement);
    await client.query('commit');
    console.log(`Applied ${statements.length} migration statements`);
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/src/db/migrate.ts') || process.argv[1]?.replaceAll('\\', '/').endsWith('/dist/db/migrate.js')) {
  migrate()
    .then(() => pool.end())
    .catch((error) => {
      console.error(error);
      void pool.end();
      process.exit(1);
    });
}
