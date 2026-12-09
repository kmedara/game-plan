/**
 * A guardian sees RSVP and sign-up controls only for children on that team.
 */

import { kidsOnTeam, scheduleTeams } from './kids-on-team';

describe('kidsOnTeam', () => {
  it('keeps only the children on that team', () => {
    const family = {
      guardians: [],
      sentInvites: [],
      receivedInvites: [],
      children: [
        { userId: 'mia', displayName: 'Mia', teamIds: ['hawks', 'owls'] },
        { userId: 'leo', displayName: 'Leo', teamIds: ['owls'] },
      ],
    };
    expect(kidsOnTeam(family, 'hawks')).toEqual([{ userId: 'mia', displayName: 'Mia' }]);
    expect(kidsOnTeam(family, 'owls').map((kid) => kid.userId)).toEqual(['mia', 'leo']);
    expect(kidsOnTeam(undefined, 'hawks')).toEqual([]);
  });
});

describe('scheduleTeams', () => {
  it('lists own teams first and adds only the children’s teams the parent is not on', () => {
    const own = [{ teamId: 'hawks', name: 'Hawks', timeZone: 'UTC' }];
    const family = [
      { teamId: 'hawks', name: 'Hawks', timeZone: 'UTC', childIds: ['mia'] },
      { teamId: 'owls', name: 'Owls', timeZone: 'America/Chicago', childIds: ['mia'] },
    ];
    expect(scheduleTeams(own, family)).toEqual([
      { teamId: 'hawks', name: 'Hawks', timeZone: 'UTC', guardianOnly: false },
      { teamId: 'owls', name: 'Owls', timeZone: 'America/Chicago', guardianOnly: true },
    ]);
    expect(scheduleTeams(own, undefined)).toHaveLength(1);
  });
});
