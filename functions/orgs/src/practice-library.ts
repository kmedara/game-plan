/**
 * An organization's shared practice library.
 *
 * A coach who writes plans on a member team publishes a copy of one; any member
 * team copies an entry back as its own plan
 * (`POST /teams/:teamId/practice-plans/from-library`). Rows:
 * `ORG#<orgId>` / `PRACTICE_LIBRARY#<entryId>`. An entry is a snapshot, so
 * later edits to the team's plan or to a team's copy never change it.
 */

import { randomUUID } from 'node:crypto';
import { canWithRoles, effectivePlanTier, PLAN_LIMITS, rolesFromMembership } from '@gameplan/rules';
import { MAX_ORG_PRACTICE_LIBRARY, type PracticeLibraryEntry, type PracticePlan } from '@gameplan/schemas';
import {
  ORG_PRACTICE_LIBRARY_SK_PREFIX,
  TABLE_PK,
  TABLE_SK,
  deleteItem,
  getItem,
  orgPk,
  orgPracticeLibrarySk,
  practicePlanSk,
  putItem,
  queryBySkPrefix,
  teamMemberSk,
  teamMetaSk,
  teamPk,
} from '../../lib/dynamo/index.js';
import { isOrgAdmin, orgIdOfTeam, orgPlan } from '../../lib/orgs.js';
import { loadRolePermissionMatrix } from '../../lib/permissions.js';
import { requireOrg, requireOrgAdmin } from './orgs-store.js';

/** `ORG#<orgId>` / `PRACTICE_LIBRARY#<entryId>`, with its table keys. */
type LibraryRow = PracticeLibraryEntry & { PK?: unknown; SK?: unknown };

/**
 * Drops table keys from a stored entry.
 *
 * @param row - The stored row.
 * @returns The wire entry.
 */
const toWire = ({ PK: _pk, SK: _sk, ...entry }: LibraryRow): PracticeLibraryEntry => entry;

/**
 * Requires the organization plan, which is what sells the shared library.
 *
 * @param orgId - The organization.
 * @throws `plan_required`.
 */
const requireOrgFeatures = async (orgId: string): Promise<void> => {
  if (!PLAN_LIMITS[effectivePlanTier(await orgPlan(orgId))].orgFeatures) throw new Error('plan_required');
};

/**
 * Whether the caller writes practice plans on the team.
 *
 * @param teamId - The team.
 * @param userId - The caller.
 * @returns `true` when a role they hold there grants `manage_practice_plans`.
 */
const managesTeamPlans = async (teamId: string, userId: string): Promise<boolean> => {
  const member = await getItem<{ role?: unknown; roles?: unknown }>(teamPk(teamId), teamMemberSk(userId));
  if (member === undefined) return false;
  const roles = rolesFromMembership(member);
  return canWithRoles(roles, await loadRolePermissionMatrix(teamId), 'manage_practice_plans');
};

/**
 * Every entry in an organization's library, by title.
 *
 * @param orgId - The organization.
 * @param userId - The caller, who must be an admin.
 * @returns The entries.
 */
export const listPracticeLibrary = async (orgId: string, userId: string): Promise<PracticeLibraryEntry[]> => {
  await requireOrgAdmin(orgId, userId);
  const rows = await queryBySkPrefix<LibraryRow>(orgPk(orgId), ORG_PRACTICE_LIBRARY_SK_PREFIX);
  return rows.map(toWire).sort((left, right) => left.title.localeCompare(right.title));
};

/**
 * Publishes a copy of a team's plan to the organization's library.
 *
 * @param input - The organization, the caller, the team, and the plan.
 * @param input.orgId - The organization.
 * @param input.userId - The caller: an organization admin, or a coach who writes plans on the team.
 * @param input.teamId - A member team.
 * @param input.planId - The team's plan.
 * @param input.now - The clock.
 * @returns The new entry.
 * @throws `forbidden`, `team_not_in_organization`, `practice_plan_not_found`,
 *   `plan_required`, or `library_full` past {@link MAX_ORG_PRACTICE_LIBRARY}.
 */
export const publishPracticePlan = async (input: {
  orgId: string;
  userId: string;
  teamId: string;
  planId: string;
  now?: Date;
}): Promise<PracticeLibraryEntry> => {
  await requireOrg(input.orgId);
  if ((await orgIdOfTeam(input.teamId)) !== input.orgId) throw new Error('team_not_in_organization');
  const allowed =
    (await managesTeamPlans(input.teamId, input.userId)) || (await isOrgAdmin(input.orgId, input.userId));
  if (!allowed) throw new Error('forbidden');
  await requireOrgFeatures(input.orgId);

  const plan = await getItem<PracticePlan>(teamPk(input.teamId), practicePlanSk(input.planId));
  if (plan === undefined) throw new Error('practice_plan_not_found');
  const existing = await queryBySkPrefix(orgPk(input.orgId), ORG_PRACTICE_LIBRARY_SK_PREFIX);
  if (existing.length >= MAX_ORG_PRACTICE_LIBRARY) throw new Error('library_full');
  const team = await getItem<{ name?: unknown }>(teamPk(input.teamId), teamMetaSk());

  const entry: PracticeLibraryEntry = {
    orgId: input.orgId,
    entryId: randomUUID(),
    title: plan.title,
    ...(plan.durationMinutes !== undefined ? { durationMinutes: plan.durationMinutes } : {}),
    ...(plan.notes !== undefined ? { notes: plan.notes } : {}),
    ...(plan.link !== undefined ? { link: plan.link } : {}),
    ...(plan.attachment !== undefined ? { attachment: plan.attachment } : {}),
    teamId: input.teamId,
    planId: input.planId,
    ...(typeof team?.name === 'string' ? { teamName: team.name } : {}),
    publishedBy: input.userId,
    publishedAt: (input.now ?? new Date()).toISOString(),
  };
  await putItem({ [TABLE_PK]: orgPk(input.orgId), [TABLE_SK]: orgPracticeLibrarySk(entry.entryId), ...entry });
  return entry;
};

/**
 * Removes an entry. Teams that already copied it keep their copy.
 *
 * @param input - The organization, the caller, and the entry.
 * @throws `library_entry_not_found`, or `forbidden` unless the caller is an admin or published it.
 */
export const removePracticeLibraryEntry = async (input: {
  orgId: string;
  userId: string;
  entryId: string;
}): Promise<void> => {
  const row = await getItem<LibraryRow>(orgPk(input.orgId), orgPracticeLibrarySk(input.entryId));
  if (row === undefined) throw new Error('library_entry_not_found');
  if (row.publishedBy !== input.userId && !(await isOrgAdmin(input.orgId, input.userId))) {
    throw new Error('forbidden');
  }
  await deleteItem(orgPk(input.orgId), orgPracticeLibrarySk(input.entryId));
};
