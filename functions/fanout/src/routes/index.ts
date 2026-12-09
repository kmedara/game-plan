/**
 * Fan-out route handlers.
 */

import type { HttpRoute } from '../../../lib/pipeline.js';
import { handleDeliver, handleDeliverPush, handleDeliverSocket } from './deliver.js';
import { handleSqs } from './sqs.js';

export { handleDeliver, handleDeliverPush, handleDeliverSocket, handleSqs };

/** The local HTTP deliver routes. SQS batches are not matched here. */
export const httpRoutes: readonly HttpRoute[] = [handleDeliver, handleDeliverSocket, handleDeliverPush];
