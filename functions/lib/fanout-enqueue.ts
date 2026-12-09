/**
 * Best-effort publish onto the fan-out Amazon Simple Notification Service (SNS) topic.
 *
 * Chat and schedule write the durable row first, then publish one job here.
 * The topic copies it to the socket queue, and to the push queue when the job
 * always pushes. Local day-to-day work posts to the fan-out HTTP deliver route
 * when `FANOUT_DELIVER_URL` is set and the topic ARN is unset.
 */

import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import type { FanoutJob } from '@gameplan/types';

/**
 * When a job reaches registered devices.
 *
 * `never` is socket only. `fallback` pushes to recipients no socket reached.
 * `always` pushes to every recipient, whether or not a socket took the event.
 */
export type FanoutPushMode = 'never' | 'fallback' | 'always';

/** Push mode for each job type. A new type must be listed here. */
const PUSH_MODES: Record<FanoutJob['type'], FanoutPushMode> = {
  schedule_changed: 'never',
  signups_changed: 'never',
  poll_updated: 'never',
  chat_message: 'fallback',
  event_moved: 'fallback',
  join_requested: 'always',
  event_reminder: 'always',
  dues_reminder: 'always',
  waiver_reminder: 'always',
  payment_received: 'always',
};

/**
 * Reads how a job is pushed.
 *
 * The topic's push subscription filters on this value, so only `always` jobs
 * reach the push queue directly.
 *
 * @param job - The delivery job.
 * @returns The job type's push mode.
 */
export const fanoutPushMode = (job: FanoutJob): FanoutPushMode => PUSH_MODES[job.type];

/** Lazily created SNS client shared by area Lambdas that publish fan-out jobs. */
let client: SNSClient | undefined;

/**
 * Returns the shared SNS client, creating it on first use.
 *
 * @returns The SNS client.
 */
const getClient = (): SNSClient => {
  client ??= new SNSClient({});
  return client;
};

/**
 * Resets the cached client (tests only).
 */
export const resetFanoutSnsClient = (): void => {
  client = undefined;
};

/**
 * Publishes a fan-out job when a topic ARN or local deliver URL is configured.
 *
 * @param job - The delivery job body.
 */
export const enqueueFanout = async (job: FanoutJob): Promise<void> => {
  const topicArn = process.env.FANOUT_TOPIC_ARN;
  if (topicArn !== undefined && topicArn.length > 0) {
    await getClient().send(
      new PublishCommand({
        TopicArn: topicArn,
        Message: JSON.stringify(job),
        MessageAttributes: {
          type: { DataType: 'String', StringValue: job.type },
          pushMode: { DataType: 'String', StringValue: fanoutPushMode(job) },
        },
      }),
    );
    return;
  }

  const deliverUrl = process.env.FANOUT_DELIVER_URL;
  if (deliverUrl === undefined || deliverUrl.length === 0) return;

  const response = await fetch(deliverUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(job),
  });
  if (!response.ok) {
    throw new Error(`fanout_deliver_failed_${response.status}`);
  }
};
