/**
 * The title and body of each offline push.
 *
 * The title names where it is from (the team, the chat, or the sender) and the
 * body says what happened with the details someone needs without opening the
 * app: when, where, how much, and for which child. Times are shown in the
 * team's time zone, as the schedule shows them. Text is English for now.
 */

import type { FanoutJob } from '@gameplan/types';

/** Facts the job does not carry, looked up once per job. */
export type PushContext = {
  teamName?: string;
  /** IANA zone the team's schedule is shown in. */
  timeZone?: string;
  chatName?: string;
  chatKind?: string;
};

/** What the device shows. */
export type PushText = { title: string; body: string };

/** Longest body sent. Phones cut off far sooner; this keeps payloads small. */
const MAX_BODY = 240;

/** Zone used when the team's is unknown or invalid. */
const FALLBACK_ZONE = 'UTC';

/**
 * A zone `Intl` accepts.
 *
 * @param zone - The stored zone.
 * @returns The zone, or UTC when it is missing or unknown.
 */
const usableZone = (zone: string | undefined): string => {
  if (zone === undefined) return FALLBACK_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return FALLBACK_ZONE;
  }
};

/**
 * A clock time such as `6:30 PM`.
 *
 * @param iso - The instant.
 * @param zone - The team's zone.
 * @returns The local time.
 */
export const clockTime = (iso: string, zone?: string): string =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: usableZone(zone) }).format(new Date(iso));

/**
 * A short day such as `Sat, Nov 1`.
 *
 * @param iso - The instant.
 * @param zone - The team's zone.
 * @returns The local day.
 */
export const shortDay = (iso: string, zone?: string): string =>
  new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: usableZone(zone) }).format(
    new Date(iso),
  );

/**
 * A calendar date such as `Fri, Nov 1`.
 *
 * @param date - `YYYY-MM-DD`.
 * @returns The day; the input unchanged when it is not a date.
 */
export const calendarDay = (date: string): string => {
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date : shortDay(parsed.toISOString(), 'UTC');
};

/**
 * Formats minor units as a currency amount.
 *
 * @param cents - Amount in minor units.
 * @param currency - ISO currency code, any case.
 * @returns Text such as `$45.00`.
 */
export const money = (cents: number, currency: string): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);

/**
 * Names in a sentence: `Mo`, `Mo and Ada`, `Mo, Ada, and 2 more`.
 *
 * @param names - Display names.
 * @returns The phrase, or an empty string for none.
 */
export const nameList = (names: readonly string[]): string => {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]}, and ${names.length - 2 === 1 ? '1 more' : `${names.length - 2} more`}`;
};

/**
 * Lead time for reminder text, such as `15 minutes` or `2 hours`.
 *
 * @param minutes - Minutes before the start.
 * @returns The phrase after "starts in".
 */
const leadText = (minutes: number): string =>
  minutes % 60 === 0 ? (minutes === 60 ? '1 hour' : `${minutes / 60} hours`) : `${minutes} minutes`;

/**
 * ` for Mo and Ada` when the push is about someone else, otherwise nothing.
 *
 * @param names - Children the recipient pays or signs for.
 * @returns The phrase with a leading space.
 */
const forWhom = (names: readonly string[] | undefined): string =>
  names !== undefined && names.length > 0 ? ` for ${nameList(names)}` : '';

/**
 * What an attachment-only or poll message says in a push.
 *
 * @param job - The chat message.
 * @returns The text to show.
 */
const messageText = (job: Extract<FanoutJob, { type: 'chat_message' }>): string => {
  if (job.poll !== undefined) return `Poll: ${job.poll.question}`;
  const text = job.body.trim();
  if (text.length > 0) return text;
  const count = job.attachmentKeys?.length ?? 0;
  if (count > 1) return `Sent ${count} photos`;
  return count === 1 ? 'Sent a photo' : 'Sent a message';
};

/**
 * Body for a moved or canceled event.
 *
 * @param job - The move.
 * @param zone - The team's zone.
 * @returns The sentence.
 */
const movedText = (job: Extract<FanoutJob, { type: 'event_moved' }>, zone: string | undefined): string => {
  const which = job.occurrenceStartsAt !== undefined ? `${job.title} on ${shortDay(job.occurrenceStartsAt, zone)}` : job.title;
  if (job.change === 'canceled') return `${which} is canceled`;
  const sameDay =
    job.startsAt !== undefined &&
    job.occurrenceStartsAt !== undefined &&
    shortDay(job.startsAt, zone) === shortDay(job.occurrenceStartsAt, zone);
  const when =
    job.startsAt === undefined
      ? undefined
      : sameDay || job.occurrenceStartsAt === undefined
        ? clockTime(job.startsAt, zone)
        : `${shortDay(job.startsAt, zone)} at ${clockTime(job.startsAt, zone)}`;
  if (job.change === 'time') return when === undefined ? `${which}: time changed` : `${which} now starts ${when}`;
  if (job.change === 'location') return job.location === undefined ? `${which}: location changed` : `${which} moved to ${job.location}`;
  if (when === undefined || job.location === undefined) return `${which}: time and location changed`;
  return `${which} now starts ${when} at ${job.location}`;
};

/**
 * Title and body for a job, or `undefined` for jobs that never push.
 *
 * @param job - The delivery job.
 * @param context - Team and chat facts looked up for the job.
 * @returns What the device shows.
 */
export const pushText = (job: FanoutJob, context: PushContext = {}): PushText | undefined => {
  const team = context.teamName;
  const zone = context.timeZone;
  const text = ((): PushText | undefined => {
    switch (job.type) {
      case 'schedule_changed':
      case 'signups_changed':
      case 'poll_updated':
        return undefined;
      case 'chat_message': {
        const sender = job.senderDisplayName ?? 'Someone';
        const message = messageText(job);
        if (context.chatKind === 'private' || context.chatName === undefined || context.chatName.length === 0) {
          return { title: sender, body: message };
        }
        return { title: context.chatName, body: `${sender}: ${message}` };
      }
      case 'join_requested':
        return { title: job.teamName, body: `${job.requesterDisplayName} asked to join. Tap to review.` };
      case 'event_reminder': {
        const at = clockTime(job.occurrenceStartsAt, zone);
        const where = job.location !== undefined ? ` · ${job.location}` : '';
        const lead = job.kind === 'hour' ? 60 : (job.minutes ?? 60);
        return {
          title: team ?? 'Reminder',
          body:
            job.kind === 'evening'
              ? `${job.title} is tomorrow at ${at}${where}`
              : `${job.title} starts in ${leadText(lead)}, at ${at}${where}`,
        };
      }
      case 'event_moved':
        return { title: team ?? job.title, body: movedText(job, zone) };
      case 'dues_reminder': {
        const what = `${job.title}${forWhom(job.memberNames)}: ${money(job.amountCents, job.currency)}`;
        return {
          title: team !== undefined ? `${team} · Payment due` : 'Payment reminder',
          body:
            job.kind === 'upcoming'
              ? `${what}, due ${calendarDay(job.dueDate)}`
              : job.kind === 'due'
                ? `${what}, due today`
                : `${what}, was due ${calendarDay(job.dueDate)}`,
        };
      }
      case 'waiver_reminder': {
        const what = `${job.title}${forWhom(job.memberNames)}`;
        return {
          title: team !== undefined ? `${team} · Waiver to sign` : 'Waiver to sign',
          body:
            job.kind === 'upcoming'
              ? `Please sign ${what} by ${calendarDay(job.dueDate)}`
              : job.kind === 'due'
                ? `Please sign ${what} today`
                : `${what} was due ${calendarDay(job.dueDate)}. Please sign.`,
        };
      }
      case 'payment_received':
        return {
          title: team !== undefined ? `${team} · Payment received` : 'Payment received',
          body: `${job.memberDisplayName ?? 'A member'} paid ${money(job.amountCents, job.currency)} for ${job.title}`,
        };
    }
  })();
  if (text === undefined) return undefined;
  return { title: text.title.slice(0, 120), body: text.body.slice(0, MAX_BODY) };
};
