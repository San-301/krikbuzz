import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ChatMessage, UserPublic } from '../shared/types';
import { api, ApiError } from './api';
import { ChatIcon, SendIcon } from './icons';
import { initials, shortTime } from './utils';

interface ChatProps {
  matchId: string;
  messages: ChatMessage[];
  user: UserPublic | null;
  token: string | null;
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onMessageSent: (message: ChatMessage) => void;
}

export function Chat({ matchId, messages, user, token, onOpenAuth, onMessageSent }: ChatProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (nearBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  };

  const send = async () => {
    const value = text.trim();
    if (!value || busy) return;
    if (!token || !user) {
      onOpenAuth('login');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.sendChat(matchId, token, value);
      nearBottomRef.current = true;
      setText('');
      onMessageSent(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Your session expired. Log in again to join the chat.');
          onOpenAuth('login');
        } else if (err.status === 422) {
          setError(`Message blocked by AI moderation. ${err.reason || 'Please keep chat respectful.'}`);
        } else if (err.status === 429) {
          const seconds = err.retryAfterMs ? Math.max(1, Math.ceil(err.retryAfterMs / 1000)) : 10;
          setError(`Slow down. You can send 5 messages every 10 seconds. Try again in ${seconds}s.`);
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not send the message. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <section className="panel chat-panel" aria-labelledby="chat-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">In the stands</span>
          <h2 id="chat-title" className="panel-title">Fan chat</h2>
        </div>
        <div className="chat-head-meta">
          <span className="live-mini"><span aria-hidden="true" />Live</span>
          <span className="panel-count">5 msgs / 10s</span>
        </div>
      </div>

      <div
        className="chat-list"
        ref={listRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Fan chat messages"
        tabIndex={0}
      >
        {messages.length === 0 ? (
          <div className="empty-state empty-state-compact chat-empty">
            <span className="empty-chat-icon" aria-hidden="true"><ChatIcon width={22} height={22} /></span>
            <p className="empty-title">No messages yet</p>
            <p className="empty-copy">Start the conversation. Keep it friendly — AI moderation blocks abuse.</p>
          </div>
        ) : (
          messages.map((message) => {
            const mine = user?.id === message.userId;
            return (
              <div key={message.id} className={`chat-message ${mine ? 'is-mine' : ''}`}>
                <span className="avatar avatar-xs" aria-hidden="true">{initials(message.userName)}</span>
                <div className="chat-bubble-wrap">
                  <div className="chat-meta">
                    <span className="chat-author">{mine ? 'You' : message.userName}</span>
                    <time className="chat-time" dateTime={message.createdAt}>{shortTime(message.createdAt)}</time>
                  </div>
                  <div className="chat-bubble">{message.text}</div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && <div className="inline-error chat-error" role="alert">{error}</div>}

      {user && token ? (
        <form className="chat-composer" onSubmit={onSubmit}>
          <label htmlFor="chat-input" className="sr-only">Write a chat message</label>
          <textarea
            id="chat-input"
            className="chat-input"
            rows={2}
            maxLength={500}
            placeholder="Share your read on the match…"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            disabled={busy}
          />
          <div className="chat-composer-foot">
            <span className="char-count" aria-live="off">{text.length}/500</span>
            <button type="submit" className="button button-primary chat-send" disabled={busy || text.trim().length === 0}>
              <SendIcon width={16} height={16} />
              {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      ) : (
        <div className="chat-signin">
          <p>Log in to join the fan chat. Reading is open to everyone.</p>
          <button type="button" className="button button-primary button-sm" onClick={() => onOpenAuth('login')}>
            Log in to chat
          </button>
        </div>
      )}
    </section>
  );
}
