/**
 * Fan-out Lambda HTTP and SQS routing coverage.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  SQSBatchResponse,
  SQSEvent,
} from 'aws-lambda';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deliverFanoutJob = vi.fn();
const deliverSocketJob = vi.fn();
const deliverPushJob = vi.fn();

vi.mock('./deliver.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./deliver.js')>();
  return {
    ...actual,
    deliverFanoutJob: (...args: unknown[]) => deliverFanoutJob(...args),
    deliverSocketJob: (...args: unknown[]) => deliverSocketJob(...args),
    deliverPushJob: (...args: unknown[]) => deliverPushJob(...args),
  };
});

const SOCKET_QUEUE_ARN = 'arn:aws:sqs:us-east-1:123:gameplan-fanout-socket';
const PUSH_QUEUE_ARN = 'arn:aws:sqs:us-east-1:123:gameplan-fanout-push';

const { handler } = await import('./handler.js');

/**
 * Narrows a fan-out handler result to an HTTP response.
 *
 * @param result - The handler return value.
 * @returns The HTTP result.
 */
const httpResult = (
  result: APIGatewayProxyStructuredResultV2 | SQSBatchResponse,
): APIGatewayProxyStructuredResultV2 => {
  if (!('statusCode' in result)) throw new Error('expected an HTTP response');
  return result;
};

/**
 * Builds a minimal HTTP API event for fan-out routes.
 *
 * @param method - The HTTP method.
 * @param path - The request path.
 * @param body - Optional JSON body.
 * @returns An HTTP API event.
 */
const httpEvent = (
  method: string,
  path: string,
  body?: unknown,
): APIGatewayProxyEventV2 =>
  ({
    version: '2.0',
    rawPath: path,
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: { http: { method, path } },
  }) as APIGatewayProxyEventV2;

const validChatJob = {
  type: 'chat_message',
  chatId: 'c1',
  messageId: 'm1',
  senderId: 'u1',
  body: 'hi',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('fanout handler HTTP', () => {
  beforeEach(() => {
    deliverFanoutJob.mockReset();
    deliverFanoutJob.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns health for GET /fanout/health', async () => {
    const result = httpResult(await handler(httpEvent('GET', '/fanout/health')));
    expect(result).toMatchObject({ statusCode: 200 });
    expect(JSON.parse(String(result.body))).toEqual({ ok: true, service: 'fanout' });
  });

  it('returns health for GET /health', async () => {
    const result = httpResult(await handler(httpEvent('GET', '/health')));
    expect(result.statusCode).toBe(200);
  });

  it('delivers on POST /fanout/deliver', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/fanout/deliver', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverFanoutJob).toHaveBeenCalledWith(validChatJob);
  });

  it('returns 400 for an invalid deliver body', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/fanout/deliver', { type: 'nope' })));
    expect(result.statusCode).toBe(400);
    expect(JSON.parse(String(result.body))).toEqual({ error: 'invalid_body' });
    expect(deliverFanoutJob).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown HTTP route', async () => {
    const result = httpResult(await handler(httpEvent('GET', '/fanout/unknown')));
    expect(result.statusCode).toBe(404);
  });

  it('treats a missing rawPath as empty', async () => {
    const event = {
      version: '2.0',
      requestContext: { http: { method: 'POST', path: '/fanout/deliver' } },
      body: JSON.stringify(validChatJob),
    } as APIGatewayProxyEventV2;
    const result = httpResult(await handler(event));
    expect(result.statusCode).toBe(404);
  });

  it('returns 404 for POST on bare /fanout', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/fanout', validChatJob)));
    expect(result.statusCode).toBe(404);
  });

  it('delivers on POST /fanout/deliver/ with a trailing slash', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/fanout/deliver/', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverFanoutJob).toHaveBeenCalled();
  });

  it('delivers on POST /deliver without the /fanout prefix', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/deliver', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverFanoutJob).toHaveBeenCalled();
  });

  it('delivers on POST when the path has no leading slash', async () => {
    const result = httpResult(await handler(httpEvent('POST', 'deliver', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverFanoutJob).toHaveBeenCalled();
  });

  it('returns 404 for POST on root path', async () => {
    const result = httpResult(await handler(httpEvent('POST', '/', validChatJob)));
    expect(result.statusCode).toBe(404);
  });

  it('runs only the socket stage on POST /fanout/deliver/socket', async () => {
    deliverSocketJob.mockResolvedValue(undefined);
    const result = httpResult(await handler(httpEvent('POST', '/fanout/deliver/socket', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverSocketJob).toHaveBeenCalledWith(validChatJob);
    expect(deliverFanoutJob).not.toHaveBeenCalled();
  });

  it('runs only the push stage on POST /fanout/deliver/push', async () => {
    deliverPushJob.mockResolvedValue(undefined);
    const result = httpResult(await handler(httpEvent('POST', '/fanout/deliver/push', validChatJob)));
    expect(result.statusCode).toBe(204);
    expect(deliverPushJob).toHaveBeenCalledWith(validChatJob);
    expect(deliverFanoutJob).not.toHaveBeenCalled();
  });
});

describe('fanout handler SQS', () => {
  beforeEach(() => {
    deliverSocketJob.mockReset();
    deliverSocketJob.mockResolvedValue(undefined);
    deliverPushJob.mockReset();
    deliverPushJob.mockResolvedValue(undefined);
    process.env.FANOUT_SOCKET_QUEUE_ARN = SOCKET_QUEUE_ARN;
    process.env.FANOUT_PUSH_QUEUE_ARN = PUSH_QUEUE_ARN;
  });

  afterEach(() => {
    delete process.env.FANOUT_SOCKET_QUEUE_ARN;
    delete process.env.FANOUT_PUSH_QUEUE_ARN;
  });

  it('warns and continues on an invalid job body', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: SOCKET_QUEUE_ARN,
          body: JSON.stringify({ type: 'nope' }),
          messageId: 'bad-1',
        },
      ],
    } as SQSEvent;

    const result = await handler(event);

    expect(result).toEqual({ batchItemFailures: [] });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"event":"invalid_job"'),
    );
    expect(deliverSocketJob).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('runs the socket stage for a record from the socket queue', async () => {
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: SOCKET_QUEUE_ARN,
          body: JSON.stringify(validChatJob),
          messageId: 'ok-1',
        },
      ],
    } as SQSEvent;

    const result = await handler(event);

    expect(result).toEqual({ batchItemFailures: [] });
    expect(deliverSocketJob).toHaveBeenCalledWith(validChatJob);
    expect(deliverPushJob).not.toHaveBeenCalled();
  });

  it('runs the push stage for a record from the push queue', async () => {
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: PUSH_QUEUE_ARN,
          body: JSON.stringify(validChatJob),
          messageId: 'ok-2',
        },
      ],
    } as SQSEvent;

    const result = await handler(event);

    expect(result).toEqual({ batchItemFailures: [] });
    expect(deliverPushJob).toHaveBeenCalledWith(validChatJob);
    expect(deliverSocketJob).not.toHaveBeenCalled();
  });

  it('fails a record from an unknown queue without delivering it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: 'arn:aws:sqs:us-east-1:123:somewhere-else',
          body: JSON.stringify(validChatJob),
          messageId: 'stray-1',
        },
      ],
    } as SQSEvent;

    const result = await handler(event);

    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: 'stray-1' }] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"event":"unknown_queue"'));
    expect(deliverSocketJob).not.toHaveBeenCalled();
    expect(deliverPushJob).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('reports batch item failures when delivery throws', async () => {
    deliverSocketJob.mockRejectedValue(new Error('boom'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: SOCKET_QUEUE_ARN,
          body: JSON.stringify(validChatJob),
          messageId: 'fail-1',
        },
      ],
    } as SQSEvent;

    const result = await handler(event);

    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: 'fail-1' }] });
    expect(errorLog).toHaveBeenCalledWith(
      JSON.stringify({
        area: 'unknown',
        route: 'sqs',
        msg: 'boom',
        error: JSON.stringify(new Error('boom')),
      }),
    );
    errorLog.mockRestore();
  });

  it('stringifies non-Error delivery failures in the error log', async () => {
    deliverSocketJob.mockRejectedValue('plain failure');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const event = {
      Records: [
        {
          eventSource: 'aws:sqs',
          eventSourceARN: SOCKET_QUEUE_ARN,
          body: JSON.stringify(validChatJob),
          messageId: 'fail-2',
        },
      ],
    } as SQSEvent;

    await handler(event);

    expect(errorLog).toHaveBeenCalledWith(
      JSON.stringify({
        area: 'unknown',
        route: 'sqs',
        msg: 'plain failure',
        error: JSON.stringify('plain failure'),
      }),
    );
    errorLog.mockRestore();
  });
});

describe('fanout handler unknown events', () => {
  it('returns 404 for a non-HTTP non-SQS event', async () => {
    const result = httpResult(await handler({ requestContext: { routeKey: '$connect' } }));
    expect(result.statusCode).toBe(404);
  });
});
