/**
 * `GET /teams/family` — teams a linked child is on that the caller is not.
 */

import { requireUser } from '../../../lib/auth/index.js';
import { listChildIds } from '../../../lib/guardians.js';
import { json } from '../../../lib/http.js';
import { route } from '../../../lib/pipeline.js';
import { listUserTeams } from '../team-store.js';
import { withTeamsErrors } from './errors.js';

/**
 * Handles `GET /teams/family`. The app merges these into the schedule so a
 * parent sees and answers for every team their child is on, even one they
 * have not joined.
 *
 * @param event - The HTTP API event.
 * @returns Each such team with the caller's children on it.
 */
export const handleListFamilyTeams = route(
  'GET',
  '/teams/family',
  withTeamsErrors(),
  requireUser(),
  async ({ user }) => {
    const [own, childIds] = await Promise.all([listUserTeams(user.userId), listChildIds(user.userId)]);
    const mine = new Set(own.map(({ team }) => team.teamId));
    const byTeam = new Map<string, { teamId: string; name: string; timeZone: string; theme?: unknown; childIds: string[] }>();
    for (const childId of childIds) {
      for (const { team } of await listUserTeams(childId)) {
        if (mine.has(team.teamId)) continue;
        const entry = byTeam.get(team.teamId) ?? {
          teamId: team.teamId,
          name: team.name,
          timeZone: team.timeZone,
          ...(team.theme !== undefined ? { theme: team.theme } : {}),
          childIds: [],
        };
        entry.childIds.push(childId);
        byTeam.set(team.teamId, entry);
      }
    }
    return json(200, { teams: [...byTeam.values()] });
  },
);
