import { createBrowserRouter, Navigate } from 'react-router-dom';
import AppLayout from '../layouts/AppLayout';
import ApiKeysPage from '../features/api-keys/ApiKeysPage';
import { SignInPage, SignUpPage } from '../features/auth/AuthPages';
import ContactsPage from '../features/contacts/ContactsPage';
import DashboardPage from '../features/dashboard/DashboardPage';
import GroupsPage from '../features/groups/GroupsPage';
import InboxPage from '../features/inbox/InboxPage';
import SendMessagePage from '../features/messages/SendMessagePage';
import {
  ActivityLogsPage,
  ApiDocumentationPage,
  ApiLogsPage,
  ImportContactsPage,
  ScheduledMessagesPage,
  SettingsPage,
  TeamPage,
  WebhooksPage,
} from '../features/misc/MiscPages';
import ConnectSessionPage from '../features/sessions/ConnectSessionPage';
import SessionDetailsPage from '../features/sessions/SessionDetailsPage';
import SessionsPage from '../features/sessions/SessionsPage';
import TemplatesPage from '../features/templates/TemplatesPage';
import { AdminWalletPage, WalletPage } from '../features/wallet/WalletPages';
import AdminUsersPage from '../features/users/AdminUsersPage';

export const router = createBrowserRouter([
  { path: '/signin', element: <SignInPage /> },
  { path: '/signup', element: <SignUpPage /> },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'inbox', element: <InboxPage /> },
      { path: 'sessions', element: <SessionsPage /> },
      { path: 'sessions/connect', element: <ConnectSessionPage /> },
      { path: 'sessions/:sessionId', element: <SessionDetailsPage /> },
      { path: 'messages/send', element: <SendMessagePage /> },
      { path: 'messages/templates', element: <TemplatesPage /> },
      { path: 'messages/scheduled', element: <ScheduledMessagesPage /> },
      { path: 'messages/history', element: <Navigate to="/inbox" replace /> },
      { path: 'contacts', element: <ContactsPage /> },
      { path: 'contacts/groups', element: <GroupsPage /> },
      { path: 'contacts/import', element: <ImportContactsPage /> },
      { path: 'developer/api-keys', element: <ApiKeysPage /> },
      { path: 'developer/webhooks', element: <WebhooksPage /> },
      { path: 'developer/docs', element: <ApiDocumentationPage /> },
      { path: 'developer/logs', element: <ApiLogsPage /> },
      { path: 'team', element: <TeamPage /> },
      { path: 'activity', element: <ActivityLogsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'wallet', element: <WalletPage /> },
      { path: 'admin/wallet', element: <AdminWalletPage /> },
      { path: 'admin/users', element: <AdminUsersPage /> },
      { path: 'admin/user-management', element: <Navigate to="/admin/users" replace /> },
      { path: 'user-management', element: <Navigate to="/admin/users" replace /> },
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
]);
