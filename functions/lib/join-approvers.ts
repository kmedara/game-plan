/**
 * Who hears about a join request: roster members whose roles grant
 * `approve_join_requests` under the team's permission matrix.
 *
 * The teams area resolves them once when it publishes the request, so neither
 * fan-out stage reads the roster again. Fan-out keeps this as a fallback for a
 * job sent without them.
 */

import { canWithRoles, rolesFromMembership } from '@gameplan/rules';
import { TEAM_MEMBER_SK_PREFIX, queryBySkPrefix, teamPk } from './dynamo/index.js';
import { loadRolePermissionMatrix } from './permissions.js';

/** Roster row under `TEAM#id` / `MEMBER#userId`. */
type TeamMemberItem = { userId: string; role?: unknown; roles?: unknown };

/**
 * Lists the members who may approve join requests for a team.
 *
 * @param teamId - The team.
 * @returns Distinct user ids, in roster order.
 */
export const joinRequestApproverIds = async (teamId: string): Promise<string[]> => {
  const members = await queryBySkPrefix<TeamMemberItem>(teamPk(teamId), TEAM_MEMBER_SK_PREFIX);
  const matrix = await loadRolePermissionMatrix(teamId);
  const approvers = members.filter((member) =>
    canWithRoles(rolesFromMembership(member), matrix, 'approve_join_requests'),
  );
  return [...new Set(approvers.map((member) => member.userId))];
};
