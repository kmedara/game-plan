/**
 * The organization dashboard: each joined team's coaching staff and unsigned
 * waivers, and the games coming up across every team.
 *
 * Nothing is stored for it. Each read walks the member teams' rosters,
 * waivers, and schedules, the same reads a team screen makes, so a director
 * sees what the teams see without joining them.
 */

import { effectivePlanTier, PLAN_LIMITS, rolesFromMembership } from '@gameplan/rules';
import {
  MAX_ORG_DASHBOARD_GAMES,
  ORG_DASHBOARD_DAYS,
  type OrgDashboard,
  type OrgDashboardGame,
  type OrgDashboardTeam,
} from '@gameplan/schemas';
import type { TeamRole } from '@gameplan/types';
import { loadMemberNames } from '../../lib/chat-member-names.js';
import {
  ORG_TEAM_SK_PREFIX,
  TEAM_MEMBER_SK_PREFIX,
  getItem,
  orgPk,
  queryBySkPrefix,
  teamMetaSk,
  teamPk,
} from '../../lib/dynamo/index.js';
import { orgPlan, type OrgTeamItem } from '../../lib/orgs.js';
import { listOccurrences } from '../../schedule/src/schedule-store.js';
import { listWaivers } from '../../teams/src/waiver-store.js';
import { requireOrgAdmin } from './orgs-store.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Roles the dashboard lists as a team's staff. */
const STAFF_ROLES: readonly TeamRole[] = ['team_admin', 'coach'];

/** A roster row, as much as the dashboard reads of it. */
type RosterRow = { userId?: unknown; role?: unknown; roles?: unknown; displayName?: unknown };

/** Team metadata the dashboard shows. */
type TeamMetaItem = { name?: string; sport?: string };

/** One team's part of the dashboard before staff names are filled in. */
type TeamPart = {
  team: Omit<OrgDashboardTeam, 'staff'> & { staff: Array<{ userId: string; roles: TeamRole[]; displayName?: string }> };
  games: OrgDashboardGame[];
};

/**
 * Reads one joined team's roster, open waivers, and games in the window.
 *
 * @param teamId - The team.
 * @param from - Window start, ISO.
 * @param to - Window end, ISO.
 * @returns The team's part, or `undefined` when the team is gone.
 */
const readTeam = async (teamId: string, from: string, to: string): Promise<TeamPart | undefined> => {
  const meta = await getItem<TeamMetaItem>(teamPk(teamId), teamMetaSk());
  if (meta === undefined) return undefined;
  const name = meta.name ?? teamId;
  const [roster, waivers, schedule] = await Promise.all([
    queryBySkPrefix<RosterRow>(teamPk(teamId), TEAM_MEMBER_SK_PREFIX),
    listWaivers(teamId),
    listOccurrences(teamId, from, to),
  ]);

  const staff = roster.flatMap((row) => {
    const roles = rolesFromMembership(row).filter((role) => STAFF_ROLES.includes(role));
    if (typeof row.userId !== 'string' || roles.length === 0) return [];
    return [{ userId: row.userId, roles, ...(typeof row.displayName === 'string' ? { displayName: row.displayName } : {}) }];
  });
  // listWaivers puts open waivers first, by due date.
  const unsigned = waivers
    .filter((waiver) => !waiver.archived && waiver.totals.missing > 0)
    .map((waiver) => ({
      waiverId: waiver.waiverId,
      title: waiver.title,
      ...(waiver.dueDate !== undefined ? { dueDate: waiver.dueDate } : {}),
      members: waiver.totals.members,
      missing: waiver.totals.missing,
    }));
  const games = schedule.occurrences
    .filter((occurrence) => occurrence.eventType === 'game')
    .map((occurrence) => ({
      teamId,
      teamName: name,
      eventId: occurrence.eventId,
      title: occurrence.title,
      startsAt: occurrence.startsAt,
      ...(occurrence.endsAt !== undefined ? { endsAt: occurrence.endsAt } : {}),
      ...(occurrence.location !== undefined ? { location: occurrence.location } : {}),
      ...(occurrence.opponentName !== undefined ? { opponentName: occurrence.opponentName } : {}),
      ...(occurrence.side !== undefined ? { side: occurrence.side } : {}),
    }));

  return {
    team: {
      teamId,
      name,
      ...(meta.sport !== undefined ? { sport: meta.sport } : {}),
      memberCount: roster.length,
      staff,
      waivers: unsigned,
      missingSignatures: unsigned.reduce((sum, waiver) => sum + waiver.missing, 0),
    },
    games,
  };
};

/**
 * The club at a glance, for an organization admin.
 *
 * @param input - The organization, the caller, and the clock.
 * @param input.orgId - The organization.
 * @param input.userId - The caller, who must be an admin.
 * @param input.now - The clock.
 * @returns Joined teams with staff and unsigned waivers, and the next
 *   {@link ORG_DASHBOARD_DAYS} days of games.
 * @throws `org_not_found`, `forbidden`, or `plan_required` off the organization plan.
 */
export const orgDashboard = async (input: { orgId: string; userId: string; now?: Date }): Promise<OrgDashboard> => {
  await requireOrgAdmin(input.orgId, input.userId);
  if (!PLAN_LIMITS[effectivePlanTier(await orgPlan(input.orgId))].orgFeatures) throw new Error('plan_required');

  const start = input.now ?? new Date();
  const from = start.toISOString();
  const to = new Date(start.getTime() + ORG_DASHBOARD_DAYS * DAY_MS).toISOString();
  const rows = await queryBySkPrefix<OrgTeamItem>(orgPk(input.orgId), ORG_TEAM_SK_PREFIX);
  const parts = (
    await Promise.all(rows.filter((row) => !row.pending).map((row) => readTeam(row.teamId, from, to)))
  ).filter((part): part is TeamPart => part !== undefined);

  const unnamed = parts.flatMap((part) => part.team.staff.filter((member) => member.displayName === undefined));
  const names = await loadMemberNames([...new Set(unnamed.map((member) => member.userId))]);
  const teams = parts.map(({ team }) => ({
    ...team,
    staff: team.staff
      .map((member) => ({ userId: member.userId, roles: member.roles, displayName: member.displayName ?? names[member.userId] ?? 'Player' }))
      .sort((left, right) => left.displayName.localeCompare(right.displayName)),
  }));

  return {
    orgId: input.orgId,
    from,
    to,
    teams: teams.sort((left, right) => left.name.localeCompare(right.name)),
    games: parts
      .flatMap((part) => part.games)
      .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
      .slice(0, MAX_ORG_DASHBOARD_GAMES),
    missingSignatures: teams.reduce((sum, team) => sum + team.missingSignatures, 0),
  };
};
