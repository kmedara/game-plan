/**
 * The practice plan on one event occurrence: every member sees it next to
 * RSVP; staff with `manage_practice_plans` link or unlink it.
 */

import { practicePlanLinkQuerySchema, putPracticePlanLinkBodySchema } from "@gameplan/schemas";
import { requireMembership, requirePermission, requireUser } from "../../../lib/guards.js";
import { json } from "../../../lib/http.js";
import { route, withBodyValidation, withQueryValidation } from "../../../lib/pipeline.js";
import { getPracticePlanLink, putPracticePlanLink } from "../practice-plan-link.js";
import { withScheduleErrors } from "./errors.js";

/** `GET /schedule/teams/:teamId/practice-plan?eventId&occurrenceStartsAt` */
export const handleGetPracticePlanLink = route(
  "GET",
  "/schedule/teams/:teamId/practice-plan",
  withScheduleErrors(),
  requireUser(),
  withQueryValidation(practicePlanLinkQuerySchema),
  requireMembership(),
  async ({ teamId, query }) =>
    json(
      200,
      await getPracticePlanLink({ teamId, eventId: query.eventId, occurrenceStartsAt: query.occurrenceStartsAt }),
    ),
);

/** `PUT /schedule/teams/:teamId/practice-plan` — `planId: null` unlinks. */
export const handlePutPracticePlanLink = route(
  "PUT",
  "/schedule/teams/:teamId/practice-plan",
  withScheduleErrors(),
  requireUser(),
  withBodyValidation(putPracticePlanLinkBodySchema),
  requireMembership(),
  requirePermission("manage_practice_plans"),
  async ({ teamId, user, body }) =>
    json(
      200,
      await putPracticePlanLink({
        teamId,
        eventId: body.eventId,
        occurrenceStartsAt: body.occurrenceStartsAt,
        planId: body.planId,
        userId: user.userId,
      }),
    ),
);
