/**
 * Device summary rebuild and batch read coverage.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryTable } from './dynamo/memory-table.js';
import { DEVICE_SK_PREFIX, TABLE_PK, TABLE_SK, deviceSk, deviceSummarySk, userPk } from './dynamo/keys.js';

const { putItem } = vi.hoisted(() => ({ putItem: vi.fn() }));

vi.mock('./dynamo/access.js', async () => {
  const { memoryAccess } = await import('./dynamo/memory-table.js');
  return { ...memoryAccess, putItem: (...args: Parameters<typeof memoryAccess.putItem>) => putItem(...args) };
});

const { memoryAccess } = await import('./dynamo/memory-table.js');
const { queryBySkPrefix } = await import('./dynamo/access.js');
const { readDeviceSummaries, rebuildDeviceSummary } = await import('./device-summary.js');

/**
 * Seeds one `DEVICE#` row.
 *
 * @param userId - The owner.
 * @param deviceId - The device id.
 * @param platform - Its platform.
 */
const seedDevice = (userId: string, deviceId: string, platform = 'ios'): void => {
  memoryTable.put({
    [TABLE_PK]: userPk(userId),
    [TABLE_SK]: deviceSk(deviceId),
    deviceId,
    userId,
    token: `tok-${deviceId}`,
    platform,
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
};

/**
 * Reads a stored summary row.
 *
 * @param userId - The owner.
 * @returns The row, if any.
 */
const summaryOf = (userId: string): Record<string, unknown> | undefined =>
  memoryTable.get(userPk(userId), deviceSummarySk());

describe('rebuildDeviceSummary', () => {
  beforeEach(() => {
    memoryTable.clear();
    putItem.mockReset();
    putItem.mockImplementation(memoryAccess.putItem);
  });

  it('builds the first summary from the DEVICE# rows', async () => {
    seedDevice('u1', 'phone');
    seedDevice('u1', 'laptop', 'web');

    const devices = await rebuildDeviceSummary('u1');

    expect(devices).toEqual([
      { deviceId: 'laptop', token: 'tok-laptop', platform: 'web' },
      { deviceId: 'phone', token: 'tok-phone', platform: 'ios' },
    ]);
    expect(summaryOf('u1')).toMatchObject({ userId: 'u1', devices, version: 1 });
  });

  it('bumps the version and drops a device whose row is gone', async () => {
    seedDevice('u1', 'phone');
    seedDevice('u1', 'laptop', 'web');
    await rebuildDeviceSummary('u1');
    memoryTable.store.delete(memoryTable.itemKey(userPk('u1'), deviceSk('laptop')));

    await rebuildDeviceSummary('u1');

    expect(summaryOf('u1')).toMatchObject({
      devices: [{ deviceId: 'phone', token: 'tok-phone', platform: 'ios' }],
      version: 2,
    });
  });

  it('writes an empty summary for someone with no devices', async () => {
    await expect(rebuildDeviceSummary('u1')).resolves.toEqual([]);
    expect(summaryOf('u1')).toMatchObject({ devices: [], version: 1 });
  });

  it('reads again and retries when another rebuild wins the version race', async () => {
    seedDevice('u1', 'phone');
    await rebuildDeviceSummary('u1');
    putItem.mockImplementationOnce(async (...args: Parameters<typeof memoryAccess.putItem>) => {
      // Another writer saves between this rebuild's read and its write.
      memoryTable.put({ ...summaryOf('u1'), version: 7 });
      seedDevice('u1', 'tablet', 'android');
      return memoryAccess.putItem(...args);
    });

    const devices = await rebuildDeviceSummary('u1');

    expect(putItem).toHaveBeenCalledTimes(3);
    expect(devices.map((device) => device.deviceId)).toEqual(['phone', 'tablet']);
    expect(summaryOf('u1')).toMatchObject({ version: 8 });
  });

  it('gives up after three lost races', async () => {
    putItem.mockRejectedValue(Object.assign(new Error('lost'), { name: 'ConditionalCheckFailedException' }));

    await expect(rebuildDeviceSummary('u1')).rejects.toThrow('lost');
    expect(putItem).toHaveBeenCalledTimes(3);
  });

  it('does not retry an error other than a failed condition', async () => {
    putItem.mockRejectedValue(new Error('throttled'));

    await expect(rebuildDeviceSummary('u1')).rejects.toThrow('throttled');
    expect(putItem).toHaveBeenCalledTimes(1);
  });

  it('stays out of DEVICE# prefix queries', async () => {
    seedDevice('u1', 'phone');
    await rebuildDeviceSummary('u1');

    const rows = await queryBySkPrefix(userPk('u1'), DEVICE_SK_PREFIX);

    expect(rows.map((row) => row[TABLE_SK])).toEqual([deviceSk('phone')]);
  });
});

describe('readDeviceSummaries', () => {
  beforeEach(() => {
    memoryTable.clear();
    putItem.mockReset();
    putItem.mockImplementation(memoryAccess.putItem);
  });

  it('returns summaries by user and leaves out people without one', async () => {
    seedDevice('u1', 'phone');
    await rebuildDeviceSummary('u1');
    await rebuildDeviceSummary('u2');

    const summaries = await readDeviceSummaries(['u1', 'u2', 'u3']);

    expect([...summaries.keys()].sort()).toEqual(['u1', 'u2']);
    expect(summaries.get('u1')).toEqual([{ deviceId: 'phone', token: 'tok-phone', platform: 'ios' }]);
    expect(summaries.get('u2')).toEqual([]);
  });

  it('skips malformed device entries', async () => {
    memoryTable.put({
      [TABLE_PK]: userPk('u1'),
      [TABLE_SK]: deviceSummarySk(),
      userId: 'u1',
      devices: [{ deviceId: 'phone', token: 'tok', platform: 'ios' }, { deviceId: 'broken' }],
      version: 1,
    });

    const summaries = await readDeviceSummaries(['u1']);

    expect(summaries.get('u1')).toEqual([{ deviceId: 'phone', token: 'tok', platform: 'ios' }]);
  });
});
