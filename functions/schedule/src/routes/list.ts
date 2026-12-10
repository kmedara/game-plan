/**
 * Schedule window expansion route.
 */

import { scheduleWindowQuerySchema } from "@gameplan/schemas";
import { requireMembershipOrGuardian, requireUser } from "../../../lib/guards.js";
import { json } from "../../../lib/http.js";
import { route, withQueryValidation } from "../../../lib/pipeline.js";
import { listOccurrences } from "../schedule-store.js";
import { withScheduleErrors } from "./errors.js";

/**
 * Handles `GET /schedule/teams/:teamId?from=&to=`. A guardian of a child on
 * the team may read it without joining.
 *
 * @param event - The HTTP API event.
 * @param teamId - The team id from the path.
 * @returns Expanded occurrences and RSVPs in the window.
 */
export const handleListSchedule = route(
  "GET",
  "/schedule/teams/:teamId",
  withScheduleErrors(),
  requireUser(),
  withQueryValidation(scheduleWindowQuerySchema),
  requireMembershipOrGuardian(),
  async ({ teamId, query }) => {
    const schedule = await listOccurrences(teamId, query.from, query.to);
    return json(200, schedule);
  },
);
