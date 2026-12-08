/**
 * Fan-out job parsing and two-stage delivery coverage.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_MEMBER_SK_PREFIX,
  CONNECTION_SK_PREFIX,
  DEVICE_SK_PREFIX,
  ROLE_PERMISSIONS_SK_PREFIX,
  TEAM_MEMBER_SK_PREFIX,
  chatPk,
  connectionSk,
  teamPk,
  userPk,
} from '../../lib/dynamo/keys.js';

const {
  queryBySkPrefix,
  getItem,
  deleteItem,
  enqueueStage,
  readDeviceSummaries,
  rebuildDeviceSummary,
  managementSend,
  sendDevicePushes,
  ApiGatewayManagementApiClientMock,
} = vi.hoisted(() => ({
  queryBySkPrefix: vi.fn(),
  getItem: vi.fn(),
  deleteItem: vi.fn(),
  enqueueStage: vi.fn(),
  readDeviceSummaries: vi.fn(),
  rebuildDeviceSummary: vi.fn(),
  managementSend: vi.fn(),
  sendDevicePushes: vi.fn(),
  ApiGatewayManagementApiClientMock: vi.fn(function ApiGatewayManagementApiClient(this: {
    send: typeof managementSend;
  }) {
    this.send = managementSend;
  }),
}));

vi.mock('../../lib/dynamo/access.js', () => ({
  queryBySkPrefix: (...args: unknown[]) => queryBySkPrefix(...args),
  getItem: (...args: unknown[]) => getItem(...args),
  deleteItem: (...args: unknown[]) => deleteItem(...args),
}));

vi.mock('./stage-queue.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./stage-queue.js')>();
  return {
    ...actual,
    enqueueStage: (...args: unknown[]) => enqueueStage(...args),
  };
});

vi.mock('@aws-sdk/client-apigatewaymanagementapi', () => {
  class GoneException extends Error {
    override name = 'GoneException';
  }
  return {
    ApiGatewayManagementApiClient: ApiGatewayManagementApiClientMock,
    GoneException,
    PostToConnectionCommand: vi.fn(function PostToConnectionCommand(input: unknown) {
      return { input };
    }),
  };
});

vi.mock('./push-send.js', () => ({
  sendDevicePushes: (...args: unknown[]) => sendDevicePushes(...args),
}));

vi.mock('../../lib/device-summary.js', () => ({
  readDeviceSummaries: (...args: unknown[]) => readDeviceSummaries(...args),
  rebuildDeviceSummary: (...args: unknown[]) => rebuildDeviceSummary(...args),
}));

const chatJob = {
  type: 'chat_message' as const,
  chatId: 'c1',
  messageId: 'm1',
  senderId: 'u1',
  body: 'hello world',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const scheduleJob = {
  type: 'schedule_changed' as const,
  teamId: 't1',
  eventId: 'e1',
};

const movedJob = {
  type: 'event_moved' as const,
  teamId: 't1',
  eventId: 'e1',
  title: 'Saturday game',
  change: 'location' as const,
};

const joinJob = {
  type: 'join_requested' as const,
  teamId: 't1',
  requestId: 'r1',
  teamName: 'Hawks',
  requesterDisplayName: 'Ada',
};

const reminderJob = {
  type: 'event_reminder' as const,
  teamId: 't1',
  eventId: 'e1',
  title: 'Practice',
  occurrenceStartsAt: '2026-01-02T15:00:00.000Z',
  kind: 'hour' as const,
  userIds: ['u1'] as [string, ...string[]],
};

/** Team roster with one approver and one coach, plus the role matrix that says so. */
const approverRoster = async (pk: string, prefix: string): Promise<unknown[] | undefined> => {
  if (pk === teamPk('t1') && prefix === TEAM_MEMBER_SK_PREFIX) {
    return [
      { userId: 'admin', role: 'team_admin' },
      { userId: 'coach', role: 'coach' },
    ];
  }
  if (pk === teamPk('t1') && prefix === ROLE_PERMISSIONS_SK_PREFIX) {
    return [
      { role: 'team_admin', permissions: ['approve_join_requests'] },
      { role: 'coach', permissions: ['manage_events'] },
    ];
  }
  return undefined;
};

/**
 * The push handoffs `enqueueStage` received, with each slice's user ids sorted.
 *
 * @returns One entry per push enqueue.
 */
const pushHandoffs = (): { userIds: string[] }[] =>
  enqueueStage.mock.calls
    .filter(([stage]) => stage === 'push')
    .map(([, job]) => ({ ...(job as { userIds: string[] }), userIds: [...(job as { userIds: string[] }).userIds].sort() }));

const { deliverFanoutJob, deliverPushJob, deliverSocketJob, parseFanoutJob, resetFanoutClients } = await import(
  './deliver.js'
);
const { GoneException } = await import('@aws-sdk/client-apigatewaymanagementapi');

beforeEach(() => {
  queryBySkPrefix.mockReset();
  getItem.mockReset();
  getItem.mockResolvedValue(undefined);
  deleteItem.mockReset();
  deleteItem.mockResolvedValue(undefined);
  enqueueStage.mockReset();
  enqueueStage.mockResolvedValue(undefined);
  // No summaries by default, so the push stage rebuilds each one from the mocked DEVICE# rows.
  readDeviceSummaries.mockReset();
  readDeviceSummaries.mockResolvedValue(new Map());
  rebuildDeviceSummary.mockReset();
  rebuildDeviceSummary.mockImplementation((userId: string) => queryBySkPrefix(userPk(userId), DEVICE_SK_PREFIX));
  managementSend.mockReset();
  sendDevicePushes.mockReset();
  sendDevicePushes.mockResolvedValue([]);
  ApiGatewayManagementApiClientMock.mockClear();
  delete process.env.WEBSOCKET_CALLBACK_URL;
  delete process.env.AWS_REGION;
  delete process.env.FANOUT_SOCKET_QUEUE_URL;
  delete process.env.FANOUT_PUSH_QUEUE_URL;
  delete process.env.FANOUT_DELIVER_URL;
  resetFanoutClients();
});

afterEach(() => {
  resetFanoutClients();
  vi.restoreAllMocks();
});

describe('parseFanoutJob', () => {
  it('accepts a chat message job', () => {
    expect(parseFanoutJob(chatJob)).toMatchObject({ type: 'chat_message', chatId: 'c1' });
  });

  it('rejects an unknown shape', () => {
    expect(parseFanoutJob({ type: 'nope' })).toBeUndefined();
  });

  it('accepts a throttle slice and rejects an attempt past the cap', () => {
    expect(parseFanoutJob({ ...chatJob, userIds: ['u2'], attempt: 1 })).toMatchObject({
      userIds: ['u2'],
      attempt: 1,
    });
    expect(parseFanoutJob({ ...chatJob, attempt: 6 })).toBeUndefined();
  });
});

describe('deliverSocketJob', () => {
  it('loads chat_message recipients from chat members and hands the unreached to push', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) {
        return [{ userId: 'u1' }, { userId: 'u2' }];
      }
      return [];
    });

    await deliverSocketJob(chatJob);

    expect(queryBySkPrefix).toHaveBeenCalledWith(chatPk('c1'), CHAT_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u1'), CONNECTION_SK_PREFIX);
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u2'), CONNECTION_SK_PREFIX);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(expect.anything(), DEVICE_SK_PREFIX);
    expect(pushHandoffs()).toEqual([{ ...chatJob, userIds: ['u1', 'u2'] }]);
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('deduplicates chat member user ids', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) {
        return [{ userId: 'u1' }, { userId: 'u1' }];
      }
      return [];
    });

    await deliverSocketJob(chatJob);

    const connectionCalls = queryBySkPrefix.mock.calls.filter(
      ([, skPrefix]) => skPrefix === CONNECTION_SK_PREFIX,
    );
    expect(connectionCalls).toHaveLength(1);
  });

  it('loads schedule_changed recipients from team members and never hands off', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === teamPk('t1') && prefix === TEAM_MEMBER_SK_PREFIX) {
        return [{ userId: 'u9' }];
      }
      return [];
    });

    await deliverSocketJob(scheduleJob);

    expect(queryBySkPrefix).toHaveBeenCalledWith(teamPk('t1'), TEAM_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u9'), CONNECTION_SK_PREFIX);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('posts to an open connection when WEBSOCKET_CALLBACK_URL is set', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://abc.execute-api.us-east-1.amazonaws.com/prod';
    process.env.AWS_REGION = 'us-west-2';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'conn-1' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).toHaveBeenCalledWith({
      endpoint: process.env.WEBSOCKET_CALLBACK_URL,
      region: 'us-west-2',
    });
    expect(managementSend).toHaveBeenCalledTimes(1);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('uses local credentials for a localhost management endpoint', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'http://localhost:4001';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'conn-local' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: 'http://localhost:4001',
        credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
        requestHandler: undefined,
      }),
    );
  });

  it('uses local credentials for a 127.0.0.1 management endpoint', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'http://127.0.0.1:4001';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'conn-local' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: 'http://127.0.0.1:4001',
        credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
      }),
    );
  });

  it('deletes a GoneException connection without a warning and hands the user to push', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'gone-1' }];
      }
      return [];
    });
    managementSend.mockRejectedValue(new GoneException({ message: 'gone', $metadata: {} }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).not.toHaveBeenCalled();
    expect(deleteItem).toHaveBeenCalledWith(userPk('u1'), connectionSk('gone-1'));
    expect(pushHandoffs()).toEqual([{ ...chatJob, userIds: ['u1'] }]);
  });

  it('treats generic errors whose name is GoneException as gone', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'gone-2' }];
      }
      return [];
    });
    managementSend.mockRejectedValue({ name: 'GoneException', message: 'stale' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).not.toHaveBeenCalled();
    expect(deleteItem).toHaveBeenCalledWith(userPk('u1'), connectionSk('gone-2'));
  });

  it('treats generic errors whose name includes Gone as gone', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'gone-3' }];
      }
      return [];
    });
    managementSend.mockRejectedValue({ name: 'SomethingGoneWrong', message: '410' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).not.toHaveBeenCalled();
    expect(deleteItem).toHaveBeenCalledWith(userPk('u1'), connectionSk('gone-3'));
  });

  it('logs and continues when the post error has no name property', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'primitive-err' }];
      }
      return [];
    });
    managementSend.mockRejectedValue('socket reset');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"error":"socket reset"'),
    );
  });

  it('treats an empty WEBSOCKET_CALLBACK_URL as unset', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = '';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (prefix === CONNECTION_SK_PREFIX) return [{ connectionId: 'c1' }];
      return [];
    });

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).not.toHaveBeenCalled();
  });

  it('defaults the management client region when AWS_REGION is unset', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'c-reg' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).toHaveBeenCalledWith(
      expect.objectContaining({ region: 'us-east-1' }),
    );
  });

  it('logs other post errors and counts the user reached when another socket took it', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'bad-1' }, { connectionId: 'ok-1' }];
      }
      return [];
    });
    managementSend.mockImplementation(async (command: { input?: { ConnectionId?: string } }) => {
      if (command.input?.ConnectionId === 'bad-1') throw new Error('network down');
      return undefined;
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"event":"post_failed"'),
    );
    expect(managementSend).toHaveBeenCalledTimes(2);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('hands off to push when no management client is configured', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'conn-1' }];
      }
      return [];
    });

    await deliverSocketJob(chatJob);

    expect(ApiGatewayManagementApiClientMock).not.toHaveBeenCalled();
    expect(pushHandoffs()).toEqual([{ ...chatJob, userIds: ['u1'] }]);
  });

  it('does not hand off event_moved when a socket accepts the event', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === teamPk('t1') && prefix === TEAM_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) return [{ connectionId: 'conn-1' }];
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(movedJob);

    expect(managementSend).toHaveBeenCalledTimes(1);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(userPk('u1'), DEVICE_SK_PREFIX);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('hands off event_moved when no socket is open', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === teamPk('t1') && prefix === TEAM_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      return [];
    });

    await deliverSocketJob(movedJob);

    expect(pushHandoffs()).toEqual([{ ...movedJob, userIds: ['u1'] }]);
  });

  it('posts a join request to approvers only and leaves the push to the push queue', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      const roster = await approverRoster(pk, prefix);
      if (roster !== undefined) return roster;
      if (pk === userPk('admin') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'conn-admin' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob(joinJob);

    expect(managementSend).toHaveBeenCalledTimes(1);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(userPk('coach'), CONNECTION_SK_PREFIX);
    expect(enqueueStage).not.toHaveBeenCalled();
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('posts a join request to the approvers it carries without reading the roster', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('admin') && prefix === CONNECTION_SK_PREFIX) return [{ connectionId: 'conn-admin' }];
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverSocketJob({ ...joinJob, userIds: ['admin'] });

    expect(managementSend).toHaveBeenCalledTimes(1);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), TEAM_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), ROLE_PERMISSIONS_SK_PREFIX);
  });

  it('delivers an event reminder without loading the roster or handing off', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) return [];
      return [{ userId: 'roster-should-not-load' }];
    });

    await deliverSocketJob(reminderJob);

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), TEAM_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u1'), CONNECTION_SK_PREFIX);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('delivers a chat slice without loading chat members', async () => {
    queryBySkPrefix.mockImplementation(async () => []);

    await deliverSocketJob({ ...chatJob, userIds: ['u2'], attempt: 1 });

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(chatPk('c1'), CHAT_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u2'), CONNECTION_SK_PREFIX);
  });

  it('deletes a gone connection, hands that user to push, and requeues only the throttled one', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    process.env.FANOUT_SOCKET_QUEUE_URL = 'https://sqs.example/fanout';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) {
        return [{ userId: 'u1' }, { userId: 'u2' }];
      }
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'gone-u1' }];
      }
      if (pk === userPk('u2') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'slow-u2' }];
      }
      return [];
    });
    managementSend.mockImplementation(async (command: { input?: { ConnectionId?: string } }) => {
      if (command.input?.ConnectionId === 'gone-u1') {
        throw new GoneException({ message: 'gone', $metadata: {} });
      }
      throw Object.assign(new Error('Rate exceeded'), {
        name: 'LimitExceededException',
        $metadata: { httpStatusCode: 429 },
      });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(deleteItem).toHaveBeenCalledWith(userPk('u1'), connectionSk('gone-u1'));
    expect(enqueueStage).toHaveBeenCalledWith('push', { ...chatJob, userIds: ['u1'] });
    expect(enqueueStage).toHaveBeenCalledWith(
      'socket',
      { ...chatJob, userIds: ['u2'], attempt: 1 },
      { delaySeconds: 2 },
    );
    const posted = managementSend.mock.calls.map(
      (call) => JSON.parse(Buffer.from(call[0].input.Data).toString('utf8')) as Record<string, unknown>,
    );
    expect(posted.every((body) => !('userIds' in body) && !('attempt' in body))).toBe(true);
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('fails the current message when the throttle attempt cap is reached', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    process.env.FANOUT_SOCKET_QUEUE_URL = 'https://sqs.example/fanout';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('u2') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'slow-u2' }];
      }
      return [];
    });
    managementSend.mockRejectedValue(
      Object.assign(new Error('Rate exceeded'), { name: 'LimitExceededException' }),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(
      deliverSocketJob({ ...chatJob, userIds: ['u2'], attempt: 5 }),
    ).rejects.toThrow('fanout_throttled');
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('fails the current message when a throttled post cannot be requeued', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'slow-u1' }];
      }
      return [];
    });
    managementSend.mockRejectedValue({ $metadata: { httpStatusCode: 429 }, message: 'slow' });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(deliverSocketJob(chatJob)).rejects.toThrow('fanout_throttled');
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('continues delivery when deleting a gone connection fails', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      if (pk === userPk('u1') && prefix === CONNECTION_SK_PREFIX) {
        return [{ connectionId: 'gone-1' }];
      }
      return [];
    });
    managementSend.mockRejectedValue(new GoneException({ message: 'gone', $metadata: {} }));
    deleteItem.mockRejectedValue(new Error('conditional'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverSocketJob(chatJob);

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"event":"connection_delete_failed"'),
    );
    expect(pushHandoffs()).toEqual([{ ...chatJob, userIds: ['u1'] }]);
  });

  it('splits a job over the slice size into socket slices without delivering', async () => {
    const members = Array.from({ length: 250 }, (_, index) => ({ userId: `u${index}` }));
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return members;
      return [];
    });

    await deliverSocketJob({ ...chatJob, attempt: 2 });

    expect(enqueueStage).toHaveBeenCalledTimes(3);
    expect(enqueueStage.mock.calls.every(([stage]) => stage === 'socket')).toBe(true);
    const slices = enqueueStage.mock.calls.map(
      (call) => (call[1] as { userIds: string[]; attempt: number }),
    );
    expect(slices.map((slice) => slice.userIds.length)).toEqual([100, 100, 50]);
    expect(slices.every((slice) => slice.attempt === 2)).toBe(true);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(userPk('u0'), CONNECTION_SK_PREFIX);
    expect(managementSend).not.toHaveBeenCalled();
  });
});

describe('deliverPushJob', () => {
  it('sends a device push for a chat handoff without checking sockets', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('u1') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'dev-1', token: 'tok', platform: 'android' }];
      }
      return [];
    });

    await deliverPushJob({ ...chatJob, userIds: ['u1'] });

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(expect.anything(), CONNECTION_SK_PREFIX);
    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Someone',
        body: 'hello world',
      }),
    );
  });

  it('names the chat and sender, looking the chat up once for every recipient', async () => {
    queryBySkPrefix.mockImplementation(async (_pk: string, prefix: string) => {
      if (prefix === DEVICE_SK_PREFIX) return [{ deviceId: 'dev', token: 'tok', platform: 'ios' }];
      return [];
    });
    getItem.mockImplementation(async (pk: string) =>
      pk === chatPk('c1') ? { name: 'Hawks U12', kind: 'default', teamId: 't1' } : pk === teamPk('t1') ? { name: 'Hawks U12' } : undefined,
    );

    await deliverPushJob({ ...chatJob, senderDisplayName: 'Coach Cole', body: 'Bring water', userIds: ['u1', 'u2'] });

    expect(sendDevicePushes).toHaveBeenCalledTimes(2);
    expect(sendDevicePushes).toHaveBeenCalledWith(expect.objectContaining({ title: 'Hawks U12', body: 'Coach Cole: Bring water' }));
    expect(getItem).toHaveBeenCalledTimes(2);
  });

  it('still pushes, with less detail, when the lookup fails', async () => {
    queryBySkPrefix.mockImplementation(async (_pk: string, prefix: string) => {
      if (prefix === DEVICE_SK_PREFIX) return [{ deviceId: 'dev', token: 'tok', platform: 'ios' }];
      return [];
    });
    getItem.mockRejectedValue(new Error('throttled'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverPushJob({ ...chatJob, senderDisplayName: 'Coach Cole', userIds: ['u1'] });

    expect(sendDevicePushes).toHaveBeenCalledWith(expect.objectContaining({ title: 'Coach Cole', body: 'hello world' }));
  });

  it('skips push when the user has no devices', async () => {
    queryBySkPrefix.mockImplementation(async () => []);
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await deliverPushJob({ ...chatJob, userIds: ['u1'] });

    expect(info).toHaveBeenCalledWith(
      expect.stringContaining('"reason":"no_devices"'),
    );
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('ignores socket-only jobs without any lookup', async () => {
    await deliverPushJob({ ...scheduleJob, userIds: ['u1'] });

    expect(queryBySkPrefix).not.toHaveBeenCalled();
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('refuses a fallback job that did not come through the socket stage', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverPushJob(chatJob);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"event":"push_without_handoff"'));
    expect(queryBySkPrefix).not.toHaveBeenCalled();
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });

  it('pushes an event_moved handoff', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('u1') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'dev-2', token: 'tok2', platform: 'ios' }];
      }
      return [];
    });

    await deliverPushJob({ ...movedJob, userIds: ['u1'] });

    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Saturday game',
        body: 'Saturday game: location changed',
      }),
    );
  });

  it('pushes a join request to the approvers it carries without reading the roster', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('admin') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'phone', token: 'ExponentPushToken[abc]', platform: 'ios' }];
      }
      return [];
    });

    await deliverPushJob({ ...joinJob, userIds: ['admin'] });

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), TEAM_MEMBER_SK_PREFIX);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), ROLE_PERMISSIONS_SK_PREFIX);
    expect(sendDevicePushes).toHaveBeenCalledTimes(1);
  });

  it('pushes a join request sent without approvers to the approvers only, socket or not', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      const roster = await approverRoster(pk, prefix);
      if (roster !== undefined) return roster;
      if (pk === userPk('admin') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'phone', token: 'ExponentPushToken[abc]', platform: 'ios' }];
      }
      return [];
    });

    await deliverPushJob(joinJob);

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(expect.anything(), CONNECTION_SK_PREFIX);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(userPk('coach'), DEVICE_SK_PREFIX);
    expect(sendDevicePushes).toHaveBeenCalledTimes(1);
    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Hawks',
        body: 'Ada asked to join. Tap to review.',
      }),
    );
  });

  it('pushes dues reminders and payment receipts to the listed users only', async () => {
    queryBySkPrefix.mockImplementation(async (_pk: string, prefix: string) => {
      if (prefix === DEVICE_SK_PREFIX) return [{ deviceId: 'phone', token: 'ExponentPushToken[abc]', platform: 'ios' }];
      return [{ userId: 'roster-should-not-load' }];
    });
    getItem.mockImplementation(async (pk: string) => (pk === teamPk('t1') ? { name: 'Hawks', timeZone: 'America/Chicago' } : undefined));

    await deliverPushJob({
      type: 'dues_reminder',
      teamId: 't1',
      chargeId: 'c1',
      title: 'Spring dues',
      amountCents: 4500,
      currency: 'usd',
      dueDate: '2030-03-10',
      kind: 'upcoming',
      userIds: ['parent'],
    });
    await deliverPushJob({
      type: 'payment_received',
      teamId: 't1',
      chargeId: 'c1',
      memberId: 'kid',
      title: 'Spring dues',
      amountCents: 4500,
      currency: 'usd',
      memberDisplayName: 'Mo',
      userIds: ['coach'],
    });

    expect(queryBySkPrefix).not.toHaveBeenCalledWith(teamPk('t1'), TEAM_MEMBER_SK_PREFIX);
    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hawks · Payment due', body: 'Spring dues: $45.00, due Sun, Mar 10' }),
    );
    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hawks · Payment received', body: 'Mo paid $45.00 for Spring dues' }),
    );
  });

  it('forgets devices the push service reports gone and rebuilds the summary once', async () => {
    readDeviceSummaries.mockResolvedValue(
      new Map([
        [
          'u1',
          [
            { deviceId: 'web-live', token: '{}', platform: 'web' },
            { deviceId: 'web-dead', token: '{}', platform: 'web' },
          ],
        ],
      ]),
    );
    sendDevicePushes.mockImplementationOnce(async ({ devices }: { devices: { deviceId: string }[] }) =>
      devices.filter((device) => device.deviceId === 'web-dead'),
    );
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await deliverPushJob(reminderJob);

    expect(deleteItem).toHaveBeenCalledTimes(1);
    expect(deleteItem).toHaveBeenCalledWith(userPk('u1'), 'DEVICE#web-dead');
    expect(rebuildDeviceSummary).toHaveBeenCalledTimes(1);
    expect(rebuildDeviceSummary).toHaveBeenCalledWith('u1');
  });

  it('reads a slice of devices from summaries in one batch, with no query per person', async () => {
    readDeviceSummaries.mockResolvedValue(
      new Map([
        ['u1', [{ deviceId: 'phone', token: 'tok-1', platform: 'ios' }]],
        ['u2', [{ deviceId: 'tablet', token: 'tok-2', platform: 'android' }]],
      ]),
    );

    await deliverPushJob({ ...reminderJob, userIds: ['u1', 'u2'] });

    expect(readDeviceSummaries).toHaveBeenCalledTimes(1);
    expect(readDeviceSummaries).toHaveBeenCalledWith(['u1', 'u2']);
    expect(queryBySkPrefix).not.toHaveBeenCalledWith(expect.anything(), DEVICE_SK_PREFIX);
    expect(rebuildDeviceSummary).not.toHaveBeenCalled();
    expect(sendDevicePushes).toHaveBeenCalledTimes(2);
  });

  it('builds a summary for someone who has none yet', async () => {
    readDeviceSummaries.mockResolvedValue(new Map([['u1', [{ deviceId: 'phone', token: 'tok-1', platform: 'ios' }]]]));
    rebuildDeviceSummary.mockResolvedValue([{ deviceId: 'laptop', token: 'tok-2', platform: 'web' }]);

    await deliverPushJob({ ...reminderJob, userIds: ['u1', 'u2'] });

    expect(rebuildDeviceSummary).toHaveBeenCalledTimes(1);
    expect(rebuildDeviceSummary).toHaveBeenCalledWith('u2');
    expect(sendDevicePushes).toHaveBeenCalledWith(
      expect.objectContaining({ devices: [{ deviceId: 'laptop', token: 'tok-2', platform: 'web' }] }),
    );
  });

  it('falls back to the device rows when a summary rebuild fails', async () => {
    rebuildDeviceSummary.mockRejectedValue(new Error('lost the race'));
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === userPk('u1') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'phone', token: 'tok', platform: 'ios' }];
      }
      return [];
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await deliverPushJob(reminderJob);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"event":"device_summary_failed"'));
    expect(queryBySkPrefix).toHaveBeenCalledWith(userPk('u1'), DEVICE_SK_PREFIX);
    expect(sendDevicePushes).toHaveBeenCalledTimes(1);
  });

  it('splits a push job over the slice size into push slices without sending', async () => {
    const userIds = Array.from({ length: 250 }, (_, index) => `u${index}`) as [string, ...string[]];

    await deliverPushJob({ ...reminderJob, userIds });

    expect(enqueueStage).toHaveBeenCalledTimes(3);
    expect(enqueueStage.mock.calls.every(([stage]) => stage === 'push')).toBe(true);
    expect(enqueueStage.mock.calls.map((call) => (call[1] as { userIds: string[] }).userIds.length)).toEqual([
      100, 100, 50,
    ]);
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });
});

describe('deliverFanoutJob (local, both stages)', () => {
  it('runs the socket and push stages in process for a job that always pushes', async () => {
    process.env.WEBSOCKET_CALLBACK_URL = 'https://ws.example.com';
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      const roster = await approverRoster(pk, prefix);
      if (roster !== undefined) return roster;
      if (pk === userPk('admin') && prefix === CONNECTION_SK_PREFIX) return [{ connectionId: 'conn-admin' }];
      if (pk === userPk('admin') && prefix === DEVICE_SK_PREFIX) {
        return [{ deviceId: 'phone', token: 'ExponentPushToken[abc]', platform: 'ios' }];
      }
      return [];
    });
    managementSend.mockResolvedValue(undefined);

    await deliverFanoutJob(joinJob);

    expect(managementSend).toHaveBeenCalledTimes(1);
    expect(sendDevicePushes).toHaveBeenCalledTimes(1);
    expect(enqueueStage).not.toHaveBeenCalled();
  });

  it('runs only the socket stage for a fallback job and hands the unreached off', async () => {
    queryBySkPrefix.mockImplementation(async (pk: string, prefix: string) => {
      if (pk === chatPk('c1') && prefix === CHAT_MEMBER_SK_PREFIX) return [{ userId: 'u1' }];
      return [];
    });

    await deliverFanoutJob(chatJob);

    expect(pushHandoffs()).toEqual([{ ...chatJob, userIds: ['u1'] }]);
    expect(sendDevicePushes).not.toHaveBeenCalled();
  });
});
