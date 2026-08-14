import { useState } from 'react';
import { Navigate, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Header,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuButton,
  HeaderName,
  SideNav,
  SideNavItems,
  SideNavLink,
  SideNavMenu,
  SideNavMenuItem,
  Tooltip,
} from '@carbon/react';
import {
  Activity,
  Api,
  Calendar,
  Chat,
  ChevronLeft,
  ChevronRight,
  Code,
  Dashboard,
  DocumentImport,
  Help,
  Key,
  List,
  Logout,
  Notification,
  Send,
  Settings,
  Template,
  UserAvatar,
  UserMultiple,
  Webhook,
  Wallet,
  WhatsAppLogo,
  type AppIconType,
} from '../components/common/icons';
import { WorkspaceSelector, SessionSelector } from '../components/layout/Selectors';
import WalletBalance from '../components/layout/WalletBalance';
import { useAuthStore, useUiStore } from '../store/appStore';

type NavItem = { label: string; path: string; icon: AppIconType; adminOnly?: boolean };
type NavGroup = { label: string; icon?: AppIconType; items: NavItem[] };

const navGroups: NavGroup[] = [
  { label: 'Communication', items: [
    { label: 'Sessions', path: '/sessions', icon: Api },
  ] },
  { label: 'Messages', icon: Chat, items: [
    { label: 'Send Message', path: '/messages/send', icon: Send },
    { label: 'Templates', path: '/messages/templates', icon: Template },
    { label: 'Scheduled', path: '/messages/scheduled', icon: Calendar },
    { label: 'Inbox', path: '/inbox', icon: Chat },
  ] },
  { label: 'Audience', items: [
    { label: 'Contacts', path: '/contacts', icon: UserMultiple },
    { label: 'Groups', path: '/contacts/groups', icon: List },
    { label: 'Import Contacts', path: '/contacts/import', icon: DocumentImport },
  ] },
  { label: 'Developer', items: [
    { label: 'API Keys', path: '/developer/api-keys', icon: Key },
    { label: 'Webhooks', path: '/developer/webhooks', icon: Webhook },
    { label: 'API Documentation', path: '/developer/docs', icon: Code },
  ] },
  { label: 'Administration', icon: UserAvatar, items: [
    { label: 'Wallet', path: '/wallet', icon: Wallet },
    { label: 'User Management', path: '/admin/users', icon: UserMultiple, adminOnly: true },
    { label: 'Activity Logs', path: '/activity', icon: Activity },
    { label: 'Settings', path: '/settings', icon: Settings },
  ] },
];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.currentUser);
  const signOut = useAuthStore((state) => state.signOut);
  const { sidebarCollapsed, mobileNavOpen, toggleSidebar, setMobileNavOpen } = useUiStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const isActive = (path: string) => location.pathname === path || (path !== '/dashboard' && location.pathname.startsWith(`${path}/`));

  const closeMobile = () => setMobileNavOpen(false);
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  const navigationGroups = navGroups.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => !item.adminOnly || user.isPlatformAdmin)
      .map((item) => item.path === '/wallet' && user.isPlatformAdmin ? { ...item, path: '/admin/wallet' } : item),
  }));

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'app-shell--collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Header aria-label="RelayWA application header" className="app-header">
        <HeaderMenuButton aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'} isActive={mobileNavOpen} onClick={() => setMobileNavOpen(!mobileNavOpen)} />
        <HeaderName as={Link} to="/dashboard" prefix="" className="app-brand">
          <span className="brand-mark" aria-hidden="true"><WhatsAppLogo size={17} /></span>
          <span className="brand-name">RelayWA</span>
        </HeaderName>
        <button className="header-collapse" onClick={toggleSidebar} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
        <div className="app-header__selectors"><SessionSelector /></div>
        <HeaderGlobalBar>
          <div className="app-header__wallet"><WalletBalance /></div>
          <div className="app-header__tenant"><WorkspaceSelector /></div>
          <Tooltip label="Notifications" align="bottom-end"><HeaderGlobalAction aria-label="Notifications"><Notification size={20} /><span className="notification-dot" /></HeaderGlobalAction></Tooltip>
          <Tooltip label="Help center" align="bottom-end"><HeaderGlobalAction aria-label="Help center"><Help size={20} /></HeaderGlobalAction></Tooltip>
          <HeaderGlobalAction aria-label="User menu" className="profile-trigger" onClick={() => setProfileOpen(!profileOpen)}><span className="profile-initials">AM</span></HeaderGlobalAction>
        </HeaderGlobalBar>
        {profileOpen && <div className="profile-menu"><div className="profile-menu__header"><strong>{user.name}</strong><span>{user.email}</span></div><button onClick={() => navigate('/settings')}><UserAvatar size={16} />Profile settings</button><button onClick={() => { signOut(); navigate('/signin'); }}><Logout size={16} />Sign out</button></div>}
      </Header>
      <SideNav aria-label="Primary navigation" className="app-sidenav" expanded={mobileNavOpen || !sidebarCollapsed} isRail={sidebarCollapsed && !mobileNavOpen} isPersistent onOverlayClick={closeMobile}>
        <SideNavItems>
          <SideNavLink as={Link} to="/dashboard" renderIcon={Dashboard} isActive={isActive('/dashboard')} onClick={closeMobile}>Dashboard</SideNavLink>
          {navigationGroups.map((group) => group.icon ? (
            <SideNavMenu key={group.label} title={group.label} renderIcon={group.icon} defaultExpanded>
              {group.items.map((item) => <SideNavMenuItem as={Link} to={item.path} key={item.path} isActive={isActive(item.path)} onClick={closeMobile}>{item.label}</SideNavMenuItem>)}
            </SideNavMenu>
          ) : (
            <div className="nav-group" key={group.label}>
              <div className="nav-group__label">{group.label}</div>
              {group.items.map((item) => <SideNavLink as={Link} to={item.path} key={item.path} renderIcon={item.icon} isActive={isActive(item.path)} onClick={closeMobile}>{item.label}</SideNavLink>)}
            </div>
          ))}
        </SideNavItems>
      </SideNav>
      {mobileNavOpen && <button className="nav-overlay" aria-label="Close navigation" onClick={closeMobile} />}
      <main id="main-content" className="app-main" tabIndex={-1}><Outlet /></main>
    </div>
  );
}
