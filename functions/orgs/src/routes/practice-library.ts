/**
 * An organization's shared practice library: admins see and prune it; a coach
 * on a member team publishes to it.
 */

import { publishPracticePlanBodySchema } from '@gameplan/schemas';
import { requireUser } from '../../../lib/guards.js';
import { json } from '../../../lib/http.js';
import { route, withBodyValidation } from '../../../lib/pipeline.js';
import { listPracticeLibrary, publishPracticePlan, removePracticeLibraryEntry } from '../practice-library.js';
import { withOrgsErrors } from './errors.js';

/** `GET /orgs/:orgId/practice-library` */
export const handleListPracticeLibrary = route(
  'GET',
  '/orgs/:orgId/practice-library',
  withOrgsErrors(),
  requireUser(),
  async ({ orgId, user }) => json(200, { orgId, entries: await listPracticeLibrary(orgId, user.userId) }),
);

/** `POST /orgs/:orgId/practice-library` — publish a copy of a member team's plan. Needs the organization plan. */
export const handlePublishPracticePlan = route(
  'POST',
  '/orgs/:orgId/practice-library',
  withOrgsErrors(),
  requireUser(),
  withBodyValidation(publishPracticePlanBodySchema),
  async ({ orgId, user, body }) =>
    json(201, await publishPracticePlan({ orgId, userId: user.userId, teamId: body.teamId, planId: body.planId })),
);

/** `DELETE /orgs/:orgId/practice-library/:entryId` — teams' copies stay. */
export const handleRemovePracticeLibraryEntry = route(
  'DELETE',
  '/orgs/:orgId/practice-library/:entryId',
  withOrgsErrors(),
  requireUser(),
  async ({ orgId, entryId, user }) => {
    await removePracticeLibraryEntry({ orgId, entryId, userId: user.userId });
    return { statusCode: 204, body: '' };
  },
);
