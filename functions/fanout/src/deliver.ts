/**
 * Fan-out delivery in two stages, each fed by its own queue.
 *
 * The topic copies every job to the socket queue, and `always` jobs (join
 * requests, reminders, payments) to the push queue too. The socket stage posts
 * to open WebSockets and hands `fallback` recipients it could not reach to the
 * push stage, so a live socket does not also get a push. Recipients come from
 * chat members, the team roster, or `userIds` already on the job. A gone
 * connection or device is deleted. A throttled post is requeued for those users only.
 */

import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import { fanoutJobSchema } from '@gameplan/schemas';
import type { FanoutJob } from '@gameplan/types';
import {
  CHAT_MEMBER_SK_PREFIX,
  CONNECTION_SK_PREFIX,
  DEVICE_SK_PREFIX,
  TEAM_MEMBER_SK_PREFIX,
  chatMetaSk,
  chatPk,
  connectionSk,
  deleteItem,
  deviceSk,
  getItem,
  queryBySkPrefix,
  teamMetaSk,
  teamPk,
  userPk,
} from '../../lib/dynamo/index.js';
import { readDeviceSummaries, rebuildDeviceSummary } from '../../lib/device-summary.js';
import { fanoutPushMode } from '../../lib/fanout-enqueue.js';
import { joinRequestApproverIds } from '../../lib/join-approvers.js';
import {
  FANOUT_CHUNK_SIZE,
  FANOUT_CONCURRENCY,
  chunked,
  forEachWithConcurrency,
} from './concurrency.js';
import { sendDevicePushes } from './push-send.js';
import { pushText, type PushContext } from './push-text.js';
import { enqueueStage, stageConfigured, type FanoutStage } from './stage-queue.js';

/** How many throttle retries may be enqueued before the queue's own retries take over. */
const MAX_THROTTLE_ATTEMPT = 5;

/** Result of one `PostToConnection` call. */
type PostResult = 'delivered' | 'gone' | 'throttled' | 'failed';

/** How the socket stage finished for one recipient across all their connections. */
type SocketOutcome = 'delivered' | 'throttled' | 'unreached';

/** Chat member row under `CHAT#id` / `MEMBER#userId`. */
type ChatMemberItem = { userId: string };

/** Team roster row under `TEAM#id` / `MEMBER#userId`. */
type TeamMemberItem = { userId: string };

/** Socket connection under `USER#id` / `CONN#…`. */
type ConnectionItem = { connectionId: string };

/** Push device under `USER#id` / `DEVICE#…`. */
type DeviceItem = {
  deviceId: string;
  token: string;
  platform: string;
};

/** Lazily created management API client for PostToConnection. */
let managementClient: ApiGatewayManagementApiClient | undefined;

/**
 * Returns the WebSocket management client, or `undefined` when unset locally.
 *
 * @returns The client pointed at `WEBSOCKET_CALLBACK_URL`.
 */
const getManagementClient = (): ApiGatewayManagementApiClient | undefined => {
  const endpoint = process.env.WEBSOCKET_CALLBACK_URL;
  if (endpoint === undefined || endpoint.length === 0) return undefined;
  managementClient ??= new ApiGatewayManagementApiClient({
    endpoint,
    region: process.env.AWS_REGION ?? 'us-east-1',
    ...(endpoint.startsWith('http://127.0.0.1') || endpoint.startsWith('http://localhost')
      ? {
          credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
          // Local socket server does not verify SigV4.
          requestHandler: undefined,
        }
      : {}),
  });
  return managementClient;
};

/**
 * Resets cached clients (tests only).
 */
export const resetFanoutClients = (): void => {
  managementClient = undefined;
};

/**
 * Returns the distinct ids in `userIds`, preserving the first-seen order.
 *
 * @param userIds - Recipient ids from a job or a throttle retry.
 * @returns Unique user ids.
 */
const distinctUserIds = (userIds: readonly string[]): string[] => [...new Set(userIds)];

/**
 * Reads the error name from an SDK or plain object rejection.
 *
 * @param error - The rejected value.
 * @returns The name, or an empty string.
 */
const errorName = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : '';

/**
 * Reads the HTTP status from an AWS SDK error, when it has one.
 *
 * @param error - The rejected value.
 * @returns The status code, or `undefined`.
 */
const httpStatus = (error: unknown): number | undefined => {
  if (typeof error !== 'object' || error === null || !('$metadata' in error)) return undefined;
  const status = (error as { $metadata?: { httpStatusCode?: unknown } }).$metadata?.httpStatusCode;
  return typeof status === 'number' ? status : undefined;
};

/**
 * True when the management API reports that the connection is gone.
 *
 * Local servers often surface `410` as a generic error whose name contains `Gone`.
 *
 * @param error - The rejected value.
 * @returns Whether the connection id should be deleted.
 */
const isGone = (error: unknown): boolean => {
  if (error instanceof GoneException) return true;
  const name = errorName(error);
  return name === 'GoneException' || name.includes('Gone') || httpStatus(error) === 410;
};

/**
 * True when the management API throttled the post.
 *
 * @param error - The rejected value.
 * @returns Whether this recipient should be retried on a later slice.
 */
const isThrottled = (error: unknown): boolean => {
  if (isGone(error)) return false;
  const name = errorName(error);
  return (
    httpStatus(error) === 429 ||
    name === 'LimitExceededException' ||
    name === 'TooManyRequestsException' ||
    name === 'ThrottlingException'
  );
};

/**
 * Lists recipient user ids for a fan-out job.
 *
 * A job that already carries `userIds` delivers to that list. Every job that
 * always pushes does, so both stages skip the lookup for it. Other jobs load
 * chat members or the roster.
 *
 * @param job - The delivery job.
 * @returns Distinct user ids that should receive the event.
 */
const recipientUserIds = async (job: FanoutJob): Promise<string[]> => {
  if (job.userIds !== undefined) return distinctUserIds(job.userIds);
  if (job.type === 'chat_message' || job.type === 'poll_updated') {
    const members = await queryBySkPrefix<ChatMemberItem>(
      chatPk(job.chatId),
      CHAT_MEMBER_SK_PREFIX,
    );
    return distinctUserIds(members.map((member) => member.userId));
  }
  // The teams area sends the approvers; this covers a job published without them.
  if (job.type === 'join_requested') return joinRequestApproverIds(job.teamId);
  const members = await queryBySkPrefix<TeamMemberItem>(
    teamPk(job.teamId),
    TEAM_MEMBER_SK_PREFIX,
  );
  return distinctUserIds(members.map((member) => member.userId));
};

/** Team row fields a push names. */
type TeamMetaItem = { name?: unknown; timeZone?: unknown };

/** Chat row fields a push names. */
type ChatMetaItem = { name?: unknown; kind?: unknown; teamId?: unknown };

/**
 * Looks up the team name and time zone, and for a chat its name and kind.
 *
 * A failed lookup leaves the facts out; the push still goes, with less detail.
 *
 * @param job - The delivery job.
 * @returns What {@link pushText} reads.
 */
const loadPushContext = async (job: FanoutJob): Promise<PushContext> => {
  try {
    const context: PushContext = {};
    let teamId = 'teamId' in job ? job.teamId : undefined;
    if (job.type === 'chat_message') {
      const chat = await getItem<ChatMetaItem>(chatPk(job.chatId), chatMetaSk());
      if (typeof chat?.name === 'string') context.chatName = chat.name;
      if (typeof chat?.kind === 'string') context.chatKind = chat.kind;
      teamId = typeof chat?.teamId === 'string' ? chat.teamId : undefined;
    }
    if (teamId !== undefined) {
      const team = await getItem<TeamMetaItem>(teamPk(teamId), teamMetaSk());
      if (typeof team?.name === 'string') context.teamName = team.name;
      if (typeof team?.timeZone === 'string') context.timeZone = team.timeZone;
    }
    return context;
  } catch (error) {
    console.warn(
      JSON.stringify({
        service: 'fanout',
        event: 'push_context_failed',
        type: job.type,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return {};
  }
};

/**
 * Event body for a socket frame or push, without queue-only retry fields.
 *
 * @param job - The delivery job.
 * @returns The payload a client already understands.
 */
const clientPayload = (job: FanoutJob): Record<string, unknown> => {
  const payload = { ...job } as Record<string, unknown>;
  delete payload.userIds;
  delete payload.attempt;
  return payload;
};

/**
 * Posts a JSON payload to one open connection.
 *
 * Gone and throttled posts are reported to the caller. Other errors are logged
 * so one bad socket does not stop the rest of the batch.
 *
 * @param connectionId - The WebSocket connection id.
 * @param payload - The JSON-serializable event body.
 * @returns How the post finished.
 */
const postToConnection = async (
  connectionId: string,
  payload: unknown,
): Promise<PostResult> => {
  const client = getManagementClient();
  if (client === undefined) return 'failed';
  try {
    await client.send(
      new PostToConnectionCommand({
        ConnectionId: connectionId,
        Data: Buffer.from(JSON.stringify(payload), 'utf8'),
      }),
    );
    return 'delivered';
  } catch (error: unknown) {
    if (isGone(error)) return 'gone';
    if (isThrottled(error)) {
      console.warn(
        JSON.stringify({
          service: 'fanout',
          event: 'post_throttled',
          connectionId,
        }),
      );
      return 'throttled';
    }
    console.warn(
      JSON.stringify({
        service: 'fanout',
        event: 'post_failed',
        connectionId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return 'failed';
  }
};

/**
 * Deletes a connection row that the management API has reported gone.
 *
 * A failed delete is logged. The post already failed, so delivery continues.
 *
 * @param userId - The recipient who owned the connection.
 * @param connectionId - The connection id from the failed post.
 */
const deleteGoneConnection = async (userId: string, connectionId: string): Promise<void> => {
  try {
    await deleteItem(userPk(userId), connectionSk(connectionId));
  } catch (error: unknown) {
    console.warn(
      JSON.stringify({
        service: 'fanout',
        event: 'connection_delete_failed',
        userId,
        connectionId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
};

/**
 * Forgets a device the push service says no longer exists, such as a browser
 * that revoked permission or an uninstalled app.
 *
 * @param userId - The device owner.
 * @param deviceId - The stored device id.
 */
const deleteGoneDevice = async (userId: string, deviceId: string): Promise<void> => {
  try {
    await deleteItem(userPk(userId), deviceSk(deviceId));
    console.info(JSON.stringify({ service: 'fanout', event: 'device_removed', userId, deviceId }));
  } catch (error: unknown) {
    console.warn(
      JSON.stringify({
        service: 'fanout',
        event: 'device_delete_failed',
        userId,
        deviceId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
};

/**
 * Enqueues one follow-up socket job for recipients whose posts were throttled.
 *
 * The follow-up carries only those user ids. Past the attempt cap, or when no
 * socket queue is configured, this throws so the current message stays on the queue.
 *
 * @param job - The job that was throttled.
 * @param userIds - Recipients to try again.
 */
const requeueThrottled = async (job: FanoutJob, userIds: readonly string[]): Promise<void> => {
  const attempt = (job.attempt ?? 0) + 1;
  if (attempt > MAX_THROTTLE_ATTEMPT || !stageConfigured('socket')) {
    throw new Error('fanout_throttled');
  }
  const [first, ...rest] = distinctUserIds(userIds);
  if (first === undefined) return;
  await enqueueStage(
    'socket',
    { ...job, userIds: [first, ...rest], attempt },
    { delaySeconds: Math.min(60, 2 ** attempt) },
  );
};

/**
 * Enqueues `userIds` for one stage in slices of at most {@link FANOUT_CHUNK_SIZE}.
 *
 * Each slice carries its own `userIds`, so it skips the roster lookup and
 * never splits again. An empty list enqueues nothing.
 *
 * @param stage - The stage that should run the slices.
 * @param job - The job to copy into each slice.
 * @param userIds - Recipients to spread across the slices.
 */
const enqueueSlices = (stage: FanoutStage, job: FanoutJob, userIds: readonly string[]): Promise<void> =>
  forEachWithConcurrency(chunked(userIds, FANOUT_CHUNK_SIZE), FANOUT_CONCURRENCY, (slice) => {
    const [first, ...rest] = slice;
    return first === undefined ? Promise.resolve() : enqueueStage(stage, { ...job, userIds: [first, ...rest] });
  });

/**
 * Publishes a push for one user to their registered devices.
 *
 * @param userId - The recipient user id.
 * @param job - The original fan-out job.
 * @param devices - Registered device tokens for that user.
 * @param context - Loads the team and chat facts for the text, once per job.
 */
const publishPush = async (
  userId: string,
  job: FanoutJob,
  devices: DeviceItem[],
  context: () => Promise<PushContext>,
): Promise<void> => {
  if (devices.length === 0) {
    console.info(
      JSON.stringify({
        service: 'fanout',
        event: 'push_skipped',
        userId,
        reason: 'no_devices',
        type: job.type,
      }),
    );
    return;
  }

  const text = pushText(job, await context());
  if (text === undefined) return;

  const gone = await sendDevicePushes({ ...text, data: clientPayload(job), devices });
  if (gone.length === 0) return;
  for (const device of gone) await deleteGoneDevice(userId, device.deviceId);
  await refreshDeviceSummary(userId);
};

/**
 * Logs a summary rebuild that failed. The push itself is not affected.
 *
 * @param userId - The device owner.
 * @param error - The rejection.
 */
const warnSummaryFailed = (userId: string, error: unknown): void => {
  console.warn(
    JSON.stringify({
      service: 'fanout',
      event: 'device_summary_failed',
      userId,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
};

/**
 * Rebuilds a summary after gone devices were deleted, so the next push skips them.
 *
 * A failed rebuild leaves the gone device listed; the next push to it fails
 * again and repeats the cleanup.
 *
 * @param userId - The device owner.
 */
const refreshDeviceSummary = async (userId: string): Promise<void> => {
  try {
    await rebuildDeviceSummary(userId);
  } catch (error: unknown) {
    warnSummaryFailed(userId, error);
  }
};

/**
 * Reads the devices of someone with no summary yet and builds theirs, so the
 * next push finds it in the batch read. Falls back to the rows when the
 * rebuild fails.
 *
 * @param userId - The recipient.
 * @returns Their registered devices.
 */
const devicesWithoutSummary = async (userId: string): Promise<DeviceItem[]> => {
  try {
    return await rebuildDeviceSummary(userId);
  } catch (error: unknown) {
    warnSummaryFailed(userId, error);
    return queryBySkPrefix<DeviceItem>(userPk(userId), DEVICE_SK_PREFIX);
  }
};

/**
 * Posts the event to every open connection one user has.
 *
 * @param userId - The recipient user id.
 * @param payload - The client-facing event body.
 * @returns `delivered` when any socket took it, `throttled` when none did and
 *   one was throttled, otherwise `unreached`.
 */
const postToUser = async (userId: string, payload: Record<string, unknown>): Promise<SocketOutcome> => {
  const connections = await queryBySkPrefix<ConnectionItem>(userPk(userId), CONNECTION_SK_PREFIX);
  const results = await Promise.all(
    connections.map(async (connection) => {
      const result = await postToConnection(connection.connectionId, payload);
      if (result === 'gone') await deleteGoneConnection(userId, connection.connectionId);
      return result;
    }),
  );

  if (results.includes('delivered')) return 'delivered';
  if (results.includes('throttled')) return 'throttled';
  return 'unreached';
};

/**
 * Socket stage: delivers one job to every recipient's open WebSockets.
 *
 * A job with more than {@link FANOUT_CHUNK_SIZE} recipients is split into
 * socket slices so the queue runs them in parallel. A smaller job posts to its
 * recipients with at most {@link FANOUT_CONCURRENCY} in flight.
 *
 * For a `fallback` job, recipients no socket reached are handed to the push
 * stage. `always` jobs reach the push queue straight from the topic, so they
 * are not handed off. Throttled recipients are requeued here on their own.
 *
 * @param job - The delivery job parsed from the socket queue or local HTTP body.
 */
export const deliverSocketJob = async (job: FanoutJob): Promise<void> => {
  const userIds = await recipientUserIds(job);
  if (userIds.length > FANOUT_CHUNK_SIZE) {
    await enqueueSlices('socket', job, userIds);
    return;
  }

  const payload = clientPayload(job);
  const throttled: string[] = [];
  const unreached: string[] = [];
  await forEachWithConcurrency(userIds, FANOUT_CONCURRENCY, async (userId) => {
    const outcome = await postToUser(userId, payload);
    if (outcome === 'throttled') throttled.push(userId);
    if (outcome === 'unreached') unreached.push(userId);
  });

  // Hand off before requeueing: a requeue past the cap throws, and recipients
  // no socket reached should still get their push.
  if (fanoutPushMode(job) === 'fallback') await enqueueSlices('push', job, unreached);
  if (throttled.length > 0) await requeueThrottled(job, throttled);
};

/**
 * Push stage: sends one job to every recipient's registered devices.
 *
 * `always` jobs arrive from the topic and push to every recipient. `fallback`
 * jobs arrive from the socket stage carrying only the recipients it could not
 * reach. A job over {@link FANOUT_CHUNK_SIZE} recipients is split into push slices.
 * A slice reads every recipient's device summary in one batch; only someone
 * with no summary yet costs a query of their own.
 *
 * @param job - The delivery job parsed from the push queue or local HTTP body.
 */
export const deliverPushJob = async (job: FanoutJob): Promise<void> => {
  const mode = fanoutPushMode(job);
  if (mode === 'never') return;
  if (mode === 'fallback' && job.userIds === undefined) {
    // Only the socket stage knows who it reached; without its list every member would be pushed.
    console.warn(JSON.stringify({ service: 'fanout', event: 'push_without_handoff', type: job.type }));
    return;
  }

  const userIds = await recipientUserIds(job);
  if (userIds.length > FANOUT_CHUNK_SIZE) {
    await enqueueSlices('push', job, userIds);
    return;
  }

  let pushContext: Promise<PushContext> | undefined;
  const context = (): Promise<PushContext> => (pushContext ??= loadPushContext(job));
  const summaries = await readDeviceSummaries(userIds);
  await forEachWithConcurrency(userIds, FANOUT_CONCURRENCY, async (userId) => {
    const devices = summaries.get(userId) ?? (await devicesWithoutSummary(userId));
    await publishPush(userId, job, devices, context);
  });
};

/**
 * Runs both stages in this process, as the topic would.
 *
 * The local deliver route uses this for jobs a producer posts when no topic is
 * configured. The socket stage still hands off through {@link enqueueStage},
 * which posts back to this process's push route.
 *
 * @param job - The delivery job from the local HTTP body.
 */
export const deliverFanoutJob = async (job: FanoutJob): Promise<void> => {
  await deliverSocketJob(job);
  if (fanoutPushMode(job) === 'always') await deliverPushJob(job);
};

/**
 * Narrows an unknown JSON body to a {@link FanoutJob}.
 *
 * @param body - Parsed JSON.
 * @returns The job, or `undefined` when the shape is wrong.
 */
export const parseFanoutJob = (body: unknown): FanoutJob | undefined => {
  const parsed = fanoutJobSchema.safeParse(body);
  if (!parsed.success) return undefined;
  return parsed.data;
};
