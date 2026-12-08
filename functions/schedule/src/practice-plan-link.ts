/**
 * The practice plan shown on one event occurrence.
 *
 * Row: `TEAM#<teamId>` / `PRACTICE_LINK#<occurrence>#<eventId>`, holding the
 * plan id. Any occurrence can carry a plan, though practices are the usual
 * case. Deleting the plan (teams area) deletes its links, so a link never
 * points at nothing for long; a read that finds one anyway shows no plan.
 */

import type { PracticePlan, PracticePlanLink } from '@gameplan/types';
import {
  TABLE_PK,
  TABLE_SK,
  deleteItem,
  getItem,
  practicePlanLinkSk,
  practicePlanSk,
  putItem,
  teamPk,
} from '../../lib/dynamo/index.js';
import { assertLiveOccurrence, requireEvent, requireTeam } from './schedule-store.js';

/** Stored link row. */
type LinkItem = {
  teamId: string;
  eventId: string;
  occurrenceStartsAt: string;
  planId: string;
  linkedBy: string;
  linkedAt: string;
};

/**
 * Confirms the instant is a real, uncancelled occurrence of the event.
 *
 * @param teamId - The team.
 * @param eventId - The event.
 * @param occurrenceStartsAt - The occurrence instant from the client.
 * @returns The canonical occurrence instant.
 */
const requireOccurrence = async (teamId: string, eventId: string, occurrenceStartsAt: string): Promise<string> => {
  const [{ timeZone }, event] = await Promise.all([requireTeam(teamId), requireEvent(teamId, eventId)]);
  return assertLiveOccurrence(event, occurrenceStartsAt, timeZone);
};

/**
 * Loads a plan without its table keys.
 *
 * @param teamId - The team.
 * @param planId - The plan.
 * @returns The plan, or `undefined` when the team has none by that id.
 */
const loadPlan = async (teamId: string, planId: string): Promise<PracticePlan | undefined> => {
  const row = await getItem<PracticePlan & { PK?: unknown; SK?: unknown }>(teamPk(teamId), practicePlanSk(planId));
  if (row === undefined) return undefined;
  const { PK: _pk, SK: _sk, ...plan } = row;
  return plan;
};

/**
 * The plan linked to one occurrence.
 *
 * @param input - Team, event, and occurrence.
 * @returns The occurrence and its plan, if one is linked.
 */
export const getPracticePlanLink = async (input: {
  teamId: string;
  eventId: string;
  occurrenceStartsAt: string;
}): Promise<PracticePlanLink> => {
  const occurrenceIso = await requireOccurrence(input.teamId, input.eventId, input.occurrenceStartsAt);
  const link = await getItem<LinkItem>(teamPk(input.teamId), practicePlanLinkSk(occurrenceIso, input.eventId));
  const plan = link === undefined ? undefined : await loadPlan(input.teamId, link.planId);
  return {
    eventId: input.eventId,
    occurrenceStartsAt: occurrenceIso,
    ...(plan !== undefined ? { plan } : {}),
  };
};

/**
 * Links a plan to one occurrence, replacing any earlier one, or unlinks it.
 *
 * @param input - Team, event, occurrence, the plan (`null` to unlink), and the caller.
 * @returns The occurrence and its plan after the change.
 * @throws `practice_plan_not_found` for a plan the team does not have.
 */
export const putPracticePlanLink = async (input: {
  teamId: string;
  eventId: string;
  occurrenceStartsAt: string;
  planId: string | null;
  userId: string;
  now?: Date;
}): Promise<PracticePlanLink> => {
  const occurrenceIso = await requireOccurrence(input.teamId, input.eventId, input.occurrenceStartsAt);
  const sk = practicePlanLinkSk(occurrenceIso, input.eventId);
  if (input.planId === null) {
    await deleteItem(teamPk(input.teamId), sk);
    return { eventId: input.eventId, occurrenceStartsAt: occurrenceIso };
  }
  const plan = await loadPlan(input.teamId, input.planId);
  if (plan === undefined) throw new Error('practice_plan_not_found');
  await putItem({
    [TABLE_PK]: teamPk(input.teamId),
    [TABLE_SK]: sk,
    teamId: input.teamId,
    eventId: input.eventId,
    occurrenceStartsAt: occurrenceIso,
    planId: plan.planId,
    linkedBy: input.userId,
    linkedAt: (input.now ?? new Date()).toISOString(),
  } satisfies LinkItem & { PK: string; SK: string });
  return { eventId: input.eventId, occurrenceStartsAt: occurrenceIso, plan };
};
