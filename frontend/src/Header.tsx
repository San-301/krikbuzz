import { useEffect, useRef, useState } from 'react';
import type { UserPublic } from '../../shared/types';
import { BallMark, BellIcon, CloseIcon, DownloadIcon, LockIcon, MoonIcon, SunIcon, UserIcon } from './icons';
import { handleNavClick } from './router';
import { initials } from './utils';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export type NavSection = 'scores' | 'schedule' | 'series' | 'teams' | 'rankings' | 'players' | 'my' | 'admin';

interface HeaderProps {
  user: UserPublic | null;
  /** Null hides the live socket pill on pages without a live match. */
  connection: ConnectionState | null;
  theme: 'light' | 'dark';
  activeNav: NavSection | null;
  /** Null hides the wicket alert bell on pages without a live match. */
  alertMatchLabel: string | null;
  alertsOn: boolean;
  onToggleTheme: () => void;
  onToggleAlerts: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout: () => void;
  /** Shows the Add to home screen button when the app is not already installed. */
  showInstall: boolean;
  onInstall: () => void;
}

export function Header({
  user,
  connection,
  theme,
  activeNav,
  alertMatchLabel,
  alertsOn,
  onToggleTheme,
  onToggleAlerts,
  onOpenAuth,
  onLogout,
  showInstall,
  onInstall,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!user) setMenuOpen(false);
  }, [user]);

  const connectionLabel = connection === 'live' ? 'Live' : connection === 'connecting' ? 'Connecting' : connection === 'reconnecting' ? 'Reconnecting' : 'Offline';
  const navItems: Array<{ id: NavSection; label: string; href: string }> = [
    { id: 'scores', label: 'Live Scores', href: '/scores/live' },
    { id: 'schedule', label: 'Schedule', href: '/schedule' },
    { id: 'series', label: 'Series', href: '/series' },
    { id: 'teams', label: 'Teams', href: '/teams' },
    { id: 'rankings', label: 'Rankings', href: '/rankings' },
    { id: 'players', label: 'Players', href: '/players' },
    { id: 'my', label: 'My Krikbuzz', href: '/my' },
  ];

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="/" aria-label="Krikbuzz Live home" onClick={(event) => handleNavClick(event, '/')}>
          <span className="brand-mark"><BallMark width={26} height={26} /></span>
          <span className="brand-copy">
            <span className="brand-name">krik<span>buzz</span></span>
            <span className="brand-sub">Live match centre</span>
          </span>
        </a>

        <div className="top-actions">
          {connection && (
            <span className={`connection-pill connection-${connection}`} role="status" aria-live="polite" aria-label={connectionLabel} title={connectionLabel}>
              <span className="connection-dot" aria-hidden="true" />
              <span>{connectionLabel}</span>
            </span>
          )}

          <button
            type="button"
            className="icon-button theme-button"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <SunIcon width={19} height={19} /> : <MoonIcon width={19} height={19} />}
          </button>

          {alertMatchLabel && (
            <button
              type="button"
              className={`icon-button ${alertsOn ? 'is-on' : ''}`}
              aria-pressed={alertsOn}
              aria-label={alertsOn ? `Turn wicket alerts off for ${alertMatchLabel}` : `Turn wicket alerts on for ${alertMatchLabel}`}
              title={`Wicket alerts: ${alertMatchLabel}`}
              onClick={onToggleAlerts}
            >
              <BellIcon width={19} height={19} />
            </button>
          )}

          {user ? (
            <div className="user-menu" ref={menuRef}>
              <button
                type="button"
                className="user-chip"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={`Account menu for ${user.name}`}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <span className="avatar avatar-sm">{initials(user.name)}</span>
                <span className="user-chip-name">{user.name.split(' ')[0]}</span>
              </button>
              {menuOpen && (
                <div className="user-popover" role="menu" aria-label="Account">
                  <div className="user-popover-head">
                    <span className="avatar">{initials(user.name)}</span>
                    <div>
                      <div className="user-popover-name">{user.name}</div>
                      <div className="user-popover-email">{user.email}</div>
                      <span className={`role-tag role-${user.role}`}>{user.role}</span>
                    </div>
                  </div>
                  {user.role === 'admin' && (
                    <a
                      className="menu-item"
                      role="menuitem"
                      href="/admin"
                      onClick={(event) => { setMenuOpen(false); handleNavClick(event, '/admin'); }}
                    >
                      <LockIcon width={16} height={16} /> Admin control room
                    </a>
                  )}
                  <button type="button" className="menu-item" role="menuitem" onClick={() => { setMenuOpen(false); onLogout(); }}>
                    <CloseIcon width={16} height={16} /> Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <button type="button" className="button button-ghost button-sm header-login" onClick={() => onOpenAuth('login')}>
                Log in
              </button>
              <button type="button" className="button button-primary button-sm header-signup" onClick={() => onOpenAuth('signup')}>
                <UserIcon width={16} height={16} /> Sign up
              </button>
            </>
          )}
        </div>
      </div>
      <nav className="site-nav" aria-label="Main pages">
        <div className="site-nav-inner">
          {navItems.map((item) => {
            const active = activeNav === item.id;
            return (
              <a
                key={item.id}
                className={`site-nav-link ${active ? 'is-active' : ''}`}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => handleNavClick(event, item.href)}
              >
                {item.label}
              </a>
            );
          })}
          {showInstall && (
            <button type="button" className="site-nav-install" onClick={onInstall}>
              <DownloadIcon width={15} height={15} />
              <span className="install-label-full">Add to home screen</span>
              <span className="install-label-short">Install</span>
            </button>
          )}
        </div>
      </nav>
    </header>
  );
}
