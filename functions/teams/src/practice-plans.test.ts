/**
 * Practice plans: who reads and who writes, the free count cap, partial
 * updates, and link checks.
 */

import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryTable } from '../../lib/dynamo/memory-table.js';
import { issueLocalTokens } from '../../lib/auth/local-jwt.js';
import {
  TABLE_PK,
  TABLE_SK,
  planSk,
  profileSk,
  rolePermissionsSk,
  teamMemberSk,
  teamMetaSk,
  teamPk,
  userPk,
  userTeamSk,
} from '../../lib/dynamo/keys.js';

vi.mock('../../lib/dynamo/access.js', async () => (await import('../../lib/dynamo/memory-table.js')).memoryAccess);

const { handler: teams } = await import('./handler.js');
const { handler: orgs } = await import('../../orgs/src/handler.js');

type Caller = { userId: string; token: string };
type Handler = (event: APIGatewayProxyEventV2) => ReturnType<typeof orgs>;

const call = (target: Handler, caller: Caller, method: string, path: string, body?: unknown) =>
  target({
    version: '2.0',
    rawPath: path,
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

const premium = (teamId: string): void => {
  memoryTable.put({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: planSk(), teamId, tier: 'premium', status: 'active' });
};

const PLAN = { title: 'Ladder drills', durationMinutes: 60, notes: 'Two lines of sprints.' };

type PlanWire = { planId: string; title: string; durationMinutes?: number; notes?: string; link?: string };

describe('practice plans', () => {
  let teamId: string;
  let admin: Caller;

  beforeEach(() => {
    memoryTable.clear();
    teamId = randomUUID();
    memoryTable.put({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: teamMetaSk(), teamId, name: 'Hawks' });
    admin = join(teamId, person('Ada Admin'), ['team_admin']);
  });

  const create = (caller: Caller, input: unknown = PLAN) =>
    call(teams, caller, 'POST', `/teams/${teamId}/practice-plans`, input);

  it('lets every member read the plans but only granted staff write them', async () => {
    const coach = join(teamId, person('Cole Coach'), ['coach']);
    const parent = join(teamId, person('Pat Parent'), ['parent']);

    expect((await create(coach)).statusCode).toBe(403);
    expect((await create(admin)).statusCode).toBe(201);

    memoryTable.put({
      [TABLE_PK]: teamPk(teamId),
      [TABLE_SK]: rolePermissionsSk('coach'),
      role: 'coach',
      permissions: ['manage_practice_plans'],
    });
    expect((await create(coach)).statusCode).toBe(201);

    const list = await call(teams, parent, 'GET', `/teams/${teamId}/practice-plans`);
    expect(list.statusCode).toBe(200);
    expect(body<{ plans: unknown[] }>(list).plans).toHaveLength(2);
  });

  it('keeps non-members out', async () => {
    const stranger = person('Sam Stranger');
    const list = await call(teams, stranger, 'GET', `/teams/${teamId}/practice-plans`);
    expect(list.statusCode).toBe(403);
  });

  it('caps a free team at five plans and lets a paid team go on', async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await create(admin, { title: `Plan ${index}` })).statusCode).toBe(201);
    }
    const sixth = await create(admin, { title: 'Plan 5' });
    expect(sixth.statusCode).toBe(402);
    expect(body<{ error: string }>(sixth).error).toBe('plan_limit_reached');

    premium(teamId);
    expect((await create(admin, { title: 'Plan 5' })).statusCode).toBe(201);
  });

  it('keeps a free team able to edit and delete over the cap', async () => {
    const plans: PlanWire[] = [];
    for (let index = 0; index < 5; index += 1) {
      plans.push(body<PlanWire>(await create(admin, { title: `Plan ${index}` })));
    }
    const first = plans[0]!;

    const edited = await call(teams, admin, 'PATCH', `/teams/${teamId}/practice-plans/${first.planId}`, { title: 'Renamed' });
    expect(edited.statusCode).toBe(200);

    const removed = await call(teams, admin, 'DELETE', `/teams/${teamId}/practice-plans/${first.planId}`);
    expect(removed.statusCode).toBe(204);
  });

  it('changes only the fields sent, and clears a field sent as null', async () => {
    const created = body<PlanWire>(await create(admin));
    const path = `/teams/${teamId}/practice-plans/${created.planId}`;

    const renamed = await call(teams, admin, 'PATCH', path, { title: 'Ladders and cones' });
    expect(body<PlanWire>(renamed)).toMatchObject({
      title: 'Ladders and cones',
      durationMinutes: 60,
      notes: 'Two lines of sprints.',
    });

    const cleared = await call(teams, admin, 'PATCH', path, { notes: null });
    expect(body<PlanWire>(cleared).notes).toBeUndefined();
    expect(body<PlanWire>(cleared).durationMinutes).toBe(60);
  });

  it('rejects an empty patch and a link that is not https', async () => {
    const created = body<PlanWire>(await create(admin));
    const path = `/teams/${teamId}/practice-plans/${created.planId}`;

    expect((await call(teams, admin, 'PATCH', path, {})).statusCode).toBe(400);
    expect((await create(admin, { title: 'Bad link', link: 'javascript:alert(1)' })).statusCode).toBe(400);
    expect((await create(admin, { title: 'Good link', link: 'https://example.com/drills' })).statusCode).toBe(201);
  });

  it('returns not found for a plan the team does not have', async () => {
    const missing = await call(teams, admin, 'GET', `/teams/${teamId}/practice-plans/nope`);
    expect(missing.statusCode).toBe(404);
  });
});
