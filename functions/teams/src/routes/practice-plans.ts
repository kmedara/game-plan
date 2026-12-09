/**
 * Practice plan routes: every member reads the team's plans; staff with
 * `manage_practice_plans` write them.
 *
 * Reading and editing never need a paid plan. Only creating is limited, in the
 * store, by the team's `practicePlans` count. The organization's shared library
 * needs the organization plan (`orgFeatures`), which a member team carries.
 */

import {
  copyPracticePlanBodySchema,
  createPracticePlanBodySchema,
  updatePracticePlanBodySchema,
} from '@gameplan/schemas';
import { requireEntitlement } from '../../../lib/entitlements.js';
import { requireMembership, requirePermission, requireUser } from '../../../lib/guards.js';
import { json } from '../../../lib/http.js';
import { route, withBodyValidation } from '../../../lib/pipeline.js';
import {
  copyPracticePlanFromLibrary,
  createPracticePlan,
  deletePracticePlan,
  getPracticePlan,
  listPracticePlans,
  listTeamPracticeLibrary,
  updatePracticePlan,
} from '../practice-plan-store.js';
import { withTeamsErrors } from './errors.js';

/** `GET /teams/:teamId/practice-plans` */
export const handleListPracticePlans = route(
  'GET',
  '/teams/:teamId/practice-plans',
  withTeamsErrors(),
  requireUser(),
  requireMembership(),
  async ({ teamId }) => json(200, await listPracticePlans(teamId)),
);

/** `POST /teams/:teamId/practice-plans` */
export const handleCreatePracticePlan = route(
  'POST',
  '/teams/:teamId/practice-plans',
  withTeamsErrors(),
  requireUser(),
  withBodyValidation(createPracticePlanBodySchema),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ teamId, user, body }) => json(201, await createPracticePlan({ teamId, userId: user.userId, body })),
);

/** `GET /teams/:teamId/practice-plans/:planId` */
export const handleGetPracticePlan = route(
  'GET',
  '/teams/:teamId/practice-plans/:planId',
  withTeamsErrors(),
  requireUser(),
  requireMembership(),
  async ({ teamId, planId }) => json(200, await getPracticePlan(teamId, planId)),
);

/** `PATCH /teams/:teamId/practice-plans/:planId` */
export const handleUpdatePracticePlan = route(
  'PATCH',
  '/teams/:teamId/practice-plans/:planId',
  withTeamsErrors(),
  requireUser(),
  withBodyValidation(updatePracticePlanBodySchema),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ teamId, planId, user, body }) =>
    json(200, await updatePracticePlan({ teamId, planId, userId: user.userId, body })),
);

/** `DELETE /teams/:teamId/practice-plans/:planId` */
export const handleDeletePracticePlan = route(
  'DELETE',
  '/teams/:teamId/practice-plans/:planId',
  withTeamsErrors(),
  requireUser(),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  async ({ teamId, planId }) => {
    await deletePracticePlan(teamId, planId);
    return { statusCode: 204 };
  },
);

/** `GET /teams/:teamId/practice-library` — the plans the team's organization shares. */
export const handleListTeamPracticeLibrary = route(
  'GET',
  '/teams/:teamId/practice-library',
  withTeamsErrors(),
  requireUser(),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  requireEntitlement('orgFeatures'),
  async ({ teamId }) => json(200, await listTeamPracticeLibrary(teamId)),
);

/** `POST /teams/:teamId/practice-plans/from-library` — copy a library plan onto the team. */
export const handleCopyPracticePlan = route(
  'POST',
  '/teams/:teamId/practice-plans/from-library',
  withTeamsErrors(),
  requireUser(),
  withBodyValidation(copyPracticePlanBodySchema),
  requireMembership(),
  requirePermission('manage_practice_plans'),
  requireEntitlement('orgFeatures'),
  async ({ teamId, user, body }) =>
    json(201, await copyPracticePlanFromLibrary({ teamId, userId: user.userId, entryId: body.entryId })),
);
