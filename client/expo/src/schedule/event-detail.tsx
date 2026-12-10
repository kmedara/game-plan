/**
 * Occurrence sheet: time, place, RSVP, attendance, practice plan, sign-ups, carpool, and lineup.
 */

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { rolesFromMembership } from '@gameplan/rules';
import { RSVP_STATUSES, type Fixture, type ScheduleOccurrence } from '@gameplan/types';
import { GameFixture } from '@/src/fixture-panel';
import type { Kid } from '@/src/kids-on-team';
import { appLocale } from '@/src/i18n';
import { MapPicker } from '@/src/map-picker';
import { mapsUrl, type MapsProvider } from '@/src/maps';
import { openInBrowser } from '@/src/open-link';
import { membersQuery } from '@/src/queries/teams';
import { clockLabel } from '@/src/schedule-calendar';
import { useApp } from '@/src/state';
import { timeZoneLabel } from '@/src/time-zones';
import { ErrorText } from '@/src/ui';
import { AttendanceRow } from './attendance-row';
import { CarpoolSection } from './carpool-section';
import { EventMeta } from './event-meta';
import { SignupsSection } from './signups-section';
import { LineupEditor } from './lineup-editor';
import { PracticePlanSection } from './practice-plan-section';
import { KidRsvps, RsvpChoices, rsvpLabelKey, useHour12, type RsvpHandler } from './rsvp';

export const EventDetail = ({
  item,
  teamId,
  zone,
  teamName,
  userId,
  kids = [],
  guardianOnly = false,
  maps,
  canManage,
  canShare,
  fixture,
  onRsvp,
}: {
  item: ScheduleOccurrence;
  teamId: string;
  zone: string;
  teamName: string | undefined;
  userId: string | undefined;
  /** Linked children on this team. */
  kids?: readonly Kid[];
  /** The caller is not on this team, only a linked child is: show what they may act on. */
  guardianOnly?: boolean;
  maps: MapsProvider;
  canManage: boolean;
  canShare: boolean;
  fixture: Fixture | undefined;
  onRsvp: RsvpHandler;
}) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const [error, setError] = useState<string | undefined>();
  const roster = useQuery({ ...membersQuery(api, teamId), enabled: !guardianOnly }).data ?? [];
  const byId = new Map(roster.map((member) => [member.userId, member]));
  const hour12 = useHour12();
  const mine = item.rsvps.find((rsvp) => rsvp.userId === userId)?.status;
  const rsvpByUser = new Map(item.rsvps.map((rsvp) => [rsvp.userId, rsvp.status]));
  const noReply = roster.filter((member) => !rsvpByUser.has(member.userId));
  const short = roster.filter(
    (member) => rolesFromMembership(member).includes('player') && rsvpByUser.get(member.userId) !== 'going',
  ).length;
  const nameOf = (id: string): string =>
    byId.get(id)?.displayName ??
    kids.find((kid) => kid.userId === id)?.displayName ??
    t('common.unknownPerson');
  const openMaps = (): void => {
    if (item.location === undefined && item.latitude === undefined) return;
    const url = mapsUrl(
      { label: item.location ?? 'Event', latitude: item.latitude, longitude: item.longitude },
      maps,
    );
    void openInBrowser(url);
  };
  return (
    <View>
      <EventMeta eventType={item.eventType} time={clockLabel(item.startsAt, zone, appLocale, hour12)} teamName={teamName} />
      <Text className="text-base text-muted">{timeZoneLabel(zone, new Date(item.startsAt))}</Text>
      {item.location !== undefined ? (
        <Pressable className="mt-2" onPress={openMaps}>
          <Text className="text-base text-link">{item.location}</Text>
        </Pressable>
      ) : (
        <Text className="mt-2 text-base text-muted">{t('schedule.noLocation')}</Text>
      )}
      {item.notes !== undefined && item.notes.length > 0 ? (
        <View className="mt-3">
          <Text className="mb-1 text-base font-semibold text-ink">{t('schedule.notes')}</Text>
          <Text className="text-base text-ink">{item.notes}</Text>
        </View>
      ) : null}
      <GameFixture item={item} teamId={teamId} canShare={canShare} fixture={fixture} />
      {item.latitude !== undefined && item.longitude !== undefined ? (
        <View className="mt-3">
          <MapPicker latitude={item.latitude} longitude={item.longitude} readOnly />
        </View>
      ) : null}
      {guardianOnly ? null : (
        <>
          <Text className="mt-4 text-base font-semibold text-ink">{t('schedule.yourRsvp')}</Text>
          <RsvpChoices mine={mine} onRsvp={(status) => onRsvp(status)} />
        </>
      )}
      <KidRsvps item={item} kids={kids} onRsvp={onRsvp} />
      {guardianOnly ? (
        <View className="mt-4">
          <SignupsSection item={item} teamId={teamId} userId={undefined} kids={kids} canManage={false} />
        </View>
      ) : (
      <>
      <Text className="mb-1 mt-4 text-base font-semibold text-ink">{t('schedule.attendance')}</Text>
      <Text className="mb-2 text-base text-muted">{t('schedule.short', { count: short })}</Text>
      <ErrorText message={error} />
      {RSVP_STATUSES.map((status) => {
        const rows = item.rsvps.filter((rsvp) => rsvp.status === status);
        return (
          <View key={status} className="mb-3">
            <Text className="mb-1 text-base text-muted">
              {t(rsvpLabelKey(status))} · {rows.length}
            </Text>
            {rows.map((rsvp) => (
              <AttendanceRow
                key={rsvp.userId}
                userId={rsvp.userId}
                name={nameOf(rsvp.userId)}
                note={
                  rsvp.setBy !== undefined && rsvp.setBy !== rsvp.userId
                    ? rsvp.setBy === userId
                      ? t('schedule.answeredByYou')
                      : t('schedule.answeredBy', { name: nameOf(rsvp.setBy) })
                    : undefined
                }
                member={byId.get(rsvp.userId)}
                self={rsvp.userId === userId}
                onError={setError}
              />
            ))}
          </View>
        );
      })}
      <View className="mb-3">
        <Text className="mb-1 text-base text-muted">{t('schedule.noReply')} · {noReply.length}</Text>
        {noReply.map((member) => (
          <AttendanceRow
            key={member.userId}
            userId={member.userId}
            name={nameOf(member.userId)}
            member={member}
            self={member.userId === userId}
            onError={setError}
          />
        ))}
      </View>
      <PracticePlanSection item={item} teamId={teamId} />
      <SignupsSection item={item} teamId={teamId} userId={userId} kids={kids} canManage={canManage} />
      <CarpoolSection
        item={item}
        teamId={teamId}
        userId={userId}
        nameOf={nameOf}
      />
      {item.eventType === 'game' ? (
        <LineupEditor item={item} teamId={teamId} roster={roster} canManage={canManage} nameOf={nameOf} />
      ) : null}
      </>
      )}
    </View>
  );
};
