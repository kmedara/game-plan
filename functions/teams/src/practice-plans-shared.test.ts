/**
 * Practice plans across areas: linking a plan to one event occurrence
 * (schedule), attaching a file and letting teammates download it (media), and
 * the organization's shared library (orgs and teams).
 */

import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAccess, memoryTable } from '../../lib/dynamo/memory-table.js';
import { issueLocalTokens } from '../../lib/auth/local-jwt.js';
import {
  TABLE_PK,
  TABLE_SK,
  orgAdminSk,
  orgMetaSk,
  orgPk,
  planSk,
  profileSk,
  rolePermissionsSk,
  teamMemberSk,
  teamMetaSk,
  teamOrgSk,
  teamPk,
  userPk,
  userTeamSk,
} from '../../lib/dynamo/keys.js';

vi.mock('../../lib/dynamo/access.js', async () => (await import('../../lib/dynamo/memory-table.js')).memoryAccess);
vi.mock('../../lib/fanout-enqueue.js', () => ({ enqueueFanout: async (): Promise<void> => undefined }));

process.env.DYNAMODB_ENDPOINT = 'http://127.0.0.1:8000';
process.env.MEDIA_BUCKET = 'gameplan-media-local';
process.env.MEDIA_PUBLIC_ORIGIN = 'http://127.0.0.1:3000';

const { handler: teams } = await import('./handler.js');
const { handler: orgs } = await import('../../orgs/src/handler.js');
const { handler: schedule } = await import('../../schedule/src/handler.js');
const { handler: media } = await import('../../media/src/handler.js');
const { putLocalObject, resetMediaStore } = await import('../../media/src/media-store.js');

type Caller = { userId: string; token: string };
type Handler = (event: APIGatewayProxyEventV2) => ReturnType<typeof orgs>;

const call = (
  target: Handler,
  caller: Caller,
  method: string,
  path: string,
  body?: unknown,
  query?: Record<string, string>,
) =>
  target({
    version: '2.0',
    rawPath: path,
    rawQueryString: query === undefined ? '' : new URLSearchParams(query).toString(),
    queryStringParameters: query,
    headers: { authorization: `Bearer ${caller.token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
    requestContext: { http: { method, path } },
  } as unknown as APIGatewayProxyEventV2);

const body = <T>(result: { body?: string }): T => JSON.parse(result.body ?? '') as T;

/** A signed-in adult with a profile. */
const person = (displayName: string): Caller => {
  const userId = randomUUID();
  memoryTable.put({
    [TABLE_PK]: userPk(userId),
    [TABLE_SK]: profileSk(),
    userId,
    email: `${userId}@example.com`,
    displayName,
    accountKind: 'adult',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  return { userId, token: issueLocalTokens(userId, `${userId}@example.com`).accessToken };
};

/** Puts someone on a team. */
const join = (teamId: string, caller: Caller, roles: string[]): Caller => {
  memoryTable.put({
    [TABLE_PK]: teamPk(teamId),
    [TABLE_SK]: teamMemberSk(caller.userId),
    teamId,
    userId: caller.userId,
    role: roles[0],
    roles,
    displayName: 'Member',
  });
  memoryTable.put({ [TABLE_PK]: userPk(caller.userId), [TABLE_SK]: userTeamSk(teamId), teamId, role: roles[0], roles });
  return caller;
};

/** A team with a time zone, as the schedule area needs. */
const team = (name: string): string => {
  const teamId = randomUUID();
  memoryTable.put({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: teamMetaSk(), teamId, name, timeZone: 'America/New_York' });
  return teamId;
};

/** Lets coaches on the team write plans. */
const grantCoaches = (teamId: string): void => {
  memoryTable.put({
    [TABLE_PK]: teamPk(teamId),
    [TABLE_SK]: rolePermissionsSk('coach'),
    role: 'coach',
    permissions: ['manage_practice_plans'],
  });
};

type PlanWire = {
  planId: string;
  title: string;
  attachment?: { objectKey: string; fileName: string; contentType: string; bytes: number };
  source?: { orgId: string; entryId: string };
};

const newPlan = async (caller: Caller, teamId: string, title = 'Passing patterns'): Promise<PlanWire> =>
  body<PlanWire>(await call(teams, caller, 'POST', `/teams/${teamId}/practice-plans`, { title, notes: 'Triangles.' }));

beforeEach(() => {
  memoryTable.clear();
  resetMediaStore();
});

describe('practice plan on an event occurrence', () => {
  const STARTS = '2026-09-02T21:00:00.000Z';

  const practice = async (admin: Caller, teamId: string): Promise<string> => {
    const created = await call(schedule, admin, 'POST', `/schedule/teams/${teamId}/events`, {
      eventType: 'practice',
      startsAt: STARTS,
      endsAt: '2026-09-02T22:30:00.000Z',
      recurrence: { frequency: 'WEEKLY', interval: 1, byWeekDay: ['WE'] },
    });
    expect(created.statusCode).toBe(201);
    return body<{ eventId: string }>(created).eventId;
  };

  it('shows the linked plan to every member, and only plan writers change it', async () => {
    const teamId = team('Hawks');
    const admin = join(teamId, person('Ada Admin'), ['team_admin']);
    const player = join(teamId, person('Pia Player'), ['player']);
    const eventId = await practice(admin, teamId);
    const plan = await newPlan(admin, teamId);
    const path = `/schedule/teams/${teamId}/practice-plan`;
    const occurrence = { eventId, occurrenceStartsAt: STARTS };

    const empty = await call(schedule, player, 'GET', path, undefined, occurrence);
    expect(empty.statusCode).toBe(200);
    expect(body<{ plan?: unknown }>(empty).plan).toBeUndefined();

    expect((await call(schedule, player, 'PUT', path, { ...occurrence, planId: plan.planId })).statusCode).toBe(403);
    expect((await call(schedule, admin, 'PUT', path, { ...occurrence, planId: plan.planId })).statusCode).toBe(200);

    const seen = await call(schedule, player, 'GET', path, undefined, occurrence);
    expect(body<{ plan?: PlanWire }>(seen).plan?.title).toBe('Passing patterns');

    // The next week's date has no plan of its own.
    const nextWeek = await call(schedule, player, 'GET', path, undefined, {
      eventId,
      occurrenceStartsAt: '2026-09-09T21:00:00.000Z',
    });
    expect(body<{ plan?: unknown }>(nextWeek).plan).toBeUndefined();

    expect((await call(schedule, admin, 'PUT', path, { ...occurrence, planId: null })).statusCode).toBe(200);
    expect(body<{ plan?: unknown }>(await call(schedule, player, 'GET', path, undefined, occurrence)).plan).toBeUndefined();
  });

  it('refuses a date the series does not have and a plan the team does not have', async () => {
    const teamId = team('Hawks');
    const admin = join(teamId, person('Ada Admin'), ['team_admin']);
    const eventId = await practice(admin, teamId);
    const plan = await newPlan(admin, teamId);
    const path = `/schedule/teams/${teamId}/practice-plan`;

    const offDay = await call(schedule, admin, 'PUT', path, {
      eventId,
      occurrenceStartsAt: '2026-09-03T21:00:00.000Z',
      planId: plan.planId,
    });
    expect(offDay.statusCode).toBeGreaterThanOrEqual(400);
    const missing = await call(schedule, admin, 'PUT', path, { eventId, occurrenceStartsAt: STARTS, planId: 'nope' });
    expect(missing.statusCode).toBe(404);
  });

  it('drops the link when the plan is deleted', async () => {
    const teamId = team('Hawks');
    const admin = join(teamId, person('Ada Admin'), ['team_admin']);
    const eventId = await practice(admin, teamId);
    const plan = await newPlan(admin, teamId);
    const path = `/schedule/teams/${teamId}/practice-plan`;
    const occurrence = { eventId, occurrenceStartsAt: STARTS };
    await call(schedule, admin, 'PUT', path, { ...occurrence, planId: plan.planId });

    expect((await call(teams, admin, 'DELETE', `/teams/${teamId}/practice-plans/${plan.planId}`)).statusCode).toBe(204);
    expect(await memoryAccess.queryBySkPrefix(teamPk(teamId), 'PRACTICE_LINK#')).toHaveLength(0);
    expect(body<{ plan?: unknown }>(await call(schedule, admin, 'GET', path, undefined, occurrence)).plan).toBeUndefined();
  });
});

describe('practice plan attachments', () => {
  /** Signs, "uploads", and attaches a PDF, as the app does. */
  const attach = async (caller: Caller, teamId: string, planId: string) => {
    const signed = await call(media, caller, 'POST', `/media/teams/${teamId}/practice-plans/uploads`, {
      contentType: 'application/pdf',
      contentLength: 64,
    });
    expect(signed.statusCode).toBe(200);
    const { objectKey } = body<{ objectKey: string }>(signed);
    putLocalObject(objectKey, 'application/pdf', Buffer.alloc(64));
    const attached = await call(media, caller, 'PUT', `/media/teams/${teamId}/practice-plans/${planId}/attachment`, {
      objectKey,
      fileName: 'drills.pdf',
    });
    return { objectKey, attached };
  };

  it('stores the real size and type, and lets teammates download the file', async () => {
    const teamId = team('Hawks');
    const admin = join(teamId, person('Ada Admin'), ['team_admin']);
    const player = join(teamId, person('Pia Player'), ['player']);
    const outsider = join(team('Owls'), person('Otto Outsider'), ['team_admin']);
    const plan = await newPlan(admin, teamId);

    const { objectKey, attached } = await attach(admin, teamId, plan.planId);
    expect(attached.statusCode).toBe(200);
    expect(body<PlanWire>(attached).attachment).toEqual({
      objectKey,
      fileName: 'drills.pdf',
      contentType: 'application/pdf',
      bytes: 64,
    });

    const download = { objectKey, teamId };
    expect((await call(media, player, 'GET', '/media/presign-download', undefined, download)).statusCode).toBe(200);
    expect((await call(media, outsider, 'GET', '/media/presign-download', undefined, download)).statusCode).toBe(403);

    const removed = await call(media, admin, 'DELETE', `/media/teams/${teamId}/practice-plans/${plan.planId}/attachment`);
    expect(body<PlanWire>(removed).attachment).toBeUndefined();
    expect((await call(media, player, 'GET', '/media/presign-download', undefined, download)).statusCode).toBe(403);
  });

  it('refuses writers without the grant, a file of the wrong type, and a key someone else uploaded', async () => {
    const teamId = team('Hawks');
    const admin = join(teamId, person('Ada Admin'), ['team_admin']);
    const coach = join(teamId, person('Cole Coach'), ['coach']);
    const plan = await newPlan(admin, teamId);

    const refused = await call(media, coach, 'POST', `/media/teams/${teamId}/practice-plans/uploads`, {
      contentType: 'application/pdf',
      contentLength: 64,
    });
    expect(refused.statusCode).toBe(403);
    const video = await call(media, admin, 'POST', `/media/teams/${teamId}/practice-plans/uploads`, {
      contentType: 'video/mp4',
      contentLength: 64,
    });
    expect(video.statusCode).toBe(400);

    grantCoaches(teamId);
    const { objectKey } = await attach(coach, teamId, plan.planId);
    const stolen = await call(media, admin, 'PUT', `/media/teams/${teamId}/practice-plans/${plan.planId}/attachment`, {
      objectKey,
      fileName: 'mine.pdf',
    });
    expect(stolen.statusCode).toBe(400);
  });
});

describe('organization practice library', () => {
  /** An organization on the organization plan, with two member teams. */
  const club = () => {
    const orgId = randomUUID();
    const owner = person('Olga Owner');
    memoryTable.put({ [TABLE_PK]: orgPk(orgId), [TABLE_SK]: orgMetaSk(), orgId, name: 'Club', ownerId: owner.userId, createdAt: '2026-01-01' });
    memoryTable.put({ [TABLE_PK]: orgPk(orgId), [TABLE_SK]: orgAdminSk(owner.userId), orgId, userId: owner.userId });
    const teamIds = [team('U12'), team('U14')];
    for (const teamId of teamIds) {
      memoryTable.put({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: teamOrgSk(), teamId, orgId });
    }
    const paid = () => {
      memoryTable.put({ [TABLE_PK]: orgPk(orgId), [TABLE_SK]: planSk(), orgId, tier: 'organization', status: 'active' });
      for (const teamId of teamIds) {
        memoryTable.put({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: planSk(), teamId, tier: 'organization', status: 'active', orgId });
      }
    };
    return { orgId, owner, teamIds: teamIds as [string, string], paid };
  };

  it('lets a coach publish a plan and another team copy it as its own', async () => {
    const { orgId, owner, teamIds, paid } = club();
    const [from, to] = teamIds;
    const coach = join(from, person('Cole Coach'), ['coach']);
    const other = join(to, person('Cara Coach'), ['coach']);
    grantCoaches(from);
    grantCoaches(to);
    const plan = await newPlan(join(from, person('Ada Admin'), ['team_admin']), from, 'Rondos');

    const publish = { teamId: from, planId: plan.planId };
    expect((await call(orgs, coach, 'POST', `/orgs/${orgId}/practice-library`, publish)).statusCode).toBe(402);
    paid();
    expect((await call(orgs, other, 'POST', `/orgs/${orgId}/practice-library`, publish)).statusCode).toBe(403);
    const published = await call(orgs, coach, 'POST', `/orgs/${orgId}/practice-library`, publish);
    expect(published.statusCode).toBe(201);
    const entry = body<{ entryId: string; teamName: string; title: string }>(published);
    expect(entry).toMatchObject({ title: 'Rondos', teamName: 'U12' });

    // Editing the team's plan afterwards leaves the library entry alone.
    await call(teams, coach, 'PATCH', `/teams/${from}/practice-plans/${plan.planId}`, { title: 'Rondos v2' });

    const offered = await call(teams, other, 'GET', `/teams/${to}/practice-library`);
    expect(offered.statusCode).toBe(200);
    expect(body<{ orgId: string; entries: { title: string }[] }>(offered)).toMatchObject({
      orgId,
      entries: [{ title: 'Rondos' }],
    });

    const copied = await call(teams, other, 'POST', `/teams/${to}/practice-plans/from-library`, { entryId: entry.entryId });
    expect(copied.statusCode).toBe(201);
    expect(body<PlanWire>(copied)).toMatchObject({ title: 'Rondos', source: { orgId, entryId: entry.entryId } });

    const adminList = await call(orgs, owner, 'GET', `/orgs/${orgId}/practice-library`);
    expect(body<{ entries: unknown[] }>(adminList).entries).toHaveLength(1);
  });

  it('carries the file to the copy, so the other team can download it', async () => {
    const { orgId, teamIds, paid } = club();
    const [from, to] = teamIds;
    paid();
    const admin = join(from, person('Ada Admin'), ['team_admin']);
    const otherAdmin = join(to, person('Otis Admin'), ['team_admin']);
    const player = join(to, person('Pia Player'), ['player']);
    const plan = await newPlan(admin, from);
    const signed = body<{ objectKey: string }>(
      await call(media, admin, 'POST', `/media/teams/${from}/practice-plans/uploads`, {
        contentType: 'image/png',
        contentLength: 32,
      }),
    );
    putLocalObject(signed.objectKey, 'image/png', Buffer.alloc(32));
    await call(media, admin, 'PUT', `/media/teams/${from}/practice-plans/${plan.planId}/attachment`, {
      objectKey: signed.objectKey,
      fileName: 'board.png',
    });

    const download = { objectKey: signed.objectKey, teamId: to };
    expect((await call(media, player, 'GET', '/media/presign-download', undefined, download)).statusCode).toBe(403);

    const entry = body<{ entryId: string }>(
      await call(orgs, admin, 'POST', `/orgs/${orgId}/practice-library`, { teamId: from, planId: plan.planId }),
    );
    await call(teams, otherAdmin, 'POST', `/teams/${to}/practice-plans/from-library`, { entryId: entry.entryId });
    expect((await call(media, player, 'GET', '/media/presign-download', undefined, download)).statusCode).toBe(200);
  });

  it('refuses an entry from another organization', async () => {
    const { orgId, teamIds, paid } = club();
    const [from] = teamIds;
    paid();
    const admin = join(from, person('Ada Admin'), ['team_admin']);
    const plan = await newPlan(admin, from);
    const entry = body<{ entryId: string }>(
      await call(orgs, admin, 'POST', `/orgs/${orgId}/practice-library`, { teamId: from, planId: plan.planId }),
    );

    const elsewhere = club();
    elsewhere.paid();
    const stranger = join(elsewhere.teamIds[0], person('Sid Stranger'), ['team_admin']);
    const copied = await call(teams, stranger, 'POST', `/teams/${elsewhere.teamIds[0]}/practice-plans/from-library`, {
      entryId: entry.entryId,
    });
    expect(copied.statusCode).toBe(404);
  });

  it('lets the publisher or an admin remove an entry, and nobody else', async () => {
    const { orgId, owner, teamIds, paid } = club();
    const [from, to] = teamIds;
    paid();
    const admin = join(from, person('Ada Admin'), ['team_admin']);
    const other = join(to, person('Otis Admin'), ['team_admin']);
    const plan = await newPlan(admin, from);
    const publish = async () =>
      body<{ entryId: string }>(
        await call(orgs, admin, 'POST', `/orgs/${orgId}/practice-library`, { teamId: from, planId: plan.planId }),
      ).entryId;

    const first = await publish();
    expect((await call(orgs, other, 'DELETE', `/orgs/${orgId}/practice-library/${first}`)).statusCode).toBe(403);
    expect((await call(orgs, admin, 'DELETE', `/orgs/${orgId}/practice-library/${first}`)).statusCode).toBe(204);
    const second = await publish();
    expect((await call(orgs, owner, 'DELETE', `/orgs/${orgId}/practice-library/${second}`)).statusCode).toBe(204);
  });
});
