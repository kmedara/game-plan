/**
 * Local HTTP deliver routes used when the topic and queues are not running on the laptop.
 *
 * Producers post to `/fanout/deliver`, which runs both stages as the topic
 * would. Fan-out posts slices, throttle retries, and push handoffs back to the
 * stage routes.
 */

import type { FanoutJob } from '@gameplan/types';
import { badRequest, parseJsonBody } from '../../../lib/http.js';
import { route, type HttpRoute } from '../../../lib/pipeline.js';
import { deliverFanoutJob, deliverPushJob, deliverSocketJob, parseFanoutJob } from '../deliver.js';

/**
 * Builds a `POST` route that parses a job body and runs `deliver` on it.
 *
 * @param path - The route path.
 * @param deliver - The stage (or both) to run.
 * @returns The route: `204` on success, or `400` for a bad body.
 */
const deliverRoute = <const Path extends `/${string}`>(
  path: Path,
  deliver: (job: FanoutJob) => Promise<void>,
): HttpRoute =>
  route('POST', path, async ({ event }) => {
    const body = parseJsonBody(event);
    const job = parseFanoutJob(body);
    if (job === undefined) return badRequest('invalid_body');
    await deliver(job);
    return { statusCode: 204 };
  });

/** Handles `POST /fanout/deliver`: both stages, as the topic would. */
export const handleDeliver = deliverRoute('/fanout/deliver', (job) => deliverFanoutJob(job));

/** Handles `POST /fanout/deliver/socket`: the socket stage only. */
export const handleDeliverSocket = deliverRoute('/fanout/deliver/socket', (job) => deliverSocketJob(job));

/** Handles `POST /fanout/deliver/push`: the push stage only. */
export const handleDeliverPush = deliverRoute('/fanout/deliver/push', (job) => deliverPushJob(job));
