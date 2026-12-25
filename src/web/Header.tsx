import { useEffect, useRef, useState } from 'react';
import type { UserPublic } from '../shared/types';
import type { MetaResponse } from './api';
import { BallMark, BellIcon, CloseIcon, UserIcon } from './icons';
import { initials } from './utils';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface HeaderProps {
  user: UserPublic | null;
  connection: ConnectionState;
  meta: MetaResponse | null;
  alertsOn: boolean;
  onToggleAlerts: () => void;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onLogout: () => void;
}

export function Header({ user, connection, meta, alertsOn, onToggleAlerts, onOpenAuth, onLogout }: HeaderProps) {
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
  const aiLabel = meta?.llm.configured ? `${meta.llm.provider} AI` : 'Instant AI';

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#top" aria-label="Krikbuzz Live home">
          <span className="brand-mark"><BallMark width={26} height={26} /></span>
          <span className="brand-copy">
            <span className="brand-name">krik<span>buzz</span></span>
            <span className="brand-sub">Live match centre</span>
          </span>
        </a>

        <div className="top-actions">
          <span className={`connection-pill connection-${connection}`} role="status" aria-live="polite">
            <span className="connection-dot" aria-hidden="true" />
            <span>{connectionLabel}</span>
          </span>

          <span className="ai-chip" title={meta?.llm.configured ? `LLM: ${meta.llm.provider} / ${meta.llm.model}` : 'No LLM key set. Grounded instant engine is active.'}>
            <span className="ai-chip-dot" aria-hidden="true" />
            <span className="ai-chip-text">{aiLabel}</span>
          </span>

          <button
            type="button"
            className={`icon-button ${alertsOn ? 'is-on' : ''}`}
            aria-pressed={alertsOn}
            aria-label={alertsOn ? 'Turn wicket alerts off' : 'Turn wicket alerts on'}
            title="Wicket alerts"
            onClick={onToggleAlerts}
          >
            <BellIcon width={19} height={19} />
          </button>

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
    </header>
  );
}
