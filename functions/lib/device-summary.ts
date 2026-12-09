/**
 * One summary row per person listing their push devices.
 *
 * Fan-out reads a slice of recipients' summaries in one batch instead of a
 * query per person. The summary is never patched in place: every change to a
 * `DEVICE#` row rebuilds it from the rows under a version check, so it cannot
 * drift from them or miss a device registered before summaries existed. A
 * person with no summary yet is read from the rows, and the rebuild that does
 * so leaves a summary behind for next time.
 */

import {
  DEVICE_SK_PREFIX,
  TABLE_PK,
  TABLE_SK,
  batchGetItems,
  deviceSummarySk,
  getItem,
  putItem,
  queryBySkPrefix,
  userPk,
} from './dynamo/index.js';

/** One device as fan-out needs it to send a push. */
export type SummaryDevice = { deviceId: string; token: string; platform: string };

/** Rebuilds tried before a lost version race is reported. */
const MAX_REBUILD_ATTEMPTS = 3;

/**
 * Whether a write failed only because its condition did not hold.
 *
 * @param error - The rejected value.
 * @returns `true` for `ConditionalCheckFailedException`.
 */
const isConditionFailed = (error: unknown): boolean =>
  error instanceof Error && error.name === 'ConditionalCheckFailedException';

/**
 * Narrows one stored summary entry.
 *
 * @param value - An element of a summary's `devices` list.
 * @returns Whether it has everything a push needs.
 */
const isSummaryDevice = (value: unknown): value is SummaryDevice => {
  if (typeof value !== 'object' || value === null) return false;
  const device = value as Record<string, unknown>;
  return typeof device.deviceId === 'string' && typeof device.token === 'string' && typeof device.platform === 'string';
};

/**
 * Rewrites a person's summary from their `DEVICE#` rows.
 *
 * Both reads are strongly consistent, so the rows include a device written just
 * before the call. The write is conditional on the version read; if another
 * rebuild won the race, this one reads again and retries, which keeps a slower
 * rebuild from overwriting a newer one.
 *
 * @param userId - The device owner.
 * @returns The devices the summary now lists.
 * @throws `ConditionalCheckFailedException` after {@link MAX_REBUILD_ATTEMPTS} lost races.
 */
export const rebuildDeviceSummary = async (userId: string): Promise<SummaryDevice[]> => {
  const pk = userPk(userId);
  for (let attempt = 1; ; attempt += 1) {
    const current = await getItem<{ version?: unknown }>(pk, deviceSummarySk(), { consistent: true });
    const rows = await queryBySkPrefix<Record<string, unknown>>(pk, DEVICE_SK_PREFIX, { consistent: true });
    const devices = rows.filter(isSummaryDevice).map(({ deviceId, token, platform }) => ({ deviceId, token, platform }));
    const version = typeof current?.version === 'number' ? current.version : undefined;
    try {
      await putItem(
        {
          [TABLE_PK]: pk,
          [TABLE_SK]: deviceSummarySk(),
          userId,
          devices,
          version: (version ?? 0) + 1,
          updatedAt: new Date().toISOString(),
        },
        version === undefined
          ? { conditionExpression: 'attribute_not_exists(#pk)', expressionAttributeNames: { '#pk': TABLE_PK } }
          : {
              conditionExpression: '#version = :version',
              expressionAttributeNames: { '#version': 'version' },
              expressionAttributeValues: { ':version': version },
            },
      );
      return devices;
    } catch (error) {
      if (!isConditionFailed(error) || attempt >= MAX_REBUILD_ATTEMPTS) throw error;
    }
  }
};

/**
 * Reads the device summaries of many people at once.
 *
 * @param userIds - The people to look up.
 * @returns Each person's devices, keyed by user id; people with no summary yet
 *   are left out, so the caller can fall back to their rows.
 */
export const readDeviceSummaries = async (userIds: readonly string[]): Promise<Map<string, SummaryDevice[]>> => {
  const items = await batchGetItems<{ userId?: unknown; devices?: unknown }>(
    userIds.map((userId) => ({ pk: userPk(userId), sk: deviceSummarySk() })),
  );
  const summaries = new Map<string, SummaryDevice[]>();
  for (const item of items) {
    if (typeof item.userId !== 'string' || !Array.isArray(item.devices)) continue;
    summaries.set(item.userId, item.devices.filter(isSummaryDevice));
  }
  return summaries;
};
