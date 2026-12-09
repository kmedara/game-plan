/**
 * The caller's linked children who are on one team, so a guardian can act
 * for them on that team's events.
 */

import { useQuery } from '@tanstack/react-query';
import type { FamilyResponse, FamilyTeamList, TeamTheme } from '@gameplan/types';
import { familyQuery, familyTeamsQuery } from './queries/family';
import { useApp } from './state';

/** A linked child, by id and name. */
export type Kid = { userId: string; displayName: string };

/**
 * Children on one team, in the order the family lists them.
 *
 * @param family - The caller's family, when loaded.
 * @param teamId - The team.
 * @returns The children on that team.
 */
export const kidsOnTeam = (family: FamilyResponse | undefined, teamId: string): Kid[] =>
  (family?.children ?? [])
    .filter((child) => child.teamIds.includes(teamId))
    .map(({ userId, displayName }) => ({ userId, displayName }));

/**
 * The caller's family, loaded once for every row. Minors never have children,
 * so the query is skipped for them.
 *
 * @returns The family, or `undefined` until it loads.
 */
export const useFamily = (): FamilyResponse | undefined => {
  const { api } = useApp();
  return useQuery({ ...familyQuery(api), enabled: api.user?.accountKind === 'adult' }).data;
};

/** A team on the merged schedule: the caller's own, or only a child's. */
export type ScheduleTeam = {
  teamId: string;
  name: string;
  timeZone: string;
  theme?: TeamTheme;
  /** The caller is not on it; only their children are. */
  guardianOnly: boolean;
};

/**
 * The caller's teams, then each child's team the caller has not joined.
 *
 * @param own - The caller's memberships.
 * @param family - Children's teams from `GET /teams/family`.
 * @returns Teams for the merged schedule, own first.
 */
export const scheduleTeams = (
  own: readonly { teamId: string; name: string; timeZone: string; theme?: TeamTheme }[],
  family: FamilyTeamList['teams'] | undefined,
): ScheduleTeam[] => {
  const ownIds = new Set(own.map((team) => team.teamId));
  return [
    ...own.map(({ teamId, name, timeZone, theme }) => ({
      teamId,
      name,
      timeZone,
      ...(theme !== undefined ? { theme } : {}),
      guardianOnly: false,
    })),
    ...(family ?? [])
      .filter((team) => !ownIds.has(team.teamId))
      .map(({ teamId, name, timeZone, theme }) => ({
        teamId,
        name,
        timeZone,
        ...(theme !== undefined ? { theme } : {}),
        guardianOnly: true,
      })),
  ];
};

/**
 * Children's teams the caller is not on. Skipped for minors.
 *
 * @returns The teams, or `undefined` until they load.
 */
export const useFamilyTeams = (): FamilyTeamList['teams'] | undefined => {
  const { api } = useApp();
  return useQuery({ ...familyTeamsQuery(api), enabled: api.user?.accountKind === 'adult' }).data;
};
