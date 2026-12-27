import { createRequire } from 'node:module';
import { followsMatch } from '../../shared/alerts';
import type { BallEvent, UpcomingFixture } from '../../shared/types';
import type { AppConfig } from './env';
import type { DataStore } from './storage';

// web-push is CommonJS. createRequire works the same under tsx, Vitest and the esbuild bundle.
const webpush = createRequire(import.meta.url)('web-push') as typeof import('web-push');

export interface PushNotifier {
  readonly configured: boolean;
  readonly publicKey: string | null;
  /** Queues a background notification for one wicket. Never blocks the live feed. */
  notifyWicket(ball: BallEvent): void;
  /** Queues a background reminder before an upcoming fixture starts. */
  notifyFixtureReminder(fixture: UpcomingFixture): void;
}

interface PushPayload {
  type: 'wicket' | 'reminder';
  title: string;
  body: string;
  url: string;
  tag: string;
}

interface WicketPayload extends PushPayload {
  type: 'wicket';
}

export interface ReminderPayload extends PushPayload {
  type: 'reminder';
}

/** Reminder text uses only the stored fixture facts. */
export function buildReminderPayload(fixture: UpcomingFixture): ReminderPayload {
  return {
    type: 'reminder',
    title: `Starting soon: ${fixture.homeTeam} vs ${fixture.awayTeam}`,
    body: `${fixture.seriesName} · ${fixture.stage} at ${fixture.venue}. Tap for the match preview.`,
    url: '/scores/upcoming',
    tag: `krikbuzz-reminder-${fixture.id}`,
  };
}

/** Real Web Push sender using VAPID. Browser push services need no developer account. */
export class WebPushNotifier implements PushNotifier {
  readonly configured: boolean;
  readonly publicKey: string | null;

  constructor(private readonly store: DataStore, private readonly config: AppConfig['push']) {
    this.configured = Boolean(config.publicKey && config.privateKey);
    this.publicKey = this.configured ? config.publicKey : null;
    if (this.configured) {
      webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
    }
  }

  notifyWicket(ball: BallEvent): void {
    if (!this.configured || !ball.isWicket) return;
    const payload: WicketPayload = {
      type: 'wicket',
      title: `Wicket! ${ball.dismissedBatter || 'Batter'} is out`,
      body: `${ball.bowler} (${ball.wicketType || 'wicket'}). ${ball.scoreAfter.runs}/${ball.scoreAfter.wickets} after ${ball.scoreAfter.overs} overs.`,
      url: `/?match=${encodeURIComponent(ball.matchId)}`,
      tag: `krikbuzz-wicket-${ball.matchId}-${ball.seq}`,
    };
    void this.deliver(payload, ball.matchId);
  }

  notifyFixtureReminder(fixture: UpcomingFixture): void {
    if (!this.configured) return;
    void this.deliver(buildReminderPayload(fixture), fixture.id);
  }

  private async deliver(payload: PushPayload, targetId: string): Promise<void> {
    let subscriptions;
    try {
      subscriptions = await this.store.listPushSubscriptions();
    } catch (err) {
      console.warn('[push] could not load subscriptions:', err instanceof Error ? err.message : err);
      return;
    }
    const followers = subscriptions.filter((sub) => followsMatch(sub.match_ids, targetId));
    if (followers.length === 0) return;
    const body = JSON.stringify(payload);
    await Promise.allSettled(followers.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 3600, urgency: 'high' },
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // The browser dropped this subscription. Remove it so future wickets stay fast.
          try {
            await this.store.deletePushSubscription(sub.endpoint, sub.user_id);
          } catch {
            // Best effort cleanup. A stale subscription is retried on the next wicket.
          }
          return;
        }
        console.warn(`[push] delivery failed${statusCode ? ` (${statusCode})` : ''}:`, err instanceof Error ? err.message : err);
      }
    }));
  }
}
