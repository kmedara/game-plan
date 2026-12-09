/**
 * Unit tests for stage queue enqueues.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSqsSend, MockSQSClient } = vi.hoisted(() => {
  const mockSqsSend = vi.fn();
  const MockSQSClient = vi.fn(function () {
    return { send: mockSqsSend };
  });
  return { mockSqsSend, MockSQSClient };
});

vi.mock('@aws-sdk/client-sqs', () => ({
  SQSClient: MockSQSClient,
  SendMessageCommand: vi.fn(function (input: unknown) {
    return { input };
  }),
}));

const { enqueueStage, resetStageQueueClient, stageConfigured } = await import('./stage-queue.js');

const sampleJob = {
  type: 'schedule_changed' as const,
  teamId: 't1',
  eventId: 'e1',
};

describe('enqueueStage', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    resetStageQueueClient();
    MockSQSClient.mockClear();
    mockSqsSend.mockReset();
    mockSqsSend.mockResolvedValue({});
    vi.stubGlobal('fetch', vi.fn());
    process.env = { ...envBackup };
    delete process.env.FANOUT_SOCKET_QUEUE_URL;
    delete process.env.FANOUT_PUSH_QUEUE_URL;
    delete process.env.FANOUT_DELIVER_URL;
  });

  afterEach(() => {
    process.env = envBackup;
    vi.unstubAllGlobals();
    resetStageQueueClient();
  });

  it('sends socket jobs to the socket queue and push jobs to the push queue', async () => {
    process.env.FANOUT_SOCKET_QUEUE_URL = 'https://sqs.example/socket';
    process.env.FANOUT_PUSH_QUEUE_URL = 'https://sqs.example/push';

    await enqueueStage('socket', sampleJob);
    await enqueueStage('push', sampleJob);

    expect(mockSqsSend.mock.calls.map((call) => call[0].input.QueueUrl)).toEqual([
      'https://sqs.example/socket',
      'https://sqs.example/push',
    ]);
    expect(mockSqsSend.mock.calls[0][0].input).toMatchObject({ MessageBody: JSON.stringify(sampleJob) });
    expect(mockSqsSend.mock.calls[0][0].input.DelaySeconds).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sets DelaySeconds when a throttle retry asks for a delay', async () => {
    process.env.FANOUT_SOCKET_QUEUE_URL = 'https://sqs.example/socket';

    await enqueueStage('socket', sampleJob, { delaySeconds: 2.8 });

    expect(mockSqsSend.mock.calls[0][0].input.DelaySeconds).toBe(2);
  });

  it('posts to the stage deliver route when the stage queue is unset', async () => {
    process.env.FANOUT_DELIVER_URL = 'http://localhost:9000/fanout/deliver/';
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true } as Response);

    await enqueueStage('push', sampleJob);

    expect(fetch).toHaveBeenCalledWith('http://localhost:9000/fanout/deliver/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sampleJob),
    });
    expect(MockSQSClient).not.toHaveBeenCalled();
  });

  it('throws when the deliver route returns a non-success status', async () => {
    process.env.FANOUT_DELIVER_URL = 'http://localhost:9000/fanout/deliver';
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 503 } as Response);

    await expect(enqueueStage('socket', sampleJob)).rejects.toThrow('fanout_deliver_failed_503');
  });

  it('throws rather than dropping the job when nothing is configured', async () => {
    await expect(enqueueStage('push', sampleJob)).rejects.toThrow('fanout_push_queue_unset');
    expect(mockSqsSend).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports whether a stage has somewhere to go', () => {
    expect(stageConfigured('socket')).toBe(false);
    process.env.FANOUT_PUSH_QUEUE_URL = 'https://sqs.example/push';
    expect(stageConfigured('socket')).toBe(false);
    expect(stageConfigured('push')).toBe(true);
    process.env.FANOUT_DELIVER_URL = 'http://localhost:9000/fanout/deliver';
    expect(stageConfigured('socket')).toBe(true);
  });
});
