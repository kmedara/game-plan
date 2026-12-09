/**
 * Device store list helper coverage.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryTable } from '../../lib/dynamo/memory-table.js';
import { TABLE_PK, TABLE_SK, deviceSk, deviceSummarySk, userPk } from '../../lib/dynamo/keys.js';

const { store, itemKey } = memoryTable;

vi.mock('../../lib/dynamo/access.js', async () => (await import('../../lib/dynamo/memory-table.js')).memoryAccess);

const { deleteDevice, listDevicesForUser, putDevice } = await import('./device-store.js');

describe('device-store', () => {
  beforeEach(() => store.clear());
  afterEach(() => store.clear());

  it('lists devices registered for a user', async () => {
    await putDevice({
      userId: 'user-1',
      deviceId: 'phone',
      token: 'tok',
      platform: 'ios',
    });
    const devices = await listDevicesForUser('user-1');
    expect(devices).toHaveLength(1);
    expect(devices[0]?.deviceId).toBe('phone');
  });

  it('keeps the device summary in step with registrations and removals', async () => {
    await putDevice({ userId: 'user-1', deviceId: 'phone', token: 'tok-1', platform: 'ios' });
    await putDevice({ userId: 'user-1', deviceId: 'laptop', token: 'tok-2', platform: 'web' });
    expect(memoryTable.get(userPk('user-1'), deviceSummarySk())).toMatchObject({
      devices: [
        { deviceId: 'laptop', token: 'tok-2', platform: 'web' },
        { deviceId: 'phone', token: 'tok-1', platform: 'ios' },
      ],
      version: 2,
    });

    await deleteDevice('user-1', 'laptop');

    expect(memoryTable.get(userPk('user-1'), deviceSummarySk())).toMatchObject({
      devices: [{ deviceId: 'phone', token: 'tok-1', platform: 'ios' }],
      version: 3,
    });
  });

  it('includes a device registered before summaries existed', async () => {
    store.set(itemKey(userPk('user-1'), deviceSk('old-phone')), {
      [TABLE_PK]: userPk('user-1'),
      [TABLE_SK]: deviceSk('old-phone'),
      deviceId: 'old-phone',
      userId: 'user-1',
      token: 'tok-old',
      platform: 'android',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    await putDevice({ userId: 'user-1', deviceId: 'phone', token: 'tok-1', platform: 'ios' });

    const summary = memoryTable.get(userPk('user-1'), deviceSummarySk()) as { devices: { deviceId: string }[] };
    expect(summary.devices.map((device) => device.deviceId)).toEqual(['old-phone', 'phone']);
  });
});
