import { createClient } from 'redis';
import type { MatchEvent } from '../../shared/types';

export type HubListener = (event: MatchEvent, raw: string) => void;

export interface HubSubscription {
  /** Resolves when the underlying pub/sub subscription is ready (immediately for local mode). */
  ready: Promise<void>;
  unsubscribe: () => void;
}

export interface EventHub {
  readonly kind: 'local' | 'redis';
  publish: (event: MatchEvent) => void;
  subscribe: (matchId: string, listener: HubListener) => HubSubscription;
  close: () => Promise<void>;
  /** Present for Redis mode. Used by the shared rate limiter. */
  commandClient?: ReturnType<typeof createClient>;
}

type RedisClient = ReturnType<typeof createClient>;

export class LocalHub implements EventHub {
  readonly kind: 'local' | 'redis' = 'local';
  private listeners = new Map<string, Set<HubListener>>();

  publish(event: MatchEvent): void {
    const raw = JSON.stringify(event);
    this.dispatchLocal(event.matchId, event, raw);
  }

  protected dispatchLocal(matchId: string, event: MatchEvent, raw: string): void {
    const set = this.listeners.get(matchId);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        listener(event, raw);
      } catch (err) {
        console.error('[hub] listener failed:', err);
      }
    }
  }

  subscribe(matchId: string, listener: HubListener): HubSubscription {
    let set = this.listeners.get(matchId);
    if (!set) {
      set = new Set();
      this.listeners.set(matchId, set);
    }
    set.add(listener);
    let active = true;
    return {
      ready: Promise.resolve(),
      unsubscribe: () => {
        if (!active) return;
        active = false;
        const current = this.listeners.get(matchId);
        current?.delete(listener);
        if (current && current.size === 0) this.listeners.delete(matchId);
      },
    };
  }

  async close(): Promise<void> {
    this.listeners.clear();
  }
}

interface RedisChannel {
  listeners: Set<HubListener>;
  ready: Promise<void>;
}

/**
 * Redis pub/sub hub. Every API instance subscribes to the match channel.
 * A ball is published once, and every instance fans it out to its own sockets.
 */
export class RedisHub extends LocalHub {
  readonly kind = 'redis' as const;
  private channels = new Map<string, RedisChannel>();
  private readonly prefix: string;

  private constructor(
    private publisher: RedisClient,
    private subscriber: RedisClient,
    readonly commandClient: RedisClient,
    prefix: string,
  ) {
    super();
    this.prefix = prefix;
  }

  static async connect(url: string, prefix = 'krikbuzz'): Promise<RedisHub> {
    const publisher = createClient({ url });
    const subscriber = createClient({ url });
    const command = createClient({ url });
    publisher.on('error', (err) => console.error('[redis] publisher error:', err.message));
    subscriber.on('error', (err) => console.error('[redis] subscriber error:', err.message));
    command.on('error', (err) => console.error('[redis] command error:', err.message));
    await Promise.all([publisher.connect(), subscriber.connect(), command.connect()]);
    return new RedisHub(publisher, subscriber, command, prefix);
  }

  private channel(matchId: string): string {
    return `${this.prefix}:match:${matchId}`;
  }

  publish(event: MatchEvent): void {
    const raw = JSON.stringify(event);
    this.publisher.publish(this.channel(event.matchId), raw).catch((err) => {
      console.error('[redis] publish failed; delivering locally only:', err);
      this.dispatchLocal(event.matchId, event, raw);
    });
  }

  override subscribe(matchId: string, listener: HubListener): HubSubscription {
    let channel = this.channels.get(matchId);
    if (!channel) {
      const listeners = new Set<HubListener>([listener]);
      const channelName = this.channel(matchId);
      const entry: RedisChannel = {
        listeners,
        ready: Promise.resolve(),
      };
      entry.ready = this.subscriber
        .subscribe(channelName, (raw) => {
          let event: MatchEvent;
          try {
            event = JSON.parse(raw) as MatchEvent;
          } catch {
            console.error('[redis] could not parse match event');
            return;
          }
          const current = this.channels.get(matchId);
          if (!current) return;
          for (const fn of [...current.listeners]) {
            try {
              fn(event, raw);
            } catch (err) {
              console.error('[hub] listener failed:', err);
            }
          }
        })
        .then(() => undefined)
        .catch((err) => {
          console.error('[redis] subscribe failed:', err);
          throw err;
        });
      // Avoid an unhandled rejection before a socket attaches. A socket still awaits `ready`.
      entry.ready.catch(() => undefined);
      this.channels.set(matchId, entry);
      channel = entry;
    } else {
      channel.listeners.add(listener);
    }

    let active = true;
    return {
      ready: channel.ready,
      unsubscribe: () => {
        if (!active) return;
        active = false;
        const current = this.channels.get(matchId);
        if (!current) return;
        current.listeners.delete(listener);
        if (current.listeners.size === 0) {
          this.channels.delete(matchId);
          // Keep the subscription open: resubscribing per socket adds latency and races.
          // A fresh listener set is installed on the next subscribe; the Redis subscription
          // remains and events are ignored until then.
          const entry: RedisChannel = { listeners: new Set(), ready: Promise.resolve() };
          this.channels.set(matchId, entry);
        }
      },
    };
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.publisher.quit(), this.subscriber.quit(), this.commandClient.quit()]);
    await super.close();
  }
}

export async function createHub(redisUrl: string | null): Promise<EventHub> {
  if (!redisUrl) return new LocalHub();
  try {
    const hub = await RedisHub.connect(redisUrl);
    console.log('[krikbuzz] Redis hub connected. WebSocket fan-out is shared across instances.');
    return hub;
  } catch (err) {
    console.warn('[krikbuzz] Redis unavailable; falling back to single-instance local hub:', err instanceof Error ? err.message : err);
    return new LocalHub();
  }
}
