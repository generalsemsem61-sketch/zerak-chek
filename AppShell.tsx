import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Image as ImageIcon, LayoutGrid, LogIn, LogOut, Menu, MessageSquare, Moon, Plus, Search,
  Settings as SettingsIcon, Activity, Sun, Trash2, Pin, X, Languages, Sparkles,
} from 'lucide-react';
import Logo from './Logo';
import { usePrefs } from '../contexts/PrefsContext';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import type { Conversation } from '../lib/types';

function groupConversations(list: Conversation[]) {
  const today: Conversation[] = [];
  const earlier: Conversation[] = [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (const c of list) {
    if (new Date(c.updated_at) >= start) today.push(c);
    else earlier.push(c);
  }
  return { today, earlier };
}

export default function AppShell() {
  const { t, lang, setLang, resolvedTheme, setTheme } = usePrefs();
  const { user, isGuest, signOut } = useAuth();
  const { conversations, activeId, selectConversation, newConversation, deleteConversation, togglePin, loadingConversations } =
    useWorkspace();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDrawer(false);
  }, [location.pathname]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, search]);

  const { today, earlier } = useMemo(() => groupConversations(filtered), [filtered]);
  const isChat = location.pathname === '/';

  const navItems = [
    { to: '/', icon: MessageSquare, label: t('nav.chat') },
    { to: '/studio', icon: ImageIcon, label: t('nav.studio') },
    { to: '/gallery', icon: LayoutGrid, label: t('nav.gallery') },
    { to: '/settings', icon: SettingsIcon, label: t('nav.settings') },
    { to: '/status', icon: Activity, label: t('nav.status') },
  ];

  const handleNewChat = () => {
    newConversation();
    navigate('/');
  };

  const renderConv = (c: Conversation) => (
    <div
      key={c.id}
      className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm transition ${
        activeId === c.id ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          selectConversation(c.id);
          navigate('/');
        }}
        className="flex-1 truncate text-start"
        title={c.title}
      >
        {c.pinned && <Pin className="me-1 inline size-3 text-gold" />}
        {c.title}
      </button>
      <button
        type="button"
        onClick={() => togglePin(c.id)}
        className="opacity-0 transition group-hover:opacity-100 hover:text-gold"
        aria-label={c.pinned ? t('nav.unpin') : t('nav.pin')}
      >
        <Pin className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={() => deleteConversation(c.id)}
        className="opacity-0 transition group-hover:opacity-100 hover:text-danger"
        aria-label={t('nav.delete')}
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );

  const sidebar = (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex items-center justify-between px-1">
        <Logo />
        <button type="button" className="btn btn-ghost lg:hidden" onClick={() => setDrawer(false)} aria-label={t('common.close')}>
          <X className="size-4" />
        </button>
      </div>

      <button type="button" onClick={handleNewChat} className="btn btn-gold w-full">
        <Plus className="size-4" />
        {t('nav.newChat')}
      </button>

      <nav className="flex flex-col gap-0.5">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
                isActive ? 'bg-surface-2 text-fg font-medium' : 'text-muted hover:bg-surface-2/60 hover:text-fg'
              }`
            }
          >
            <item.icon className="size-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {isChat && (
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('nav.search')}
            className="input ps-8 text-sm"
            aria-label={t('nav.search')}
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pe-1">
        {loadingConversations ? (
          <div className="space-y-2 p-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-7 animate-pulse rounded-lg bg-surface-2/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted">{t('nav.noChats')}</p>
        ) : (
          <div className="space-y-3">
            {today.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{t('nav.today')}</div>
                {today.map(renderConv)}
              </div>
            )}
            {earlier.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{t('nav.earlier')}</div>
                {earlier.map(renderConv)}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-line pt-2">
        {user ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{user.email}</div>
              <div className="text-[11px] text-success">{t('common.free')} · synced</div>
            </div>
            <button type="button" onClick={signOut} className="btn btn-ghost px-2" aria-label={t('nav.signOut')}>
              <LogOut className="size-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-2 px-1">
            <div className="text-[11px] text-muted">{t('nav.guestNote')}</div>
            <button type="button" onClick={() => navigate('/login')} className="btn btn-ghost w-full">
              <LogIn className="size-4" />
              {t('nav.signIn')}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="royal-bg flex h-full">
      <aside className="hidden w-72 shrink-0 border-e border-line bg-surface/50 lg:block">{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="relative z-10 w-72 max-w-[85vw] border-e border-line bg-surface">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-line bg-surface/40 px-3 py-2">
          <button type="button" className="btn btn-ghost px-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Menu">
            <Menu className="size-4" />
          </button>
          <div className="flex-1" />
          <span className="chip hidden sm:inline-flex" title={t('settings.freeBody')}>
            <Sparkles className="size-3 text-gold" />
            {t('status.freeBadge')}
          </span>
          <button
            type="button"
            className="btn btn-ghost px-2"
            onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
            aria-label={t('settings.language')}
            title={t('settings.language')}
          >
            <Languages className="size-4" />
            <span className="text-xs font-semibold">{lang === 'en' ? 'ع' : 'EN'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost px-2"
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label={t('settings.theme')}
            title={t('settings.theme')}
          >
            {resolvedTheme === 'dark' ? <Sun className="size-4 text-gold" /> : <Moon className="size-4 text-accent" />}
          </button>
        </header>
        <main className="min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
