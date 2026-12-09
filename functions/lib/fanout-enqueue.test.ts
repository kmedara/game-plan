/**
 * Unit tests for fan-out publish helpers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockSnsSend, MockSNSClient } = vi.hoisted(() => {
  const mockSnsSend = vi.fn();
  const MockSNSClient = vi.fn(function () {
    return { send: mockSnsSend };
  });
  return { mockSnsSend, MockSNSClient };
});

vi.mock('@aws-sdk/client-sns', () => ({
  SNSClient: MockSNSClient,
  PublishCommand: vi.fn(function (input: unknown) {
    return { input };
  }),
}));

const { enqueueFanout, fanoutPushMode, resetFanoutSnsClient } = await import(
  './fanout-enqueue.js'
);

const sampleJob = {
  type: 'schedule_changed' as const,
  teamId: 't1',
  eventId: 'e1',
};

describe('fanoutPushMode', () => {
  it('keeps socket-only jobs off the push path', () => {
    expect(fanoutPushMode(sampleJob)).toBe('never');
  });

  it('pushes chat messages only as a fallback', () => {
    expect(
      fanoutPushMode({
        type: 'chat_message',
        chatId: 'c1',
        messageId: 'm1',
        senderId: 'u1',
        body: 'hi',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toBe('fallback');
  });

  it('always pushes join requests', () => {
    expect(
      fanoutPushMode({
        type: 'join_requested',
        teamId: 't1',
        requestId: 'r1',
        teamName: 'Hawks',
        requesterDisplayName: 'Ada',
      }),
    ).toBe('always');
  });
});

describe('enqueueFanout', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    resetFanoutSnsClient();
    MockSNSClient.mockClear();
    mockSnsSend.mockReset();
    vi.stubGlobal('fetch', vi.fn());
    process.env = { ...envBackup };
    delete process.env.FANOUT_TOPIC_ARN;
    delete process.env.FANOUT_DELIVER_URL;
  });

  afterEach(() => {
    process.env = envBackup;
    vi.unstubAllGlobals();
    resetFanoutSnsClient();
  });

  it('does nothing when neither topic nor deliver URL is configured', async () => {
    await enqueueFanout(sampleJob);

    expect(MockSNSClient).not.toHaveBeenCalled();
    expect(mockSnsSend).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('publishes with type and push-mode attributes when FANOUT_TOPIC_ARN is set', async () => {
    process.env.FANOUT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123:gameplan-fanout';
    mockSnsSend.mockResolvedValueOnce({});

    await enqueueFanout(sampleJob);

    expect(MockSNSClient).toHaveBeenCalledOnce();
    expect(mockSnsSend).toHaveBeenCalledOnce();
    expect(mockSnsSend.mock.calls[0][0].input).toEqual({
      TopicArn: 'arn:aws:sns:us-east-1:123:gameplan-fanout',
      Message: JSON.stringify(sampleJob),
      MessageAttributes: {
        type: { DataType: 'String', StringValue: 'schedule_changed' },
        pushMode: { DataType: 'String', StringValue: 'never' },
      },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('posts to the deliver URL when the topic ARN is unset', async () => {
    process.env.FANOUT_DELIVER_URL = 'http://localhost:9000/fanout/deliver';
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true } as Response);

    await enqueueFanout(sampleJob);

    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith('http://localhost:9000/fanout/deliver', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sampleJob),
    });
    expect(MockSNSClient).not.toHaveBeenCalled();
  });

  it('throws when the deliver URL returns a non-success status', async () => {
    process.env.FANOUT_DELIVER_URL = 'http://localhost:9000/fanout/deliver';
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, status: 503 } as Response);

    await expect(enqueueFanout(sampleJob)).rejects.toThrow(
      'fanout_deliver_failed_503',
    );
  });

  it('creates a fresh SNS client after resetFanoutSnsClient', async () => {
    process.env.FANOUT_TOPIC_ARN = 'arn:aws:sns:us-east-1:123:gameplan-fanout';
    mockSnsSend.mockResolvedValue({});

    await enqueueFanout(sampleJob);
    resetFanoutSnsClient();
    await enqueueFanout(sampleJob);

    expect(MockSNSClient).toHaveBeenCalledTimes(2);
  });
});
