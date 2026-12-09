/**
 * A guardian sees RSVP and sign-up controls only for children on that team.
 */

import { kidsOnTeam } from './kids-on-team';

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
