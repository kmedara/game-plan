/**
 * Push wording: who it is from, and the when, where, how much, and for whom.
 */

import { describe, expect, it } from 'vitest';
import { ReminderRecipients } from '../../lib/reminder-recipients.js';
import { calendarDay, clockTime, nameList, pushText } from './push-text.js';

const hawks = { teamName: 'Hawks U12', timeZone: 'America/Phoenix' };

describe('push text', () => {
  it('formats times in the team zone and dates as days', () => {
    expect(clockTime('2026-11-01T23:30:00.000Z', 'America/Phoenix')).toBe('4:30 PM');
    expect(clockTime('2026-11-01T23:30:00.000Z', 'Not/AZone')).toBe('11:30 PM');
    expect(calendarDay('2026-11-01')).toBe('Sun, Nov 1');
    expect(nameList(['Mo', 'Ada', 'Lin', 'Sam'])).toBe('Mo, Ada, and 2 more');
    expect(nameList(['Mo', 'Ada'])).toBe('Mo and Ada');
  });

  it('names the sender and the chat, and describes photos and polls', () => {
    const base = { type: 'chat_message' as const, chatId: 'c', messageId: 'm', senderId: 's', senderDisplayName: 'Ada', createdAt: 'x' };
    expect(pushText({ ...base, body: 'Bring water' }, { chatName: 'Hawks U12', chatKind: 'default' })).toEqual({
      title: 'Hawks U12',
      body: 'Ada: Bring water',
    });
    expect(pushText({ ...base, body: 'Hi' }, { chatName: '', chatKind: 'private' })).toEqual({ title: 'Ada', body: 'Hi' });
    expect(pushText({ ...base, body: '', attachmentKeys: ['a', 'b'] }, { chatKind: 'private' })?.body).toBe('Sent 2 photos');
  });

  it('says when and where an event is', () => {
    const reminder = {
      type: 'event_reminder' as const,
      teamId: 't',
      eventId: 'e',
      title: 'Practice',
      occurrenceStartsAt: '2026-11-01T23:30:00.000Z',
      location: 'Field 3',
      userIds: ['u'] as [string],
    };
    expect(pushText({ ...reminder, kind: 'evening' }, hawks)).toEqual({
      title: 'Hawks U12',
      body: 'Practice is tomorrow at 4:30 PM · Field 3',
    });
    expect(pushText({ ...reminder, kind: 'before', minutes: 90 }, hawks)?.body).toBe(
      'Practice starts in 90 minutes, at 4:30 PM · Field 3',
    );
  });

  it('says what changed about a moved or canceled event', () => {
    const moved = { type: 'event_moved' as const, teamId: 't', eventId: 'e', title: 'Practice', occurrenceStartsAt: '2026-11-01T23:30:00.000Z' };
    expect(pushText({ ...moved, change: 'time', startsAt: '2026-11-02T00:00:00.000Z' }, hawks)?.body).toBe(
      'Practice on Sun, Nov 1 now starts 5:00 PM',
    );
    expect(pushText({ ...moved, change: 'both', startsAt: '2026-11-02T23:00:00.000Z', location: 'Field 9' }, hawks)?.body).toBe(
      'Practice on Sun, Nov 1 now starts Mon, Nov 2 at 4:00 PM at Field 9',
    );
    expect(pushText({ ...moved, change: 'location', location: 'Gym' }, hawks)?.body).toBe('Practice on Sun, Nov 1 moved to Gym');
    expect(pushText({ ...moved, change: 'canceled' }, hawks)?.body).toBe('Practice on Sun, Nov 1 is canceled');
    expect(pushText({ ...moved, occurrenceStartsAt: undefined, change: 'location' })).toEqual({
      title: 'Practice',
      body: 'Practice: location changed',
    });
  });

  it('names the team, the amount, the day, and the children on reminders', () => {
    const dues = {
      type: 'dues_reminder' as const,
      teamId: 't',
      chargeId: 'c',
      title: 'Spring dues',
      amountCents: 4500,
      currency: 'usd' as const,
      dueDate: '2026-11-01',
      userIds: ['u'] as [string],
    };
    expect(pushText({ ...dues, kind: 'upcoming', memberNames: ['Mo'] }, hawks)).toEqual({
      title: 'Hawks U12 · Payment due',
      body: 'Spring dues for Mo: $45.00, due Sun, Nov 1',
    });
    expect(pushText({ ...dues, kind: 'overdue' })?.body).toBe('Spring dues: $45.00, was due Sun, Nov 1');

    const waiver = { type: 'waiver_reminder' as const, teamId: 't', waiverId: 'w', title: 'Season release', dueDate: '2026-11-01', userIds: ['u'] as [string] };
    expect(pushText({ ...waiver, kind: 'upcoming', memberNames: ['Ada', 'Mo'] }, hawks)).toEqual({
      title: 'Hawks U12 · Waiver to sign',
      body: 'Please sign Season release for Ada and Mo by Sun, Nov 1',
    });
    expect(pushText({ ...waiver, kind: 'due' }, hawks)?.body).toBe('Please sign Season release today');
  });

  it('groups reminder recipients so nobody sees another family', () => {
    const recipients = new ReminderRecipients();
    recipients.add('adult', 'adult', 'Pat');
    recipients.add('mom', 'kid1', 'Mo');
    recipients.add('dad', 'kid1', 'Mo');
    recipients.add('aunt', 'kid2', 'Lin');
    expect(recipients.groups()).toEqual([
      { userIds: ['adult'] },
      { userIds: ['mom', 'dad'], memberNames: ['Mo'] },
      { userIds: ['aunt'], memberNames: ['Lin'] },
    ]);
  });
});
