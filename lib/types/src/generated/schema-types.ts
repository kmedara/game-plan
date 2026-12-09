/**
 * AUTO-GENERATED FILE — do not edit.
 *
 * Source: `@gameplan/schemas`
 * Generate: `npm run generate:types`
 */

export type AcceptedInvite = {
  teamId: string;
  name: string;
  timeZone: string;
  defaultChatId: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  joinedAt: string;
}

export type AcceptFixtureBody = {
  eventId?: string;
  startsAt?: string;
  endsAt?: string | null;
  location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export type AccountKind = 'adult' | 'minor';

export type AddAlbumItemBody = {
  objectKey: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
}

export type AddOrgAdminBody = {
  email: string;
}

export type AlbumContentType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'image/avif'
  | 'video/mp4'
  | 'video/quicktime'
  | 'video/webm';

export type AlbumItemKind = 'photo' | 'video';

export type AlbumItem = {
  itemId: string;
  teamId: string;
  objectKey: string;
  kind: 'photo' | 'video';
  contentType:
    | 'image/jpeg'
    | 'image/png'
    | 'image/webp'
    | 'image/gif'
    | 'image/avif'
    | 'video/mp4'
    | 'video/quicktime'
    | 'video/webm';
  bytes: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  uploadedBy: string;
  createdAt: string;
}

export type AlbumListQuery = {
  cursor?: string;
}

export type AlbumPage = {
  teamId: string;
  items: {
    itemId: string;
    teamId: string;
    objectKey: string;
    kind: 'photo' | 'video';
    contentType:
      | 'image/jpeg'
      | 'image/png'
      | 'image/webp'
      | 'image/gif'
      | 'image/avif'
      | 'video/mp4'
      | 'video/quicktime'
      | 'video/webm';
    bytes: number;
    durationSeconds?: number;
    width?: number;
    height?: number;
    uploadedBy: string;
    createdAt: string;
  }[];
  usedBytes: number;
  cursor?: string;
}

export type AlbumUploadBody = {
  contentType:
    | 'image/jpeg'
    | 'image/png'
    | 'image/webp'
    | 'image/gif'
    | 'image/avif'
    | 'video/mp4'
    | 'video/quicktime'
    | 'video/webm';
  contentLength: number;
  durationSeconds?: number;
}

export type AlbumUploadResponse = {
  uploadUrl: string;
  objectKey: string;
}

export type ApprovedJoinRequest = {
  teamId: string;
  userId: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  joinedAt: string;
  defaultChatId: string;
}

export type ApproveJoinRequestBody = {
  role: 'team_admin' | 'coach' | 'player' | 'parent';
}

export type AssignRoleBody = {
  /**
   * @minItems 1
   */
  roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
}

export type AttachPracticeFileBody = {
  objectKey: string;
  fileName: string;
}

export type AuthUser = {
  userId: string;
  email?: string;
}

export type BillingInterval = 'month' | 'year';

export type BillingPortalBody = {
  returnTo?: 'app' | 'web';
}

export type BillingReturnQuery = {
  to: 'app' | 'web';
  result: 'subscribed' | 'cancel' | 'portal';
  teamId?: string;
  orgId?: string;
}

export type CalendarFeed = {
  url: string;
  webcalUrl: string;
}

export type CarpoolClaimBody = {
  eventId: string;
  occurrenceStartsAt: string;
  driverUserId: string;
}

export type CarpoolOfferBody = {
  eventId: string;
  occurrenceStartsAt: string;
  seats: number;
}

export type CarpoolOffer = {
  userId: string;
  seats: number;
  riderIds: string[];
}

export type CarpoolQuery = {
  eventId: string;
  occurrenceStartsAt: string;
}

export type CarpoolResponse = {
  eventId: string;
  occurrenceStartsAt: string;
  offers: {
    userId: string;
    seats: number;
    riderIds: string[];
  }[];
}

export type ChargeCurrency = 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';

export type ChargeDetail = {
  charge: {
    teamId: string;
    chargeId: string;
    title: string;
    description?: string;
    amountCents: number;
    currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
    dueDate: string;
    createdBy: string;
    createdAt: string;
    totals: {
      members: number;
      settled: number;
      outstanding: number;
      collectedCents: number;
    };
  };
  dues: {
    teamId: string;
    chargeId: string;
    memberId: string;
    memberName?: string;
    status: 'unpaid' | 'pending' | 'paid' | 'paid_offline' | 'waived' | 'refunded';
    amountCents: number;
    paidBy?: string;
    paidAt?: string;
    updatedAt: string;
  }[];
}

export type ChargeList = {
  teamId: string;
  charges: {
    teamId: string;
    chargeId: string;
    title: string;
    description?: string;
    amountCents: number;
    currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
    dueDate: string;
    createdBy: string;
    createdAt: string;
    totals: {
      members: number;
      settled: number;
      outstanding: number;
      collectedCents: number;
    };
  }[];
}

export type Charge = {
  teamId: string;
  chargeId: string;
  title: string;
  description?: string;
  amountCents: number;
  currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
  dueDate: string;
  createdBy: string;
  createdAt: string;
  totals: {
    members: number;
    settled: number;
    outstanding: number;
    collectedCents: number;
  };
}

export type ChargeTotals = {
  members: number;
  settled: number;
  outstanding: number;
  collectedCents: number;
}

export type ChatKind = 'default' | 'channel' | 'private' | 'fixture';

export type ChatList = {
  chats: {
    chatId: string;
    kind: 'default' | 'channel' | 'private' | 'fixture';
    name: string;
    teamId?: string;
    createdBy: string;
    createdAt: string;
  }[];
}

export type ChatMessage = {
  messageId: string;
  chatId: string;
  senderId: string;
  senderDisplayName: string;
  senderPhotoKey?: string;
  body: string;
  attachmentKeys?: string[];
  createdAt: string;
  poll?: {
    question: string;
    /**
     * @maxItems 10
     */
    options: {
      id: string;
      text: string;
    }[];
    multiple: boolean;
    closesAt?: string;
  };
  pollTally?: {
    counts: {
      [k: string]: number;
    };
    voters: number;
    mine: string[];
  };
}

export type ChatParticipant = {
  userId: string;
  accountKind: 'adult' | 'minor';
  teamIds: string[];
  guardianIds?: string[];
}

export type ChatSummary = {
  chatId: string;
  kind: 'default' | 'channel' | 'private' | 'fixture';
  name: string;
  teamId?: string;
  createdBy: string;
  createdAt: string;
}

export type ClaimSignupBody = {
  eventId: string;
  occurrenceStartsAt: string;
  slotId: string;
  forUserId?: string;
}

export type CompleteProfileBody = {
  birthday?: string;
  firstName: string;
  lastName: string;
}

export type ConfirmationRequired = {
  confirmationRequired: true;
  email: string;
}

export type ConfirmRegistrationBody = {
  email: string;
  code: string;
}

export type CopyPracticePlanBody = {
  entryId: string;
}

export type CreateChargeBody = {
  title: string;
  description?: string;
  amountCents: number;
  currency?: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
  dueDate: string;
  /**
   * @minItems 1
   * @maxItems 200
   */
  memberIds: [string, ...string[]];
}

export type CreateEventBody = {
  eventType: 'practice' | 'game' | 'meeting' | 'other';
  title?: string;
  startsAt: string;
  endsAt?: string;
  location?: string;
  notes?: string;
  latitude?: number;
  longitude?: number;
  recurrence?: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
    interval?: number;
    until?: string;
    count?: number;
    byWeekDay?: string[];
  };
  opponentName?: string;
  side?: 'home' | 'away';
}

export type CreateGuardianInviteBody = {
  email: string;
}

export type CreateInviteBody = {
  role?: 'team_admin' | 'coach' | 'player' | 'parent';
}

export type CreateOrgBody = {
  name: string;
}

export type CreatePollBody = {
  question: string;
  /**
   * @maxItems 10
   */
  options: string[];
  multiple?: boolean;
  closesAt?: string;
}

export type CreatePracticePlanBody = {
  title: string;
  durationMinutes?: number;
  notes?: string;
  link?: string;
}

export type CreatePrivateChatBody = {
  /**
   * @minItems 1
   */
  memberIds: [string, ...string[]];
  name?: string;
}

export type CreateTeamBody = {
  name: string;
  timeZone: string;
  sport?: string;
}

export type CreateTeamChannelBody = {
  teamId: string;
  name: string;
}

export type CreateWaiverBody = {
  title: string;
  body: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  audience?: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  dueDate?: string;
}

export type CreateWaiverFromTemplateBody = {
  templateId: string;
  dueDate?: string;
}

export type CreateWaiverTemplateBody = {
  title: string;
  body: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  audience?: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
}

export type DevicePlatform = 'ios' | 'android' | 'web';

export type DeviceRegistration = {
  deviceId: string;
  platform: 'ios' | 'android' | 'web';
  updatedAt: string;
}

export type DisplayName = string;

export type Due = {
  teamId: string;
  chargeId: string;
  memberId: string;
  memberName?: string;
  status: 'unpaid' | 'pending' | 'paid' | 'paid_offline' | 'waived' | 'refunded';
  amountCents: number;
  paidBy?: string;
  paidAt?: string;
  updatedAt: string;
}

export type DueStatus = 'unpaid' | 'pending' | 'paid' | 'paid_offline' | 'waived' | 'refunded';

export type EmergencyContact = {
  name: string;
  phone: string;
  relation?: string;
}

export type ErrorBody = {
  error: string;
}

export type EventResponse = {
  eventId: string;
  teamId: string;
  eventType: 'practice' | 'game' | 'meeting' | 'other';
  title: string;
  startsAt: string;
  endsAt?: string;
  location?: string;
  notes?: string;
  latitude?: number;
  longitude?: number;
  recurrence?: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
    interval?: number;
    until?: string;
    count?: number;
    byWeekDay?: string[];
  };
  seriesEventId?: string;
  originalStartsAt?: string;
  exdates?: string[];
  opponentName?: string;
  side?: 'home' | 'away';
  fixtureId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type EventType = 'practice' | 'game' | 'meeting' | 'other';

export type ExceptionEventBody = {
  occurrenceStartsAt: string;
  eventType?: 'practice' | 'game' | 'meeting' | 'other';
  title?: string;
  startsAt?: string;
  endsAt?: string | null;
  location?: string | null;
  notes?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  recurrence?: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
    interval?: number;
    until?: string;
    count?: number;
    byWeekDay?: string[];
  } | null;
  opponentName?: string | null;
  side?: ('home' | 'away') | null;
}

export type FamilyChild = {
  userId: string;
  displayName: string;
  teamIds: string[];
}

export type FamilyInvite = {
  inviteId: string;
  minorId: string;
  adultId: string;
  minorName?: string;
  email?: string;
}

export type FamilyPerson = {
  userId: string;
  displayName: string;
}

export type FamilyResponse = {
  guardians: {
    userId: string;
    displayName: string;
  }[];
  children: {
    userId: string;
    displayName: string;
    teamIds: string[];
  }[];
  sentInvites: {
    inviteId: string;
    minorId: string;
    adultId: string;
    minorName?: string;
    email?: string;
  }[];
  receivedInvites: {
    inviteId: string;
    minorId: string;
    adultId: string;
    minorName?: string;
    email?: string;
  }[];
}

export type FamilyTeamList = {
  teams: {
    teamId: string;
    name: string;
    timeZone: string;
    theme?: {
      primary?: string;
      secondary?: string;
      accent?: string;
      logoKey?: string;
      chatBackgroundKey?: string;
      chatBackgroundOverlay?: 'dark' | 'light' | 'none';
    };
    /**
     * @minItems 1
     */
    childIds: [string, ...string[]];
  }[];
}

export type FamilyTeam = {
  teamId: string;
  name: string;
  timeZone: string;
  theme?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    logoKey?: string;
    chatBackgroundKey?: string;
    chatBackgroundOverlay?: 'dark' | 'light' | 'none';
  };
  /**
   * @minItems 1
   */
  childIds: [string, ...string[]];
}

export type FanoutJob =
  | {
      type: 'schedule_changed';
      teamId: string;
      eventId: string;
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'signups_changed';
      teamId: string;
      eventId: string;
      occurrenceStartsAt: string;
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'event_moved';
      teamId: string;
      eventId: string;
      title: string;
      occurrenceStartsAt?: string;
      change: 'time' | 'location' | 'both' | 'canceled';
      startsAt?: string;
      location?: string;
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'event_reminder';
      teamId: string;
      eventId: string;
      title: string;
      occurrenceStartsAt: string;
      location?: string;
      kind: 'evening' | 'before' | 'hour';
      hour?: number;
      minutes?: number;
      /**
       * @minItems 1
       */
      userIds: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'chat_message';
      chatId: string;
      messageId: string;
      senderId: string;
      senderDisplayName?: string;
      senderPhotoKey?: string;
      body: string;
      createdAt: string;
      attachmentKeys?: string[];
      poll?: {
        question: string;
        /**
         * @maxItems 10
         */
        options: {
          id: string;
          text: string;
        }[];
        multiple: boolean;
        closesAt?: string;
      };
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'poll_updated';
      chatId: string;
      messageId: string;
      counts: {
        [k: string]: number;
      };
      voters: number;
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'join_requested';
      teamId: string;
      requestId: string;
      teamName: string;
      requesterDisplayName: string;
      /**
       * @minItems 1
       */
      userIds?: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'dues_reminder';
      teamId: string;
      chargeId: string;
      title: string;
      amountCents: number;
      currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
      dueDate: string;
      kind: 'upcoming' | 'due' | 'overdue';
      /**
       * @maxItems 20
       */
      memberNames?: string[];
      /**
       * @minItems 1
       */
      userIds: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'waiver_reminder';
      teamId: string;
      waiverId: string;
      title: string;
      dueDate: string;
      kind: 'upcoming' | 'due' | 'overdue';
      /**
       * @maxItems 20
       */
      memberNames?: string[];
      /**
       * @minItems 1
       */
      userIds: [string, ...string[]];
      attempt?: number;
    }
  | {
      type: 'payment_received';
      teamId: string;
      chargeId: string;
      memberId: string;
      title: string;
      amountCents: number;
      currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
      memberDisplayName?: string;
      /**
       * @minItems 1
       */
      userIds: [string, ...string[]];
      attempt?: number;
    };

export type FixtureList = {
  teamId: string;
  fixtures: {
    fixtureId: string;
    status: 'proposed' | 'linked';
    startsAt: string;
    endsAt?: string;
    location?: string;
    latitude?: number;
    longitude?: number;
    homeName: string;
    awayName: string;
    homeTeamId?: string;
    awayTeamId?: string;
    homeEventId?: string;
    awayEventId?: string;
    proposerTeamId: string;
    inviteeTeamId: string;
    sport?: string;
    chatId?: string;
    createdAt: string;
    updatedAt: string;
  }[];
}

export type Fixture = {
  fixtureId: string;
  status: 'proposed' | 'linked';
  startsAt: string;
  endsAt?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  homeName: string;
  awayName: string;
  homeTeamId?: string;
  awayTeamId?: string;
  homeEventId?: string;
  awayEventId?: string;
  proposerTeamId: string;
  inviteeTeamId: string;
  sport?: string;
  chatId?: string;
  createdAt: string;
  updatedAt: string;
}

export type FixtureStatus = 'proposed' | 'linked';

export type GameSide = 'home' | 'away';

export type GuardianLink = {
  inviteId?: string;
  minorId: string;
  adultId: string;
  email?: string;
}

export type HttpsUrl = string;

export type InvitePreview = {
  code: string;
  teamId: string;
  teamName: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  createdAt: string;
  expiresAt: string;
}

export type JoinRequestCreated = {
  requestId: string;
  teamId: string;
  userId: string;
  createdAt: string;
}

export type JoinRequestList = {
  joinRequests: {
    requestId: string;
    userId: string;
    createdAt: string;
    displayName?: string;
    email?: string;
    accountKind?: 'adult' | 'minor';
  }[];
}

export type JoinRequest = {
  requestId: string;
  userId: string;
  createdAt: string;
  displayName?: string;
  email?: string;
  accountKind?: 'adult' | 'minor';
}

export type LineupBody = {
  eventId: string;
  occurrenceStartsAt: string;
  /**
   * @maxItems 30
   */
  slots: {
    userId: string;
    position: string;
  }[];
  version?: number;
}

export type LineupQuery = {
  eventId: string;
  occurrenceStartsAt: string;
  source?: 'current' | 'previous';
}

export type LineupResponse = {
  eventId: string;
  occurrenceStartsAt: string;
  slots: {
    userId: string;
    position: string;
  }[];
  version?: number;
}

export type LineupSlot = {
  userId: string;
  position: string;
}

export type LoginBody = {
  email: string;
  password: string;
}

export type MedicalInfoBody = {
  allergies?: string;
  conditions?: string;
  medications?: string;
  notes?: string;
  insurance?: string;
  /**
   * @maxItems 4
   */
  emergencyContacts: {
    name: string;
    phone: string;
    relation?: string;
  }[];
}

export type MedicalInfo = {
  allergies?: string;
  conditions?: string;
  medications?: string;
  notes?: string;
  insurance?: string;
  /**
   * @maxItems 4
   */
  emergencyContacts: {
    name: string;
    phone: string;
    relation?: string;
  }[];
  userId: string;
  updatedAt?: string;
}

export type MedicalPeople = {
  people: {
    userId: string;
    displayName: string;
    accountKind: 'adult' | 'minor';
    canEdit: boolean;
    info: {
      allergies?: string;
      conditions?: string;
      medications?: string;
      notes?: string;
      insurance?: string;
      /**
       * @maxItems 4
       */
      emergencyContacts: {
        name: string;
        phone: string;
        relation?: string;
      }[];
      userId: string;
      updatedAt?: string;
    };
  }[];
}

export type MedicalPerson = {
  userId: string;
  displayName: string;
  accountKind: 'adult' | 'minor';
  canEdit: boolean;
  info: {
    allergies?: string;
    conditions?: string;
    medications?: string;
    notes?: string;
    insurance?: string;
    /**
     * @maxItems 4
     */
    emergencyContacts: {
      name: string;
      phone: string;
      relation?: string;
    }[];
    userId: string;
    updatedAt?: string;
  };
}

export type MemberMedical = {
  info: {
    allergies?: string;
    conditions?: string;
    medications?: string;
    notes?: string;
    insurance?: string;
    /**
     * @maxItems 4
     */
    emergencyContacts: {
      name: string;
      phone: string;
      relation?: string;
    }[];
    userId: string;
    updatedAt?: string;
  };
  guardians: {
    userId: string;
    displayName: string;
    phoneNumber?: string;
  }[];
}

export type MessageHistoryQuery = {
  limit?: number;
  cursor?: string;
}

export type MessagePage = {
  messages: {
    messageId: string;
    chatId: string;
    senderId: string;
    senderDisplayName: string;
    senderPhotoKey?: string;
    body: string;
    attachmentKeys?: string[];
    createdAt: string;
    poll?: {
      question: string;
      /**
       * @maxItems 10
       */
      options: {
        id: string;
        text: string;
      }[];
      multiple: boolean;
      closesAt?: string;
    };
    pollTally?: {
      counts: {
        [k: string]: number;
      };
      voters: number;
      mine: string[];
    };
  }[];
  cursor?: string;
}

export type MyDue = {
  teamId: string;
  teamName?: string;
  chargeId: string;
  memberId: string;
  memberName?: string;
  title: string;
  description?: string;
  amountCents: number;
  currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
  dueDate: string;
  status: 'unpaid' | 'pending' | 'paid' | 'paid_offline' | 'waived' | 'refunded';
  paidAt?: string;
  canPay: boolean;
}

export type MyDues = {
  dues: {
    teamId: string;
    teamName?: string;
    chargeId: string;
    memberId: string;
    memberName?: string;
    title: string;
    description?: string;
    amountCents: number;
    currency: 'usd' | 'cad' | 'eur' | 'gbp' | 'aud';
    dueDate: string;
    status: 'unpaid' | 'pending' | 'paid' | 'paid_offline' | 'waived' | 'refunded';
    paidAt?: string;
    canPay: boolean;
  }[];
}

export type MyWaiver = {
  teamId: string;
  teamName?: string;
  waiverId: string;
  memberId: string;
  memberName?: string;
  title: string;
  body: string;
  version: number;
  dueDate?: string;
  status: 'signed' | 'outdated' | 'missing';
  signedAt?: string;
  canSign: boolean;
}

export type MyWaivers = {
  waivers: {
    teamId: string;
    teamName?: string;
    waiverId: string;
    memberId: string;
    memberName?: string;
    title: string;
    body: string;
    version: number;
    dueDate?: string;
    status: 'signed' | 'outdated' | 'missing';
    signedAt?: string;
    canSign: boolean;
  }[];
}

export type OauthExchangeBody = {
  code: string;
}

export type OauthExchangeResponse = {
  accessToken: string;
  expiresIn: number;
  user: {
    userId: string;
    email: string;
    displayName: string;
    firstName?: string;
    lastName?: string;
    accountKind: 'adult' | 'minor';
    birthday?: string;
    photoKey?: string;
    phoneNumber?: string;
    needsProfileCompletion?: boolean;
  };
  refreshToken: string;
  next: 'teams' | 'complete-profile';
}

export type OauthNext = 'teams' | 'complete-profile';

export type OauthProviders = {
  providers: ('apple' | 'google' | 'facebook')[];
}

export type OccurrenceTarget = {
  occurrenceStartsAt: string;
}

export type OrgAnnouncementBody = {
  body: string;
  /**
   * @maxItems 50
   */
  teamIds?: string[];
}

export type OrgCheckoutBody = {
  interval: 'month' | 'year';
  returnTo?: 'app' | 'web';
}

export type OrgDashboardGame = {
  teamId: string;
  teamName: string;
  eventId: string;
  title: string;
  startsAt: string;
  endsAt?: string;
  location?: string;
  opponentName?: string;
  side?: 'home' | 'away';
}

export type OrgDashboard = {
  orgId: string;
  from: string;
  to: string;
  teams: {
    teamId: string;
    name: string;
    sport?: string;
    memberCount: number;
    staff: {
      userId: string;
      displayName: string;
      /**
       * @minItems 1
       */
      roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    }[];
    waivers: {
      waiverId: string;
      title: string;
      dueDate?: string;
      members: number;
      missing: number;
    }[];
    missingSignatures: number;
  }[];
  games: {
    teamId: string;
    teamName: string;
    eventId: string;
    title: string;
    startsAt: string;
    endsAt?: string;
    location?: string;
    opponentName?: string;
    side?: 'home' | 'away';
  }[];
  missingSignatures: number;
}

export type OrgDashboardTeam = {
  teamId: string;
  name: string;
  sport?: string;
  memberCount: number;
  staff: {
    userId: string;
    displayName: string;
    /**
     * @minItems 1
     */
    roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  }[];
  waivers: {
    waiverId: string;
    title: string;
    dueDate?: string;
    members: number;
    missing: number;
  }[];
  missingSignatures: number;
}

export type OrgDashboardWaiver = {
  waiverId: string;
  title: string;
  dueDate?: string;
  members: number;
  missing: number;
}

export type OrgDetail = {
  orgId: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  teamCount: number;
  plan: {
    tier: 'free' | 'premium' | 'organization';
    status: 'active' | 'trialing' | 'past_due' | 'canceled';
    interval?: 'month' | 'year';
    currentPeriodEnd?: string;
    cancelAtPeriodEnd?: boolean;
    orgId?: string;
  };
  admins: {
    userId: string;
    displayName: string;
  }[];
  teams: {
    teamId: string;
    name: string;
    sport?: string;
    memberCount: number;
    pending: boolean;
  }[];
  extraTeams: number;
}

export type OrgList = {
  orgs: {
    orgId: string;
    name: string;
    ownerId: string;
    isOwner: boolean;
    teamCount: number;
    plan: {
      tier: 'free' | 'premium' | 'organization';
      status: 'active' | 'trialing' | 'past_due' | 'canceled';
      interval?: 'month' | 'year';
      currentPeriodEnd?: string;
      cancelAtPeriodEnd?: boolean;
      orgId?: string;
    };
  }[];
}

export type OrgSummary = {
  orgId: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  teamCount: number;
  plan: {
    tier: 'free' | 'premium' | 'organization';
    status: 'active' | 'trialing' | 'past_due' | 'canceled';
    interval?: 'month' | 'year';
    currentPeriodEnd?: string;
    cancelAtPeriodEnd?: boolean;
    orgId?: string;
  };
}

export type OrgTeam = {
  teamId: string;
  name: string;
  sport?: string;
  memberCount: number;
  pending: boolean;
}

export type PaymentAccount = {
  teamId: string;
  connected: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

export type PaymentRedirect = {
  url: string;
}

export type PaymentReturnBody = {
  returnTo?: 'app' | 'web';
}

export type PaymentReturnQuery = {
  to: 'app' | 'web';
  result: 'success' | 'cancel' | 'onboarded' | 'refresh';
  teamId?: string;
}

export type PersonName = string;

export type PhoneNumber = string;

export type PlaceDetails = {
  label: string;
  latitude: number;
  longitude: number;
}

export type PlacesAutocompleteQuery = {
  q: string;
}

export type PlacesAutocompleteResponse = {
  suggestions: {
    id: string;
    primaryText: string;
    secondaryText?: string;
  }[];
}

export type PlacesMapQuery = {
  latitude: number;
  longitude: number;
}

export type PlacesResolveQuery = {
  id: string;
}

export type PlacesReverseQuery = {
  latitude: number;
  longitude: number;
}

export type PlaceSuggestion = {
  id: string;
  primaryText: string;
  secondaryText?: string;
}

export type PlanStatus = 'active' | 'trialing' | 'past_due' | 'canceled';

export type PlanTier = 'free' | 'premium' | 'organization';

export type Poll = {
  question: string;
  /**
   * @maxItems 10
   */
  options: {
    id: string;
    text: string;
  }[];
  multiple: boolean;
  closesAt?: string;
}

export type PollTally = {
  counts: {
    [k: string]: number;
  };
  voters: number;
  mine: string[];
}

export type PollVoteBody = {
  /**
   * @maxItems 10
   */
  optionIds: string[];
}

export type PracticeAttachmentContentType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

export type PracticeAttachmentUploadBody = {
  contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  contentLength: number;
}

export type PracticeLibraryEntry = {
  orgId: string;
  entryId: string;
  title: string;
  durationMinutes?: number;
  notes?: string;
  link?: string;
  attachment?: {
    objectKey: string;
    fileName: string;
    contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
    bytes: number;
  };
  teamId: string;
  planId: string;
  teamName?: string;
  publishedBy: string;
  publishedAt: string;
}

export type PracticeLibraryList = {
  orgId?: string;
  entries: {
    orgId: string;
    entryId: string;
    title: string;
    durationMinutes?: number;
    notes?: string;
    link?: string;
    attachment?: {
      objectKey: string;
      fileName: string;
      contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
      bytes: number;
    };
    teamId: string;
    planId: string;
    teamName?: string;
    publishedBy: string;
    publishedAt: string;
  }[];
}

export type PracticePlanAttachment = {
  objectKey: string;
  fileName: string;
  contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: number;
}

export type PracticePlanLinkQuery = {
  eventId: string;
  occurrenceStartsAt: string;
}

export type PracticePlanLink = {
  eventId: string;
  occurrenceStartsAt: string;
  plan?: {
    teamId: string;
    planId: string;
    title: string;
    durationMinutes?: number;
    notes?: string;
    link?: string;
    attachment?: {
      objectKey: string;
      fileName: string;
      contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
      bytes: number;
    };
    source?: {
      orgId: string;
      entryId: string;
    };
    createdBy: string;
    createdAt: string;
    updatedBy: string;
    updatedAt: string;
  };
}

export type PracticePlanList = {
  teamId: string;
  plans: {
    teamId: string;
    planId: string;
    title: string;
    durationMinutes?: number;
    notes?: string;
    link?: string;
    attachment?: {
      objectKey: string;
      fileName: string;
      contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
      bytes: number;
    };
    source?: {
      orgId: string;
      entryId: string;
    };
    createdBy: string;
    createdAt: string;
    updatedBy: string;
    updatedAt: string;
  }[];
}

export type PracticePlan = {
  teamId: string;
  planId: string;
  title: string;
  durationMinutes?: number;
  notes?: string;
  link?: string;
  attachment?: {
    objectKey: string;
    fileName: string;
    contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
    bytes: number;
  };
  source?: {
    orgId: string;
    entryId: string;
  };
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}

export type Preferences = {
  reminderEveningHour: (17 | 18 | 19 | 20 | 21) | null;
  reminderLeadMinutes: (15 | 30 | 60 | 120) | null;
}

export type PresignDownloadQuery = {
  objectKey: string;
  chatId?: string;
  userId?: string;
  teamId?: string;
}

export type PresignDownloadResponse = {
  downloadUrl: string;
  objectKey: string;
  expiresAt: string;
}

export type PresignUploadBody = {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif';
  contentLength: number;
}

export type PresignUploadResponse = {
  uploadUrl: string;
  objectKey: string;
  maxBytes: 15728640;
}

export type ProposeFixtureBody = {
  teamId: string;
}

export type PublishPracticePlanBody = {
  teamId: string;
  planId: string;
}

export type PutPracticePlanLinkBody = {
  eventId: string;
  occurrenceStartsAt: string;
  planId: string | null;
}

export type PutSignupsBody = {
  eventId: string;
  occurrenceStartsAt: string;
  /**
   * @maxItems 12
   */
  slots: {
    slotId?: string;
    label: string;
    capacity: number;
  }[];
}

export type RecordPaperWaiverBody = {
  signerName: string;
}

export type RecurrenceRule = {
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval?: number;
  until?: string;
  count?: number;
  byWeekDay?: string[];
}

export type RefreshBody = {
  refreshToken?: string;
}

export type RegisterBody = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  birthday: string;
}

export type RegisterDeviceBody = {
  token: string;
  platform: 'ios' | 'android' | 'web';
}

export type ResendConfirmationBody = {
  email: string;
}

export type RolePermissionsResponse = {
  roles: {
    role: 'team_admin' | 'coach' | 'player' | 'parent';
    permissions: (
      | 'manage_permissions'
      | 'manage_team_settings'
      | 'invite_members'
      | 'approve_join_requests'
      | 'assign_roles'
      | 'manage_events'
      | 'create_team_channels'
      | 'manage_payments'
      | 'manage_waivers'
      | 'manage_practice_plans'
      | 'manage_billing'
      | 'view_medical_info'
    )[];
  }[];
}

export type RolePermissions = {
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  permissions: (
    | 'manage_permissions'
    | 'manage_team_settings'
    | 'invite_members'
    | 'approve_join_requests'
    | 'assign_roles'
    | 'manage_events'
    | 'create_team_channels'
    | 'manage_payments'
    | 'manage_waivers'
    | 'manage_practice_plans'
    | 'manage_billing'
    | 'view_medical_info'
  )[];
}

export type RsvpBody = {
  eventId: string;
  occurrenceStartsAt: string;
  status: 'going' | 'not_going' | 'maybe';
  forUserId?: string;
}

export type RsvpResponse = {
  eventId: string;
  occurrenceStartsAt: string;
  userId: string;
  status: 'going' | 'not_going' | 'maybe';
  updatedAt: string;
  setBy?: string;
}

export type RsvpStatus = 'going' | 'not_going' | 'maybe';

export type ScheduleList = {
  teamId: string;
  from: string;
  to: string;
  occurrences: {
    eventId: string;
    eventType: 'practice' | 'game' | 'meeting' | 'other';
    title: string;
    startsAt: string;
    endsAt?: string;
    location?: string;
    notes?: string;
    latitude?: number;
    longitude?: number;
    recurring: boolean;
    seriesEventId?: string;
    originalStartsAt?: string;
    opponentName?: string;
    side?: 'home' | 'away';
    fixtureId?: string;
    rsvps: {
      userId: string;
      status: 'going' | 'not_going' | 'maybe';
      setBy?: string;
    }[];
  }[];
}

export type ScheduleOccurrence = {
  eventId: string;
  eventType: 'practice' | 'game' | 'meeting' | 'other';
  title: string;
  startsAt: string;
  endsAt?: string;
  location?: string;
  notes?: string;
  latitude?: number;
  longitude?: number;
  recurring: boolean;
  seriesEventId?: string;
  originalStartsAt?: string;
  opponentName?: string;
  side?: 'home' | 'away';
  fixtureId?: string;
  rsvps: {
    userId: string;
    status: 'going' | 'not_going' | 'maybe';
    setBy?: string;
  }[];
}

export type ScheduleWindowQuery = {
  from: string;
  to: string;
}

export type SearchTeamDirectoryQuery = {
  q?: string;
  limit?: number;
  cursor?: string;
}

export type SearchUsersQuery = {
  q: string;
}

export type SendInviteBody = {
  channel: 'email' | 'text';
  to: string;
  role?: 'team_admin' | 'coach' | 'player' | 'parent';
  locale?: 'en' | 'es';
}

export type SendMessageBody = {
  body: string;
  /**
   * @maxItems 10
   */
  attachmentKeys?: string[];
}

export type SentInvite = {
  channel: 'email' | 'text';
  code: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
}

export type SessionTokens = {
  accessToken?: string;
  expiresIn: number;
  user: {
    userId: string;
    email: string;
    displayName: string;
    firstName?: string;
    lastName?: string;
    accountKind: 'adult' | 'minor';
    birthday?: string;
    photoKey?: string;
    phoneNumber?: string;
    needsProfileCompletion?: boolean;
  };
  refreshToken?: string;
}

export type SignupClaim = {
  userId: string;
  displayName?: string;
  claimedBy: string;
}

export type SignupSlotInput = {
  slotId?: string;
  label: string;
  capacity: number;
}

export type SignupSlot = {
  slotId: string;
  label: string;
  capacity: number;
  claims: {
    userId: string;
    displayName?: string;
    claimedBy: string;
  }[];
}

export type SignupsQuery = {
  eventId: string;
  occurrenceStartsAt: string;
}

export type SignupsResponse = {
  eventId: string;
  occurrenceStartsAt: string;
  slots: {
    slotId: string;
    label: string;
    capacity: number;
    claims: {
      userId: string;
      displayName?: string;
      claimedBy: string;
    }[];
  }[];
}

export type SignWaiverBody = {
  version: number;
  signerName: string;
  agree: true;
}

export type SocialProvider = 'apple' | 'google' | 'facebook';

export type SocketTicket = {
  ticket: string;
  expiresIn: number;
}

export type Sport = string;

export type SupportRequestBody = {
  subject: string;
  message: string;
}

export type TeamBilling = {
  teamId: string;
  plan: {
    tier: 'free' | 'premium' | 'organization';
    status: 'active' | 'trialing' | 'past_due' | 'canceled';
    interval?: 'month' | 'year';
    currentPeriodEnd?: string;
    cancelAtPeriodEnd?: boolean;
    orgId?: string;
  };
  hasBillingAccount: boolean;
}

export type TeamCheckoutBody = {
  interval: 'month' | 'year';
  returnTo?: 'app' | 'web';
}

export type TeamDirectoryHit = {
  teamId: string;
  name: string;
  timeZone: string;
  location?: string;
}

export type TeamDirectoryPage = {
  teams: {
    teamId: string;
    name: string;
    timeZone: string;
    location?: string;
  }[];
  cursor?: string;
}

export type TeamInviteList = {
  invites: {
    code: string;
    teamId: string;
    role: 'team_admin' | 'coach' | 'player' | 'parent';
    createdBy?: string;
    createdAt: string;
    expiresAt: string;
  }[];
}

export type TeamInvite = {
  code: string;
  teamId: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  createdBy?: string;
  createdAt: string;
  expiresAt: string;
}

export type TeamList = {
  teams: {
    teamId: string;
    name: string;
    timeZone: string;
    location?: string;
    sport?: string;
    theme?: {
      primary?: string;
      secondary?: string;
      accent?: string;
      logoKey?: string;
      chatBackgroundKey?: string;
      chatBackgroundOverlay?: 'dark' | 'light' | 'none';
    };
    role: 'team_admin' | 'coach' | 'player' | 'parent';
    /**
     * @minItems 1
     */
    roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    positions?: string[];
    defaultChatId?: string;
    createdAt?: string;
    plan?: {
      tier: 'free' | 'premium' | 'organization';
      status: 'active' | 'trialing' | 'past_due' | 'canceled';
      interval?: 'month' | 'year';
      currentPeriodEnd?: string;
      cancelAtPeriodEnd?: boolean;
      orgId?: string;
    };
  }[];
}

export type TeammateMatch = {
  userId: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  /**
   * @minItems 1
   */
  teamIds: [string, ...string[]];
}

export type TeammateSearchResult = {
  users: {
    userId: string;
    displayName: string;
    firstName?: string;
    lastName?: string;
    /**
     * @minItems 1
     */
    teamIds: [string, ...string[]];
  }[];
}

export type TeamMemberList = {
  members: {
    userId: string;
    role: 'team_admin' | 'coach' | 'player' | 'parent';
    /**
     * @minItems 1
     */
    roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    joinedAt: string;
    displayName?: string;
    email?: string;
    accountKind?: 'adult' | 'minor';
    photoKey?: string;
    phoneNumber?: string;
    positions?: string[];
    hasGuardian?: boolean;
  }[];
}

export type TeamMemberProfile = {
  userId: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  /**
   * @minItems 1
   */
  roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  joinedAt: string;
  displayName?: string;
  email?: string;
  accountKind?: 'adult' | 'minor';
  photoKey?: string;
  phoneNumber?: string;
  positions?: string[];
  hasGuardian?: boolean;
  guardianIds?: string[];
}

export type TeamMember = {
  userId: string;
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  /**
   * @minItems 1
   */
  roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  joinedAt: string;
  displayName?: string;
  email?: string;
  accountKind?: 'adult' | 'minor';
  photoKey?: string;
  phoneNumber?: string;
  positions?: string[];
  hasGuardian?: boolean;
}

export type TeamOrgStatus = {
  org?: {
    orgId: string;
    name: string;
  };
  invites: {
    orgId: string;
    name: string;
  }[];
}

export type TeamPermission =
  | 'manage_permissions'
  | 'manage_team_settings'
  | 'invite_members'
  | 'approve_join_requests'
  | 'assign_roles'
  | 'manage_events'
  | 'create_team_channels'
  | 'manage_payments'
  | 'manage_waivers'
  | 'manage_practice_plans'
  | 'manage_billing'
  | 'view_medical_info';

export type TeamPlan = {
  tier: 'free' | 'premium' | 'organization';
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  interval?: 'month' | 'year';
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  orgId?: string;
}

export type TeamRole = 'team_admin' | 'coach' | 'player' | 'parent';

export type TeamSummary = {
  teamId: string;
  name: string;
  timeZone: string;
  location?: string;
  sport?: string;
  theme?: {
    primary?: string;
    secondary?: string;
    accent?: string;
    logoKey?: string;
    chatBackgroundKey?: string;
    chatBackgroundOverlay?: 'dark' | 'light' | 'none';
  };
  role: 'team_admin' | 'coach' | 'player' | 'parent';
  /**
   * @minItems 1
   */
  roles: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  positions?: string[];
  defaultChatId?: string;
  createdAt?: string;
  plan?: {
    tier: 'free' | 'premium' | 'organization';
    status: 'active' | 'trialing' | 'past_due' | 'canceled';
    interval?: 'month' | 'year';
    currentPeriodEnd?: string;
    cancelAtPeriodEnd?: boolean;
    orgId?: string;
  };
}

export type TeamTheme = {
  primary?: string;
  secondary?: string;
  accent?: string;
  logoKey?: string;
  chatBackgroundKey?: string;
  chatBackgroundOverlay?: 'dark' | 'light' | 'none';
}

export type TimeZone = string;

export type UpdateDueBody = {
  status: 'unpaid' | 'paid_offline' | 'waived';
}

export type UpdateEventBody = {
  eventType?: 'practice' | 'game' | 'meeting' | 'other';
  title?: string;
  startsAt?: string;
  endsAt?: string | null;
  location?: string | null;
  notes?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  recurrence?: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
    interval?: number;
    until?: string;
    count?: number;
    byWeekDay?: string[];
  } | null;
  opponentName?: string | null;
  side?: ('home' | 'away') | null;
}

export type UpdateFixtureBody = {
  startsAt?: string;
  endsAt?: string | null;
  location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export type UpdateOrgBody = {
  name: string;
}

export type UpdatePositionsBody = {
  positions: string[];
}

export type UpdatePracticePlanBody = {
  title?: string;
  durationMinutes?: number | null;
  notes?: string | null;
  link?: string | null;
}

export type UpdatePreferencesBody = {
  reminderEveningHour?: (17 | 18 | 19 | 20 | 21) | null;
  reminderLeadMinutes?: (15 | 30 | 60 | 120) | null;
}

export type UpdateProfileBody = {
  photoKey?: string | null;
  phoneNumber?: string | null;
}

export type UpdateRolePermissionsBody = {
  /**
   * @minItems 1
   */
  roles: [
    {
      role: 'team_admin' | 'coach' | 'player' | 'parent';
      permissions: (
        | 'manage_permissions'
        | 'manage_team_settings'
        | 'invite_members'
        | 'approve_join_requests'
        | 'assign_roles'
        | 'manage_events'
        | 'create_team_channels'
        | 'manage_payments'
        | 'manage_waivers'
        | 'manage_practice_plans'
        | 'manage_billing'
        | 'view_medical_info'
      )[];
    },
    ...{
      role: 'team_admin' | 'coach' | 'player' | 'parent';
      permissions: (
        | 'manage_permissions'
        | 'manage_team_settings'
        | 'invite_members'
        | 'approve_join_requests'
        | 'assign_roles'
        | 'manage_events'
        | 'create_team_channels'
        | 'manage_payments'
        | 'manage_waivers'
        | 'manage_practice_plans'
        | 'manage_billing'
        | 'view_medical_info'
      )[];
    }[]
  ];
}

export type UpdateTeamBody = {
  name?: string;
  timeZone?: string;
  location?: string | null;
  sport?: string | null;
  theme?: {
    primary?: string | null;
    secondary?: string | null;
    accent?: string | null;
    logoKey?: string | null;
    chatBackgroundKey?: string | null;
    chatBackgroundOverlay?: ('dark' | 'light' | 'none') | null;
  } | null;
}

export type UpdateTeamTheme = {
  primary?: string | null;
  secondary?: string | null;
  accent?: string | null;
  logoKey?: string | null;
  chatBackgroundKey?: string | null;
  chatBackgroundOverlay?: ('dark' | 'light' | 'none') | null;
}

export type UpdateWaiverBody = {
  title?: string;
  body?: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  audience?: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  dueDate?: string | null;
  archived?: boolean;
}

export type UpdateWaiverTemplateBody = {
  title?: string;
  body?: string;
  /**
   * @minItems 1
   * @maxItems 4
   */
  audience?: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
}

export type UploadImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif';

export type UserProfile = {
  userId: string;
  email: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  accountKind: 'adult' | 'minor';
  birthday?: string;
  photoKey?: string;
  phoneNumber?: string;
  needsProfileCompletion?: boolean;
}

export type UserSearchPolicy = {
  adultsOnly: boolean;
}

export type WaiverDetail = {
  waiver: {
    teamId: string;
    waiverId: string;
    title: string;
    body: string;
    version: number;
    /**
     * @minItems 1
     */
    audience: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    dueDate?: string;
    archived: boolean;
    orgId?: string;
    templateId?: string;
    createdBy: string;
    createdAt: string;
    updatedAt: string;
    totals: {
      members: number;
      signed: number;
      missing: number;
    };
  };
  members: {
    memberId: string;
    memberName?: string;
    accountKind?: 'adult' | 'minor';
    status: 'signed' | 'outdated' | 'missing';
    signedVersion?: number;
    signedAt?: string;
    signerName?: string;
    method?: 'electronic' | 'paper';
    canSignInApp: boolean;
  }[];
}

export type WaiverList = {
  teamId: string;
  waivers: {
    teamId: string;
    waiverId: string;
    title: string;
    body: string;
    version: number;
    /**
     * @minItems 1
     */
    audience: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    dueDate?: string;
    archived: boolean;
    orgId?: string;
    templateId?: string;
    createdBy: string;
    createdAt: string;
    updatedAt: string;
    totals: {
      members: number;
      signed: number;
      missing: number;
    };
  }[];
}

export type WaiverMember = {
  memberId: string;
  memberName?: string;
  accountKind?: 'adult' | 'minor';
  status: 'signed' | 'outdated' | 'missing';
  signedVersion?: number;
  signedAt?: string;
  signerName?: string;
  method?: 'electronic' | 'paper';
  canSignInApp: boolean;
}

export type WaiverMemberStatus = 'signed' | 'outdated' | 'missing';

export type WaiverPdfLink = {
  ticket: string;
  expiresIn: number;
}

export type Waiver = {
  teamId: string;
  waiverId: string;
  title: string;
  body: string;
  version: number;
  /**
   * @minItems 1
   */
  audience: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  dueDate?: string;
  archived: boolean;
  orgId?: string;
  templateId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  totals: {
    members: number;
    signed: number;
    missing: number;
  };
}

export type WaiverSignatureMethod = 'electronic' | 'paper';

export type WaiverSignature = {
  teamId: string;
  waiverId: string;
  memberId: string;
  version: number;
  title: string;
  body: string;
  textHash: string;
  method: 'electronic' | 'paper';
  relationship: 'self' | 'guardian' | 'staff';
  signerName: string;
  signedBy: string;
  signedAt: string;
}

export type WaiverSignerRelationship = 'self' | 'guardian' | 'staff';

export type WaiverTemplateList = {
  orgId?: string;
  templates: {
    orgId: string;
    templateId: string;
    title: string;
    body: string;
    /**
     * @minItems 1
     */
    audience: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
    createdBy: string;
    createdAt: string;
    updatedAt: string;
  }[];
}

export type WaiverTemplate = {
  orgId: string;
  templateId: string;
  title: string;
  body: string;
  /**
   * @minItems 1
   */
  audience: ['team_admin' | 'coach' | 'player' | 'parent', ...('team_admin' | 'coach' | 'player' | 'parent')[]];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type WaiverTotals = {
  members: number;
  signed: number;
  missing: number;
}

export type WebcalUrl = string;

export const ACCOUNT_KINDS = ["adult", "minor"] as const;

export const CHAT_KINDS = ["default", "channel", "private", "fixture"] as const;

export const DEVICE_PLATFORMS = ["ios", "android", "web"] as const;

export const DUE_STATUSES = ["unpaid", "pending", "paid", "paid_offline", "waived", "refunded"] as const;

export const EVENT_TYPES = ["practice", "game", "meeting", "other"] as const;

export const FIXTURE_STATUSES = ["proposed", "linked"] as const;

export const GAME_SIDES = ["home", "away"] as const;

export const RSVP_STATUSES = ["going", "not_going", "maybe"] as const;

export const TEAM_ROLES = ["team_admin", "coach", "player", "parent"] as const;

export const TEAM_PERMISSIONS = ["manage_permissions", "manage_team_settings", "invite_members", "approve_join_requests", "assign_roles", "manage_events", "create_team_channels", "manage_payments", "manage_waivers", "manage_practice_plans", "manage_billing", "view_medical_info"] as const;

export const DEFAULT_ROLE_PERMISSIONS = {
  team_admin: ["manage_permissions", "manage_team_settings", "invite_members", "approve_join_requests", "assign_roles", "manage_events", "create_team_channels", "manage_payments", "manage_waivers", "manage_practice_plans", "manage_billing", "view_medical_info"],
  coach: ["view_medical_info"],
  parent: [],
  player: [],
} as const;

export const MAX_UPLOAD_BYTES = 15728640;

export const MAX_ALBUM_VIDEO_BYTES = 1073741824;

export const UPLOAD_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;

export const UPLOAD_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;

export const ALBUM_ITEM_KINDS = ["photo", "video"] as const;

export const CHARGE_CURRENCIES = ["usd", "cad", "eur", "gbp", "aud"] as const;

export const MANUAL_DUE_STATUSES = ["unpaid", "paid_offline", "waived"] as const;

export const MIN_CHARGE_CENTS = 100;

export const MAX_CHARGE_CENTS = 1000000;

export const MAX_CHARGE_MEMBERS = 200;

export const PAYMENT_RETURN_TARGETS = ["app", "web"] as const;

export const PLAN_TIERS = ["free", "premium", "organization"] as const;

export const PLAN_STATUSES = ["active", "trialing", "past_due", "canceled"] as const;

export const BILLING_INTERVALS = ["month", "year"] as const;

export const BILLING_RETURN_TARGETS = ["app", "web"] as const;

export const REMINDER_EVENING_HOURS = [17, 18, 19, 20, 21] as const;

export const REMINDER_LEAD_MINUTES = [15, 30, 60, 120] as const;

export const DEFAULT_EVENING_HOUR = 18;

export const DEFAULT_LEAD_MINUTES = 60;

export const MAX_EMERGENCY_CONTACTS = 4;

export const MAX_SIGNUP_SLOTS = 12;

export const MAX_SIGNUP_CAPACITY = 20;

export const MAX_POLL_OPTIONS = 10;

export const ORG_INCLUDED_TEAMS = 5;

export const MAX_ORG_TEAMS = 50;

export const MAX_ORG_ADMINS = 20;

export const WAIVER_SIGNATURE_METHODS = ["electronic", "paper"] as const;

export const WAIVER_SIGNER_RELATIONSHIPS = ["self", "guardian", "staff"] as const;

export const WAIVER_MEMBER_STATUSES = ["signed", "outdated", "missing"] as const;

export const MAX_WAIVER_BODY_CHARS = 20000;

export const MAX_TEAM_WAIVERS = 50;

export const MAX_ORG_WAIVER_TEMPLATES = 50;

export const MAX_PRACTICE_PLAN_TITLE_CHARS = 120;

export const MAX_PRACTICE_PLAN_NOTES_CHARS = 10000;

export const MAX_PRACTICE_PLAN_MINUTES = 600;

export const MAX_PRACTICE_ATTACHMENT_BYTES = 26214400;

export const PRACTICE_ATTACHMENT_CONTENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
