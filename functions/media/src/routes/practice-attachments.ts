/**
 * Practice plan attachments: staff with `manage_practice_plans` sign an
 * upload, attach the file to a plan, and remove it. Members download it
 * through `presign-download` with `teamId`.
 */

import { attachPracticeFileBodySchema, practiceAttachmentUploadBodySchema } from '@gameplan/schemas';
import { requireMembership, requirePermission, requireUser } from '../../../lib/guards.js';
import { json } from '../../../lib/http.js';
import { route, withBodyValidation } from '../../../lib/pipeline.js';
import { signUpload } from '../media-store.js';
import { attachPracticeFile, detachPracticeFile } from '../practice-attachment-store.js';
import { withMediaErrors } from './errors.js';

/** `POST /media/teams/:teamId/practice-plans/uploads` */
export const handlePracticeAttachmentUpload = route(
  'POST',
  '/media/teams/:teamId/practice-plans/uploads',
  withMediaErrors(),
  requireUser(),
  withBodyValidation(practiceAttachmentUploadBodySchema),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ user, body }) => json(200, await signUpload(user.userId, body)),
);

/** `PUT /media/teams/:teamId/practice-plans/:planId/attachment` */
export const handleAttachPracticeFile = route(
  'PUT',
  '/media/teams/:teamId/practice-plans/:planId/attachment',
  withMediaErrors(),
  requireUser(),
  withBodyValidation(attachPracticeFileBodySchema),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ teamId, planId, user, body }) =>
    json(200, await attachPracticeFile({ teamId, planId, userId: user.userId, body })),
);

/** `DELETE /media/teams/:teamId/practice-plans/:planId/attachment` */
export const handleDetachPracticeFile = route(
  'DELETE',
  '/media/teams/:teamId/practice-plans/:planId/attachment',
  withMediaErrors(),
  requireUser(),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ teamId, planId, user }) => json(200, await detachPracticeFile({ teamId, planId, userId: user.userId })),
);
