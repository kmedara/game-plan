/**
 * Team practice plans: the sessions staff write and the roster reads.
 *
 * Rows on `TEAM#<teamId>`:
 * - `PRACTICE#<planId>` — one plan.
 * - `PRACTICE_OBJECT#<objectKey>` — lets members download the plan's attached
 *   file. The media area writes it when a file is attached.
 * - `PRACTICE_LINK#<occurrence>#<eventId>` — the plan shown on one event
 *   occurrence. The schedule area writes it.
 *
 * A plan is owned by the team, not by whoever wrote it, so any coach with
 * `manage_practice_plans` can edit it. The count limit is
 * `PLAN_LIMITS.practicePlans` and applies only on create (including a copy from
 * the organization's library), so a team over the limit can still read and
 * tidy what it has.
 */

import { randomUUID } from 'node:crypto';
import { underLimit } from '@gameplan/rules';
import type {
  CreatePracticePlanBody,
  PracticeLibraryEntry,
  PracticeLibraryList,
  PracticePlan,
  PracticePlanList,
  UpdatePracticePlanBody,
} from '@gameplan/schemas';
import {
  ORG_PRACTICE_LIBRARY_SK_PREFIX,
  PRACTICE_PLAN_LINK_SK_PREFIX,
  PRACTICE_PLAN_SK_PREFIX,
  TABLE_PK,
  TABLE_SK,
  deleteItem,
  getItem,
  orgPk,
  orgPracticeLibrarySk,
  practiceObjectSk,
  practicePlanSk,
  putItem,
  queryBySkPrefix,
  teamPk,
} from '../../lib/dynamo/index.js';
import { loadTeamEntitlements } from '../../lib/entitlements.js';
import { orgIdOfTeam } from '../../lib/orgs.js';

/** `TEAM#<teamId>` / `PRACTICE#<planId>`: the wire plan, with its table keys. */
type PracticePlanRow = PracticePlan & { PK?: unknown; SK?: unknown };

/** `TEAM#<teamId>` / `PRACTICE_LINK#<occurrence>#<eventId>`, as much as plans read of it. */
type LinkRow = { planId?: unknown; SK?: unknown };

/** `ORG#<orgId>` / `PRACTICE_LIBRARY#<entryId>`. */
type LibraryRow = PracticeLibraryEntry & { PK?: unknown; SK?: unknown };

/**
 * Drops table keys from a stored row.
 *
 * @param row - The stored row.
 * @returns The plan.
 */
const withoutKeys = ({ PK: _pk, SK: _sk, ...plan }: PracticePlanRow): PracticePlan => plan;

/**
 * Drops table keys from a library row.
 *
 * @param row - The stored row.
 * @returns The entry.
 */
const entryWithoutKeys = ({ PK: _pk, SK: _sk, ...entry }: LibraryRow): PracticeLibraryEntry => entry;

/**
 * Sets an optional field, or removes it when the patch clears it with `null`.
 *
 * `undefined` in the patch means "leave it alone".
 *
 * @param plan - The plan being built.
 * @param key - The optional field.
 * @param value - The patch value.
 */
const patchOptional = <K extends 'durationMinutes' | 'notes' | 'link'>(
  plan: PracticePlan,
  key: K,
  value: PracticePlan[K] | null | undefined,
): void => {
  if (value === undefined) return;
  if (value === null) delete plan[key];
  else plan[key] = value;
};

/**
 * Every practice plan on a team, newest edit first.
 *
 * @param teamId - The team.
 * @returns The plans.
 */
export const listPracticePlans = async (teamId: string): Promise<PracticePlanList> => {
  const rows = await queryBySkPrefix<PracticePlanRow>(teamPk(teamId), PRACTICE_PLAN_SK_PREFIX);
  return {
    teamId,
    plans: rows.map(withoutKeys).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
  };
};

/**
 * One practice plan.
 *
 * @param teamId - The team.
 * @param planId - The plan.
 * @returns The plan.
 * @throws `practice_plan_not_found` when the team has no such plan.
 */
export const getPracticePlan = async (teamId: string, planId: string): Promise<PracticePlan> => {
  const row = await getItem<PracticePlanRow>(teamPk(teamId), practicePlanSk(planId));
  if (row === undefined) throw new Error('practice_plan_not_found');
  return withoutKeys(row);
};

/**
 * Throws unless the team's plan allows one more practice plan.
 *
 * @param teamId - The team.
 * @throws `plan_limit_reached`.
 */
const assertRoomForPlan = async (teamId: string): Promise<void> => {
  const entitlements = await loadTeamEntitlements(teamId);
  const existing = await queryBySkPrefix(teamPk(teamId), PRACTICE_PLAN_SK_PREFIX);
  if (!underLimit(existing.length, entitlements.practicePlans)) throw new Error('plan_limit_reached');
};

/**
 * Stores a plan and, when it carries a file, the row that lets members download it.
 *
 * @param plan - The plan to store.
 */
const putPlan = async (plan: PracticePlan): Promise<void> => {
  await putItem({ [TABLE_PK]: teamPk(plan.teamId), [TABLE_SK]: practicePlanSk(plan.planId), ...plan });
  if (plan.attachment !== undefined) {
    await putItem({
      [TABLE_PK]: teamPk(plan.teamId),
      [TABLE_SK]: practiceObjectSk(plan.attachment.objectKey),
      planId: plan.planId,
    });
  }
};

/**
 * Writes a new practice plan.
 *
 * @param input - The team, the author, and the plan text.
 * @param input.teamId - The team.
 * @param input.userId - The author.
 * @param input.body - The validated body.
 * @param input.now - The clock.
 * @returns The new plan.
 * @throws `plan_limit_reached` when the team's plan allows no more.
 */
export const createPracticePlan = async (input: {
  teamId: string;
  userId: string;
  body: CreatePracticePlanBody;
  now?: Date;
}): Promise<PracticePlan> => {
  await assertRoomForPlan(input.teamId);

  const at = (input.now ?? new Date()).toISOString();
  const plan: PracticePlan = {
    teamId: input.teamId,
    planId: randomUUID(),
    title: input.body.title,
    createdBy: input.userId,
    createdAt: at,
    updatedBy: input.userId,
    updatedAt: at,
  };
  patchOptional(plan, 'durationMinutes', input.body.durationMinutes);
  patchOptional(plan, 'notes', input.body.notes);
  patchOptional(plan, 'link', input.body.link);

  await putPlan(plan);
  return plan;
};

/**
 * Changes a practice plan. Any field left out keeps its value.
 *
 * @param input - The team, the plan, the editor, and the patch.
 * @param input.teamId - The team.
 * @param input.planId - The plan.
 * @param input.userId - The editor.
 * @param input.body - The validated patch.
 * @param input.now - The clock.
 * @returns The updated plan.
 * @throws `practice_plan_not_found` when the team has no such plan.
 */
export const updatePracticePlan = async (input: {
  teamId: string;
  planId: string;
  userId: string;
  body: UpdatePracticePlanBody;
  now?: Date;
}): Promise<PracticePlan> => {
  const current = await getPracticePlan(input.teamId, input.planId);
  const plan: PracticePlan = {
    ...current,
    title: input.body.title ?? current.title,
    updatedBy: input.userId,
    updatedAt: (input.now ?? new Date()).toISOString(),
  };
  patchOptional(plan, 'durationMinutes', input.body.durationMinutes);
  patchOptional(plan, 'notes', input.body.notes);
  patchOptional(plan, 'link', input.body.link);

  await putItem({ [TABLE_PK]: teamPk(plan.teamId), [TABLE_SK]: practicePlanSk(plan.planId), ...plan });
  return plan;
};

/**
 * Removes a practice plan, the occurrences that showed it, and members' access to its file.
 *
 * The file itself stays: a library entry, or another team's copy, may still use it.
 *
 * @param teamId - The team.
 * @param planId - The plan.
 * @throws `practice_plan_not_found` when the team has no such plan.
 */
export const deletePracticePlan = async (teamId: string, planId: string): Promise<void> => {
  const plan = await getPracticePlan(teamId, planId);
  const links = await queryBySkPrefix<LinkRow>(teamPk(teamId), PRACTICE_PLAN_LINK_SK_PREFIX);
  await Promise.all(
    links
      .filter((link) => link.planId === planId && typeof link.SK === 'string')
      .map((link) => deleteItem(teamPk(teamId), link.SK as string)),
  );
  await deleteItem(teamPk(teamId), practicePlanSk(planId));
  if (plan.attachment !== undefined) {
    // Two copies of one library entry share a file; keep access while either remains.
    const objectKey = plan.attachment.objectKey;
    const { plans } = await listPracticePlans(teamId);
    if (!plans.some((other) => other.attachment?.objectKey === objectKey)) {
      await deleteItem(teamPk(teamId), practiceObjectSk(objectKey));
    }
  }
};

/**
 * The shared practice library of the organization a team belongs to, by title.
 *
 * @param teamId - The team.
 * @returns The organization and its entries, or none for an independent team.
 */
export const listTeamPracticeLibrary = async (teamId: string): Promise<PracticeLibraryList> => {
  const orgId = await orgIdOfTeam(teamId);
  if (orgId === undefined) return { entries: [] };
  const rows = await queryBySkPrefix<LibraryRow>(orgPk(orgId), ORG_PRACTICE_LIBRARY_SK_PREFIX);
  return {
    orgId,
    entries: rows.map(entryWithoutKeys).sort((left, right) => left.title.localeCompare(right.title)),
  };
};

/**
 * Copies a library entry onto the team as a new plan of its own.
 *
 * The copy keeps the entry's file, and later edits to either side stay on that side.
 *
 * @param input - The team, the coach, and the library entry.
 * @param input.teamId - The team.
 * @param input.userId - The coach copying it.
 * @param input.entryId - The library entry.
 * @param input.now - The clock.
 * @returns The new plan.
 * @throws `library_entry_not_found` for an entry outside the team's organization,
 *   or `plan_limit_reached`.
 */
export const copyPracticePlanFromLibrary = async (input: {
  teamId: string;
  userId: string;
  entryId: string;
  now?: Date;
}): Promise<PracticePlan> => {
  const orgId = await orgIdOfTeam(input.teamId);
  if (orgId === undefined) throw new Error('library_entry_not_found');
  const row = await getItem<LibraryRow>(orgPk(orgId), orgPracticeLibrarySk(input.entryId));
  if (row === undefined) throw new Error('library_entry_not_found');
  const entry = entryWithoutKeys(row);
  await assertRoomForPlan(input.teamId);

  const at = (input.now ?? new Date()).toISOString();
  const plan: PracticePlan = {
    teamId: input.teamId,
    planId: randomUUID(),
    title: entry.title,
    ...(entry.durationMinutes !== undefined ? { durationMinutes: entry.durationMinutes } : {}),
    ...(entry.notes !== undefined ? { notes: entry.notes } : {}),
    ...(entry.link !== undefined ? { link: entry.link } : {}),
    ...(entry.attachment !== undefined ? { attachment: entry.attachment } : {}),
    source: { orgId, entryId: entry.entryId },
    createdBy: input.userId,
    createdAt: at,
    updatedBy: input.userId,
    updatedAt: at,
  };
  await putPlan(plan);
  return plan;
};
