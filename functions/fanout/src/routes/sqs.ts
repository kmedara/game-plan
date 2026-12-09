/**
 * Fan-out Amazon Simple Queue Service (SQS) consumer route.
 *
 * One function consumes both stage queues. Each record names the queue it came
 * from, and that picks the stage.
 */

import type { SQSBatchResponse, SQSEvent, SQSRecord } from 'aws-lambda';
import { errorMessage, functionArea, logError } from '../../../lib/log.js';
import { deliverPushJob, deliverSocketJob, parseFanoutJob } from '../deliver.js';
import type { FanoutStage } from '../stage-queue.js';

/**
 * Reads which stage a record belongs to from its source queue ARN.
 *
 * @param record - One SQS record.
 * @returns The stage, or `undefined` when the queue is not a known stage queue.
 */
const stageOf = (record: SQSRecord): FanoutStage | undefined => {
  const source = record.eventSourceARN;
  if (source === undefined || source.length === 0) return undefined;
  if (source === process.env.FANOUT_SOCKET_QUEUE_ARN) return 'socket';
  if (source === process.env.FANOUT_PUSH_QUEUE_ARN) return 'push';
  return undefined;
};

/**
 * Delivers each SQS record and reports per-message failures for partial retry.
 *
 * @param event - The SQS batch from the socket or push queue.
 * @returns Batch item failures for records that could not be delivered.
 */
export const handleSqs = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: { itemIdentifier: string }[] = [];

  for (const record of event.Records) {
    const stage = stageOf(record);
    if (stage === undefined) {
      // A misrouted record stays on its queue and reaches the dead-letter queue.
      console.warn(
        JSON.stringify({
          service: 'fanout',
          event: 'unknown_queue',
          messageId: record.messageId,
          eventSourceARN: record.eventSourceARN,
        }),
      );
      batchItemFailures.push({ itemIdentifier: record.messageId });
      continue;
    }

    try {
      const parsed = JSON.parse(record.body) as unknown;
      const job = parseFanoutJob(parsed);
      if (job === undefined) {
        console.warn(
          JSON.stringify({
            service: 'fanout',
            event: 'invalid_job',
            messageId: record.messageId,
          }),
        );
        continue;
      }
      await (stage === 'push' ? deliverPushJob(job) : deliverSocketJob(job));
    } catch (error: unknown) {
      logError({
        area: functionArea(),
        route: 'sqs',
        msg: errorMessage(error),
        error,
      });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
