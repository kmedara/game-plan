/**
 * Guardian links from the app: listing a family, inviting, accepting,
 * declining, and a guardian answering an RSVP for a child.
 */

import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { issueLocalTokens } from './auth/local-jwt.js';
import { memoryTable } from './dynamo/memory-table.js';
import {
  TABLE_PK,
  TABLE_SK,
  childSk,
  eventSk,
  guardianSk,
  profileSk,
  teamMemberSk,
  teamMetaSk,
  teamPk,
  userPk,
  userTeamSk,
} from './dynamo/keys.js';

vi.mock('./dynamo/access.js', async () => (await import('./dynamo/memory-table.js')).memoryAccess);
vi.mock('./fanout-enqueue.js', () => ({
  enqueueFanout: async (): Promise<void> => undefined,
  resetFanoutSqsClient: (): void => undefined,
}));
vi.mock('./auth/profile.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('./auth/profile.js')>();
  return {
    ...original,
    findProfileByEmail: async (email: string) => {
      const userId = email.split('@')[0] ?? '';
      return original.getProfile(userId);
    },
  };
});

const { handler: identity } = await import('../identity/src/handler.js');
const { handler: schedule } = await import('../schedule/src/handler.js');
const { handler: teams } = await import('../teams/src/handler.js');

type Handler = (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyStructuredResultV2>;

const call = async (handle: Handler, method: string, path: string, userId: string, body?: unknown) => {
  const [rawPath = path, rawQueryString] = path.split('?');
  const result = await handle({
    version: '2.0',
    rawPath,
    ...(rawQueryString !== undefined
      ? { rawQueryString, queryStringParameters: Object.fromEntries(new URLSearchParams(rawQueryString)) }
      : {}),
    headers: {
      authorization: `Bearer ${issueLocalTokens(userId, `${userId}@example.com`).accessToken}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: { http: { method, path: rawPath } },
  } as unknown as APIGatewayProxyEventV2);
  return { status: result.statusCode, body: result.body ? (JSON.parse(String(result.body)) as Record<string, unknown>) : {} };
};

const profile = (userId: string, accountKind: 'adult' | 'minor'): void => {
  memoryTable.put({
    [TABLE_PK]: userPk(userId),
    [TABLE_SK]: profileSk(),
    userId,
    email: `${userId}@example.com`,
    displayName: `Name ${userId}`,
    accountKind,
    createdAt: '2026-01-01T00:00:00.000Z',
  });
};

const member = (userId: string, role: string): void => {
  memoryTable.put({ [TABLE_PK]: teamPk('t1'), [TABLE_SK]: teamMemberSk(userId), userId, role });
  memoryTable.put({ [TABLE_PK]: userPk(userId), [TABLE_SK]: userTeamSk('t1'), teamId: 't1', role });
};

const link = async (): Promise<void> => {
  const invite = await call(identity, 'POST', '/identity/guardians', 'kid', { email: 'mom@example.com' });
  expect(invite.status).toBe(201);
  const accepted = await call(identity, 'POST', `/identity/guardians/${String(invite.body.inviteId)}/accept`, 'mom');
  expect(accepted.status).toBe(200);
};

describe('guardian family', () => {
  beforeEach(() => {
    memoryTable.clear();
    profile('mom', 'adult');
    profile('kid', 'minor');
    profile('stranger', 'adult');
    memoryTable.put({ [TABLE_PK]: teamPk('t1'), [TABLE_SK]: teamMetaSk(), teamId: 't1', name: 'Hawks', timeZone: 'UTC' });
    member('kid', 'player');
  });

  it('shows a pending invite to both sides, then the link with the child’s teams', async () => {
    const invite = await call(identity, 'POST', '/identity/guardians', 'kid', { email: 'mom@example.com' });
    expect(invite.status).toBe(201);
    expect((await call(identity, 'POST', '/identity/guardians', 'kid', { email: 'mom@example.com' })).status).toBe(409);

    const kidView = await call(identity, 'GET', '/identity/guardians', 'kid');
    expect(kidView.body.sentInvites).toEqual([
      { inviteId: invite.body.inviteId, minorId: 'kid', adultId: 'mom', email: 'mom@example.com' },
    ]);
    const momView = await call(identity, 'GET', '/identity/guardians', 'mom');
    expect(momView.body.receivedInvites).toEqual([
      { inviteId: invite.body.inviteId, minorId: 'kid', adultId: 'mom', minorName: 'Name kid' },
    ]);

    await call(identity, 'POST', `/identity/guardians/${String(invite.body.inviteId)}/accept`, 'mom');
    const linked = await call(identity, 'GET', '/identity/guardians', 'mom');
    expect(linked.body).toEqual({
      guardians: [],
      children: [{ userId: 'kid', displayName: 'Name kid', teamIds: ['t1'] }],
      sentInvites: [],
      receivedInvites: [],
    });
    expect((await call(identity, 'GET', '/identity/guardians', 'kid')).body.guardians).toEqual([
      { userId: 'mom', displayName: 'Name mom' },
    ]);
  });

  it('lets the adult decline and the minor withdraw, but nobody else', async () => {
    const first = await call(identity, 'POST', '/identity/guardians', 'kid', { email: 'mom@example.com' });
    const path = `/identity/guardians/invites/${String(first.body.inviteId)}`;
    expect((await call(identity, 'DELETE', path, 'stranger')).status).toBe(404);
    expect((await call(identity, 'DELETE', path, 'mom')).status).toBe(204);
    expect((await call(identity, 'GET', '/identity/guardians', 'kid')).body.sentInvites).toEqual([]);

    const second = await call(identity, 'POST', '/identity/guardians', 'kid', { email: 'mom@example.com' });
    expect((await call(identity, 'DELETE', `/identity/guardians/invites/${String(second.body.inviteId)}`, 'kid')).status).toBe(
      204,
    );
    expect((await call(identity, 'GET', '/identity/guardians', 'mom')).body.receivedInvites).toEqual([]);
  });
});

describe('guardian RSVP for a child', () => {
  const body = { eventId: 'e1', occurrenceStartsAt: '2026-09-02T17:00:00.000Z', status: 'not_going' };

  beforeEach(async () => {
    memoryTable.clear();
    profile('mom', 'adult');
    profile('kid', 'minor');
    profile('other', 'adult');
    memoryTable.put({ [TABLE_PK]: teamPk('t1'), [TABLE_SK]: teamMetaSk(), teamId: 't1', name: 'Hawks', timeZone: 'UTC' });
    memoryTable.put({
      [TABLE_PK]: teamPk('t1'),
      [TABLE_SK]: eventSk('e1'),
      eventId: 'e1',
      teamId: 't1',
      eventType: 'practice',
      title: 'Practice',
      startsAt: '2026-09-02T17:00:00.000Z',
      createdBy: 'mom',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    member('kid', 'player');
    member('mom', 'parent');
    member('other', 'parent');
    await link();
  });

  it('records the guardian who answered, and the child can still change it', async () => {
    const saved = await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'mom', { ...body, forUserId: 'kid' });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ userId: 'kid', status: 'not_going', setBy: 'mom' });

    const window = '?from=2026-09-01T00:00:00.000Z&to=2026-09-30T23:59:59.999Z';
    const listed = await call(schedule, 'GET', `/schedule/teams/t1${window}`, 'kid');
    expect((listed.body.occurrences as Array<{ rsvps: unknown }>)[0]?.rsvps).toEqual([
      { userId: 'kid', status: 'not_going', setBy: 'mom' },
    ]);

    const own = await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'kid', { ...body, status: 'going' });
    expect(own.body).toMatchObject({ userId: 'kid', status: 'going' });
    expect(own.body.setBy).toBeUndefined();
  });

  it('refuses an adult who is not the child’s guardian', async () => {
    const refused = await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'other', { ...body, forUserId: 'kid' });
    expect(refused.status).toBe(403);
  });

  it('refuses a child who is not on the team', async () => {
    profile('kid2', 'minor');
    memoryTable.put({ [TABLE_PK]: userPk('kid2'), [TABLE_SK]: guardianSk('mom'), adultId: 'mom', minorId: 'kid2' });
    memoryTable.put({ [TABLE_PK]: userPk('mom'), [TABLE_SK]: childSk('kid2'), adultId: 'mom', minorId: 'kid2' });
    const refused = await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'mom', { ...body, forUserId: 'kid2' });
    expect(refused).toMatchObject({ status: 400, body: { error: 'rsvp_member_not_found' } });
  });
});

describe('guardian who is not on the child’s team', () => {
  const body = { eventId: 'e1', occurrenceStartsAt: '2026-09-02T17:00:00.000Z', status: 'going' };
  const window = '?from=2026-09-01T00:00:00.000Z&to=2026-09-30T23:59:59.999Z';

  beforeEach(async () => {
    memoryTable.clear();
    profile('mom', 'adult');
    profile('kid', 'minor');
    profile('other', 'adult');
    memoryTable.put({ [TABLE_PK]: teamPk('t1'), [TABLE_SK]: teamMetaSk(), teamId: 't1', name: 'Hawks', timeZone: 'UTC' });
    memoryTable.put({
      [TABLE_PK]: teamPk('t1'),
      [TABLE_SK]: eventSk('e1'),
      eventId: 'e1',
      teamId: 't1',
      eventType: 'practice',
      title: 'Practice',
      startsAt: '2026-09-02T17:00:00.000Z',
      createdBy: 'kid',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    member('kid', 'player');
    await link();
  });

  it('lists the child’s team, reads its schedule, and answers only for the child', async () => {
    expect((await call(teams, 'GET', '/teams/family', 'mom')).body).toEqual({
      teams: [{ teamId: 't1', name: 'Hawks', timeZone: 'UTC', childIds: ['kid'] }],
    });
    expect((await call(schedule, 'GET', `/schedule/teams/t1${window}`, 'mom')).status).toBe(200);
    expect((await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'mom', { ...body, forUserId: 'kid' })).body).toMatchObject({
      userId: 'kid',
      setBy: 'mom',
    });
    expect((await call(schedule, 'PUT', '/schedule/teams/t1/rsvps', 'mom', body)).status).toBe(403);
  });

  it('drops a team from the family list once the parent joins it', async () => {
    member('mom', 'parent');
    expect((await call(teams, 'GET', '/teams/family', 'mom')).body).toEqual({ teams: [] });
  });

  it('keeps an unlinked adult out', async () => {
    expect((await call(schedule, 'GET', `/schedule/teams/t1${window}`, 'other')).status).toBe(403);
    expect((await call(teams, 'GET', '/teams/family', 'other')).body).toEqual({ teams: [] });
  });
});
