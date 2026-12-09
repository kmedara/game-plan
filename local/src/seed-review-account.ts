/**
 * Creates a store-review account that can reach every feature.
 *
 * Google Play and App Store review need a sign-in that works without an
 * invite or an emailed code. This script, run once per environment with that
 * account's AWS credentials:
 *
 * 1. Creates a confirmed Cognito user with a permanent password (no email is sent).
 * 2. Writes an adult profile, so the app skips profile completion.
 * 3. Gives a new organization a complimentary organization plan (no Stripe
 *    subscription), so every paid and organization feature is on.
 * 4. Signs in through the real API and builds demo content: a team in that
 *    organization, a recurring practice, a game, a meeting, an RSVP, chat
 *    messages, a poll, a practice plan published to the organization library,
 *    an organization waiver template, a team waiver, and an announcement.
 *
 * Usage, from the repository root:
 *
 *   REVIEW_EMAIL=review@example.com REVIEW_PASSWORD='...' \
 *   API_BASE_URL=https://<domain>/api USER_POOL_ID=us-east-1_xxx \
 *   npx tsx local/src/seed-review-account.ts
 *
 * Running it again resets the password and keeps existing content. Team dues
 * need the team's Stripe payout account, so they are left for staff to set up.
 */

import { createHash } from 'node:crypto';
import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import { getProfile, putProfile } from '../../functions/lib/auth/profile.js';
import { getItem, orgPk, planSk, putItem, TABLE_PK, TABLE_SK } from '../../functions/lib/dynamo/index.js';

if (process.env.DYNAMODB_ENDPOINT !== undefined && process.env.DYNAMODB_ENDPOINT.trim() !== '') {
  console.warn(`DYNAMODB_ENDPOINT is set (${process.env.DYNAMODB_ENDPOINT}); writing there, not to AWS.`);
}

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (value === undefined || value === '') {
    console.error(`Set ${name}.`);
    process.exit(1);
  }
  return value;
};

const email = required('REVIEW_EMAIL').toLowerCase();
const password = required('REVIEW_PASSWORD');
const apiBase = required('API_BASE_URL').replace(/\/+$/u, '');
const userPoolId = required('USER_POOL_ID');
const region = process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION ?? userPoolId.split('_')[0] ?? 'us-east-1';

const FIRST_NAME = 'Jordan';
const LAST_NAME = 'Reviewer';
const BIRTHDAY = '1988-04-12';
const ORG_NAME = 'Lakeside Youth Soccer Club';
const TEAM_NAME = 'Lakeside U14 Lions';
const TIME_ZONE = 'America/Chicago';

const cognito = new CognitoIdentityProviderClient({ region });

/** Creates or updates the Cognito user and returns its `sub`. */
const ensureCognitoUser = async (): Promise<string> => {
  const attributes = [
    { Name: 'email', Value: email },
    { Name: 'email_verified', Value: 'true' },
    { Name: 'name', Value: `${FIRST_NAME} ${LAST_NAME}` },
  ];
  let sub: string | undefined;
  try {
    const existing = await cognito.send(new AdminGetUserCommand({ UserPoolId: userPoolId, Username: email }));
    sub = existing.UserAttributes?.find((a) => a.Name === 'sub')?.Value;
    await cognito.send(
      new AdminUpdateUserAttributesCommand({
        UserPoolId: userPoolId,
        Username: email,
        UserAttributes: [{ Name: 'email_verified', Value: 'true' }],
      }),
    );
    console.info(`cognito: kept ${email}`);
  } catch (error) {
    if (!(error instanceof UserNotFoundException)) throw error;
    const created = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: userPoolId,
        Username: email,
        UserAttributes: attributes,
        MessageAction: 'SUPPRESS',
      }),
    );
    sub = created.User?.Attributes?.find((a) => a.Name === 'sub')?.Value;
    console.info(`cognito: created ${email}`);
  }
  await cognito.send(
    new AdminSetUserPasswordCommand({ UserPoolId: userPoolId, Username: email, Password: password, Permanent: true }),
  );
  if (sub === undefined) throw new Error('cognito user has no sub');
  return sub;
};

/** Writes the adult profile the API expects at sign-in. */
const ensureProfile = async (userId: string): Promise<void> => {
  const existing = await getProfile(userId);
  await putProfile({
    ...existing,
    userId,
    email,
    displayName: `${FIRST_NAME} ${LAST_NAME}`,
    firstName: FIRST_NAME,
    lastName: LAST_NAME,
    accountKind: 'adult',
    birthday: existing?.birthday ?? BIRTHDAY,
  });
  console.info(`profile: ${existing === undefined ? 'created' : 'updated'} ${userId}`);
};

let accessToken = '';

/** Calls the deployed API as the review account. */
const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const payload = body === undefined ? '' : JSON.stringify(body);
  const response = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-refresh-delivery': 'body',
      // CloudFront signs requests to the function URLs without hashing the body,
      // so the caller sends the hash (as the app does in @gameplan/session).
      'x-amz-content-sha256': createHash('sha256').update(payload).digest('hex'),
      ...(accessToken !== '' ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body !== undefined ? { body: payload } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text}`);
  return (text === '' ? undefined : JSON.parse(text)) as T;
};

/** Runs one demo step; a failure is reported and the rest still run. */
const step = async <T>(label: string, run: () => Promise<T>): Promise<T | undefined> => {
  try {
    const result = await run();
    console.info(`ok: ${label}`);
    return result;
  } catch (error) {
    console.warn(`skipped: ${label}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
};

/** `days` from today at an hour in Chicago winter time (UTC-6), as an ISO string. Close enough for demo data. */
const at = (days: number, hourLocal: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hourLocal + 6, 0, 0, 0);
  return d.toISOString();
};

const dateOnly = (days: number): string => at(days, 12).slice(0, 10);

const main = async (): Promise<void> => {
  const userId = await ensureCognitoUser();
  await ensureProfile(userId);

  const session = await call<{ accessToken: string }>('POST', '/identity/login', { email, password });
  accessToken = session.accessToken;
  console.info('api: signed in');

  const { teams } = await call<{ teams: { teamId: string; name: string; defaultChatId?: string }[] }>('GET', '/teams');
  if (teams.some((team) => team.name === TEAM_NAME)) {
    console.info(`content: ${TEAM_NAME} already exists; password reset only.`);
    return;
  }

  // Organization with a complimentary plan. No Stripe subscription or billing row,
  // so seat syncing and webhooks leave it alone.
  const org = await call<{ orgId: string }>('POST', '/orgs', { name: ORG_NAME });
  const planRow = await getItem(orgPk(org.orgId), planSk());
  if (planRow === undefined) {
    await putItem({
      [TABLE_PK]: orgPk(org.orgId),
      [TABLE_SK]: planSk(),
      orgId: org.orgId,
      tier: 'organization',
      status: 'active',
      updatedAt: new Date().toISOString(),
    });
  }
  console.info(`org: ${ORG_NAME} (${org.orgId}) on the organization plan`);

  const team = await call<{ teamId: string; defaultChatId?: string }>('POST', '/teams', {
    name: TEAM_NAME,
    timeZone: TIME_ZONE,
    sport: 'Soccer',
  });
  const { teamId } = team;
  console.info(`team: ${TEAM_NAME} (${teamId})`);

  // Joining the paid organization copies its plan onto the team.
  await step('team joins organization', async () => {
    await call('POST', `/orgs/${org.orgId}/teams/${teamId}`);
    await call('POST', `/orgs/${org.orgId}/teams/${teamId}/accept`);
  });

  const practice = await step('weekly practice', () =>
    call<{ eventId: string; startsAt: string }>('POST', `/schedule/teams/${teamId}/events`, {
      eventType: 'practice',
      title: 'Team practice',
      startsAt: at(1, 17),
      endsAt: at(1, 18),
      location: 'Lakeside Park, Field 3',
      notes: 'Bring shin guards and a full water bottle.',
      recurrence: { frequency: 'WEEKLY', count: 12 },
    }),
  );
  if (practice !== undefined) {
    await step('RSVP going', () =>
      call('PUT', `/schedule/teams/${teamId}/rsvps`, {
        eventId: practice.eventId,
        occurrenceStartsAt: practice.startsAt,
        status: 'going',
      }),
    );
  }
  await step('home game', () =>
    call('POST', `/schedule/teams/${teamId}/events`, {
      eventType: 'game',
      startsAt: at(5, 10),
      endsAt: at(5, 12),
      location: 'Lakeside Park, Field 1',
      opponentName: 'Riverside FC',
      side: 'home',
    }),
  );
  await step('parent meeting', () =>
    call('POST', `/schedule/teams/${teamId}/events`, {
      eventType: 'meeting',
      title: 'Season kickoff parent meeting',
      startsAt: at(3, 19),
      endsAt: at(3, 20),
      location: 'Lakeside Community Center, Room B',
    }),
  );

  const chatId = team.defaultChatId;
  if (chatId !== undefined) {
    await step('chat messages', async () => {
      await call('POST', `/chat/${chatId}/messages`, { body: 'Welcome to the Lakeside U14 Lions! Schedule is up.' });
      await call('POST', `/chat/${chatId}/messages`, { body: 'Remember to RSVP for practice so we can plan drills.' });
    });
    await step('poll', () =>
      call('POST', `/chat/${chatId}/polls`, {
        question: 'Which color for the new away kit?',
        options: ['Navy', 'White', 'Gold'],
        multiple: false,
      }),
    );
  }

  const plan = await step('practice plan', () =>
    call<{ planId: string }>('POST', `/teams/${teamId}/practice-plans`, {
      title: 'Passing and possession',
      durationMinutes: 75,
      notes: 'Warm-up 10 min, rondos 20 min, 4v4 possession 25 min, scrimmage 20 min.',
    }),
  );
  if (plan !== undefined) {
    await step('publish plan to org library', () =>
      call('POST', `/orgs/${org.orgId}/practice-library`, { teamId, planId: plan.planId }),
    );
  }

  await step('org waiver template', () =>
    call('POST', `/orgs/${org.orgId}/waiver-templates`, {
      title: 'Club participation waiver',
      body: 'I understand that soccer involves physical activity and agree to the club code of conduct.',
      audience: ['player'],
    }),
  );
  await step('team waiver', () =>
    call('POST', `/teams/${teamId}/waivers`, {
      title: 'Photo release',
      body: 'Team photos may be shared in the team album and chat.',
      audience: ['player'],
      dueDate: dateOnly(14),
    }),
  );
  await step('org announcement', () =>
    call('POST', `/orgs/${org.orgId}/announcements`, { body: 'Registration for spring season opens next week.' }),
  );

  console.info('\nDone. Sign in with "Continue with email" using the review email and password.');
};

await main();
