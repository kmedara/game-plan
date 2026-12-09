/**
 * The caller's linked children who are on one team, so a guardian can act
 * for them on that team's events.
 */

import { useQuery } from '@tanstack/react-query';
import type { FamilyResponse } from '@gameplan/types';
import { familyQuery } from './queries/family';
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
