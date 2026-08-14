import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { currentUser, sessions, tenants } from '../mocks/data';
import { authApi, mapTenant, type BackendUser } from '../services/backendApi';
import type { Tenant, User, WhatsAppSession } from '../types';

interface TenantState { currentTenant: Tenant; setCurrentTenant: (tenant: Tenant) => void }
interface SessionState { currentSession: WhatsAppSession; setCurrentSession: (session: WhatsAppSession) => void }
interface AuthState {
  currentUser: User | null;
  token: string | null;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (values: { name: string; email: string; password: string }) => Promise<boolean>;
  signOut: () => void;
  syncUser: (user: BackendUser) => void;
}
interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  inboxPanel: 'list' | 'conversation' | 'details';
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setInboxPanel: (panel: UiState['inboxPanel']) => void;
}

export const useTenantStore = create<TenantState>()(persist((set) => ({
  currentTenant: tenants[0], setCurrentTenant: (currentTenant) => set({ currentTenant }),
}), { name: 'relaywa-tenant' }));

export const useSessionStore = create<SessionState>()(persist((set) => ({
  currentSession: sessions[0], setCurrentSession: (currentSession) => set({ currentSession }),
}), { name: 'relaywa-session' }));

const toUser = (user: BackendUser): User => ({
  ...currentUser,
  id: user.id,
  tenantId: user.tenantId,
  name: user.name,
  email: user.email,
  role: user.isPlatformAdmin ? 'Administrator' : user.role === 'owner' ? 'Tenant Owner' : currentUser.role,
  isPlatformAdmin: user.isPlatformAdmin === true,
});

export const useAuthStore = create<AuthState>()(persist((set) => ({
  currentUser: null,
  token: null,
  signIn: async (email, password) => {
    try {
      const result = await authApi.signIn(email, password);
      useTenantStore.getState().setCurrentTenant(mapTenant(result.tenant));
      set({ token: result.token, currentUser: toUser(result.user) });
      return true;
    } catch {
      return false;
    }
  },
  signUp: async ({ name, email, password }) => {
    try {
      const result = await authApi.signUp({ name, email, password });
      useTenantStore.getState().setCurrentTenant(mapTenant(result.tenant));
      set({ token: result.token, currentUser: toUser(result.user) });
      return true;
    } catch {
      return false;
    }
  },
  signOut: () => set({ currentUser: null, token: null }),
  syncUser: (user) => set({ currentUser: toUser(user) }),
}), { name: 'relaywa-auth' }));

export const useUiStore = create<UiState>()(persist((set) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  inboxPanel: 'list',
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setInboxPanel: (inboxPanel) => set({ inboxPanel }),
}), { name: 'relaywa-ui', partialize: (state) => ({ sidebarCollapsed: state.sidebarCollapsed }) }));
