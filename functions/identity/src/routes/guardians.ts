/**
 * Guardian list, invite, accept, decline, and remove routes.
 */

import { createGuardianInviteBodySchema } from '@gameplan/schemas';
import { requireUser } from '../../../lib/guards.js';
import { json } from '../../../lib/http.js';
import { route, withBodyValidation } from '../../../lib/pipeline.js';
import {
  acceptGuardianInvite,
  cancelGuardianInvite,
  createGuardianInvite,
  listFamily,
  removeGuardianLink,
} from '../../../lib/guardians.js';
import { withIdentityErrors } from './session.js';

/**
 * Handles `GET /identity/guardians`.
 *
 * @param event - The HTTP API event.
 * @returns The caller's guardians, children, and pending invites.
 */
export const handleListFamily = route(
  'GET',
  '/identity/guardians',
  withIdentityErrors(),
  requireUser(),
  async ({ user }) => json(200, await listFamily(user.userId)),
);

/**
 * Handles `DELETE /identity/guardians/invites/:inviteId`: the minor withdraws
 * an invite, or the adult declines it.
 *
 * @param event - The HTTP API event.
 * @param inviteId - The invite id from the path.
 * @returns An empty 204.
 */
export const handleCancelGuardianInvite = route(
  'DELETE',
  '/identity/guardians/invites/:inviteId',
  withIdentityErrors(),
  requireUser(),
  async ({ user, inviteId }) => {
    await cancelGuardianInvite(inviteId, user.userId);
    return json(204, {});
  },
);

/**
 * Handles `POST /identity/guardians`.
 *
 * @param event - The HTTP API event.
 * @returns The pending invite.
 */
export const handleCreateGuardianInvite = route(
  'POST',
  '/identity/guardians',
  withIdentityErrors(),
  requireUser(),
  withBodyValidation(createGuardianInviteBodySchema),
  async ({ user, body }) => {
    const invite = await createGuardianInvite(user.userId, body.email);
    return json(201, invite);
  },
);

/**
 * Handles `POST /identity/guardians/:inviteId/accept`.
 *
 * @param event - The HTTP API event.
 * @param inviteId - The invite id from the path.
 * @returns The confirmed link.
 */
export const handleAcceptGuardianInvite = route(
  'POST',
  '/identity/guardians/:inviteId/accept',
  withIdentityErrors(),
  requireUser(),
  async ({ user, inviteId }) => {
    const link = await acceptGuardianInvite(inviteId, user.userId);
    return json(200, link);
  },
);

/**
 * Handles `DELETE /identity/guardians/:otherUserId`.
 *
 * @param event - The HTTP API event.
 * @param otherUserId - The other person in the link, or the minor when an admin removes it.
 * @returns An empty 204.
 */
export const handleRemoveGuardianLink = route(
  'DELETE',
  '/identity/guardians/:otherUserId',
  withIdentityErrors(),
  requireUser(),
  async ({ user, otherUserId }) => {
    await removeGuardianLink(user.userId, otherUserId);
    return json(204, {});
  },
);
