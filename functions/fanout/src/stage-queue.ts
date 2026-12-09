/**
 * Puts a fan-out job straight onto one delivery stage's queue.
 *
 * Producers publish to the topic (`functions/lib/fanout-enqueue.ts`). Fan-out
 * itself uses this for work that must reach one stage only: a slice of a large
 * job, a throttle retry, or the push handoff for recipients no socket reached.
 * Local work posts to that stage's deliver route when no queue URL is set.
 */

import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import type { FanoutJob } from '@gameplan/types';

/** The two delivery stages, each fed by its own queue. */
export type FanoutStage = 'socket' | 'push';

/** Lazily created SQS client for stage enqueues. */
let client: SQSClient | undefined;

/**
 * Returns the SQS client, creating it on first use.
 *
 * @returns The SQS client.
 */
const getClient = (): SQSClient => {
  client ??= new SQSClient({});
  return client;
};

/**
 * Resets the cached client (tests only).
 */
export const resetStageQueueClient = (): void => {
  client = undefined;
};

/** Options for one stage enqueue. */
export type StageEnqueueOptions = {
  /**
   * Seconds before the message becomes visible.
   *
   * Used when a throttled slice is put back on the queue. The local deliver
   * route has no delay; that path posts immediately.
   */
  delaySeconds?: number;
};

/**
 * Clamps a queue delay to the range Amazon Simple Queue Service accepts.
 *
 * @param value - Requested delay in seconds.
 * @returns An integer from 1 to 900, or `undefined` when no delay applies.
 */
const delaySeconds = (value: number | undefined): number | undefined => {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.min(900, Math.floor(value));
};

/**
 * Reads the queue URL for a stage.
 *
 * @param stage - The delivery stage.
 * @returns The URL, or an empty string when unset.
 */
const queueUrl = (stage: FanoutStage): string =>
  (stage === 'socket' ? process.env.FANOUT_SOCKET_QUEUE_URL : process.env.FANOUT_PUSH_QUEUE_URL) ?? '';

/**
 * Whether a job for this stage has somewhere to go.
 *
 * @param stage - The delivery stage.
 * @returns `true` when the stage's queue or the local deliver URL is set.
 */
export const stageConfigured = (stage: FanoutStage): boolean =>
  queueUrl(stage).length > 0 || (process.env.FANOUT_DELIVER_URL ?? '').length > 0;

/**
 * Enqueues a job for one stage.
 *
 * Throws when neither the stage's queue nor the local deliver URL is set, so
 * the current message stays on its queue instead of dropping the work.
 *
 * @param stage - The stage that should run the job.
 * @param job - The delivery job body.
 * @param options - Optional queue delay for a throttle retry.
 */
export const enqueueStage = async (
  stage: FanoutStage,
  job: FanoutJob,
  options?: StageEnqueueOptions,
): Promise<void> => {
  const url = queueUrl(stage);
  if (url.length > 0) {
    const delay = delaySeconds(options?.delaySeconds);
    await getClient().send(
      new SendMessageCommand({
        QueueUrl: url,
        MessageBody: JSON.stringify(job),
        ...(delay !== undefined ? { DelaySeconds: delay } : {}),
      }),
    );
    return;
  }

  const deliverUrl = process.env.FANOUT_DELIVER_URL ?? '';
  if (deliverUrl.length === 0) throw new Error(`fanout_${stage}_queue_unset`);

  const response = await fetch(`${deliverUrl.replace(/\/+$/u, '')}/${stage}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(job),
  });
  if (!response.ok) {
    throw new Error(`fanout_deliver_failed_${response.status}`);
  }
};
