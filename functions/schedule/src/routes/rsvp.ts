/**
 * Per-occurrence RSVP route.
 */

import { rsvpBodySchema } from "@gameplan/schemas";
import { isGuardianOf } from "../../../lib/guardians.js";
import { requireMembershipOrGuardian, requireUser } from "../../../lib/guards.js";
import { json } from "../../../lib/http.js";
import { route, withBodyValidation } from "../../../lib/pipeline.js";
import { listTeamMemberIds } from "../../../lib/team-roster.js";
import { upsertRsvp } from "../schedule-store.js";
import { withScheduleErrors } from "./errors.js";

/**
 * Handles `PUT /schedule/teams/:teamId/rsvps`.
 *
 * A member answers for themselves. A linked guardian may answer for a child
 * on the team by sending `forUserId`, whether or not they are on the team
 * themselves; the row records who answered, so the child still sees it and
 * may change it.
 *
 * @param event - The HTTP API event.
 * @param teamId - The team id from the path.
 * @returns The stored RSVP.
 */
export const handleUpsertRsvp = route(
  "PUT",
  "/schedule/teams/:teamId/rsvps",
  withScheduleErrors(),
  requireUser(),
  withBodyValidation(rsvpBodySchema),
  requireMembershipOrGuardian(),
  async ({ teamId, user, guardianOnly, body }) => {
    const forUserId = body.forUserId ?? user.userId;
    const forChild = forUserId !== user.userId;
    if (guardianOnly && !forChild) throw new Error("not_a_member");
    if (forChild) {
      if (!(await isGuardianOf(user.userId, forUserId))) throw new Error("forbidden");
      if (!(await listTeamMemberIds(teamId)).includes(forUserId)) throw new Error("rsvp_member_not_found");
    }
    const rsvp = await upsertRsvp({
      teamId,
      userId: forUserId,
      eventId: body.eventId,
      occurrenceStartsAt: body.occurrenceStartsAt,
      status: body.status,
      ...(forChild ? { setBy: user.userId } : {}),
    });
    return json(200, rsvp);
  },
);
