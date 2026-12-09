/**
 * Groups reminder recipients by the children the reminder is about for them.
 *
 * A parent paying for two children should read both names; an adult paying
 * their own should read none, and nobody should see another family's child.
 * Recipients in the same situation share one fan-out job.
 */

/** One fan-out job's worth of recipients. */
export type RecipientGroup = {
  userIds: [string, ...string[]];
  /** Children named in the push; absent when every recipient is acting for themselves. */
  memberNames?: string[];
};

/** Most names one push lists; the text summarizes the rest. */
const MAX_NAMES = 20;

/** Longest name the fan-out job accepts. */
const MAX_NAME_LENGTH = 120;

/**
 * Collects who a reminder goes to and, for each, whom it is about.
 */
export class ReminderRecipients {
  private readonly forRecipient = new Map<string, Set<string>>();

  /**
   * Records that a recipient acts for a member.
   *
   * @param recipientId - Who gets the reminder.
   * @param memberId - The member it is about.
   * @param memberName - The member's name, shown when it is not the recipient.
   */
  add(recipientId: string, memberId: string, memberName: string | undefined): void {
    const names = this.forRecipient.get(recipientId) ?? new Set<string>();
    const name = memberName?.trim().slice(0, MAX_NAME_LENGTH);
    if (recipientId !== memberId && name !== undefined && name.length > 0) names.add(name);
    this.forRecipient.set(recipientId, names);
  }

  /**
   * Recipients grouped by the names their push shows.
   *
   * @returns Groups, each ready to become one job.
   */
  groups(): RecipientGroup[] {
    const byNames = new Map<string, { userIds: string[]; names: string[] }>();
    for (const [recipientId, names] of this.forRecipient) {
      const sorted = [...names].sort((left, right) => left.localeCompare(right)).slice(0, MAX_NAMES);
      const key = sorted.join('\u0000');
      const group = byNames.get(key) ?? { userIds: [], names: sorted };
      group.userIds.push(recipientId);
      byNames.set(key, group);
    }
    return [...byNames.values()].flatMap(({ userIds, names }) => {
      const [first, ...rest] = userIds;
      if (first === undefined) return [];
      return [{ userIds: [first, ...rest], ...(names.length > 0 ? { memberNames: names } : {}) }];
    });
  }
}
