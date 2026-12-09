/**
 * The organization dashboard: counts at a glance, unsigned waivers across
 * member teams, and the next two weeks of games. Needs the organization plan.
 */

import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { OrgDashboard as Dashboard, OrgDashboardTeam } from '@gameplan/types';
import { appLocale } from './i18n';
import { eventLabel } from './schedule/event-label';

/**
 * A game's start in the viewer's clock, such as "Sat, Nov 1, 9:30 AM".
 *
 * @param iso - The start instant.
 * @returns Localized text.
 */
const gameTime = (iso: string): string =>
  new Date(iso).toLocaleString(appLocale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * A team's coaching staff as one line.
 *
 * @param team - The dashboard team.
 * @returns Names, comma-separated, or `undefined` with nobody on staff.
 */
export const staffLine = (team: OrgDashboardTeam): string | undefined =>
  team.staff.length === 0 ? undefined : team.staff.map((member) => member.displayName).join(', ');

const Stat = ({ value, label }: { value: number; label: string }) => (
  <View className="mr-2 flex-1 rounded-xl bg-inset p-3">
    <Text className="text-2xl font-bold text-ink">{value}</Text>
    <Text className="text-sm text-muted">{label}</Text>
  </View>
);

export const OrgDashboard = ({ dashboard, paid }: { dashboard: Dashboard | undefined; paid: boolean }) => {
  const { t } = useTranslation();
  const router = useRouter();

  if (!paid) {
    return (
      <View className="mb-4">
        <Text className="mb-2 text-lg font-semibold text-ink">{t('orgs.dashboard')}</Text>
        <Text className="text-muted">{t('orgs.dashboardNeedsPlan')}</Text>
      </View>
    );
  }
  if (dashboard === undefined) return null;

  const unsigned = dashboard.teams.flatMap((team) => team.waivers.map((waiver) => ({ team, waiver })));

  return (
    <View className="mb-4">
      <View className="mb-4 flex-row">
        <Stat value={dashboard.teams.length} label={t('orgs.statTeams', { count: dashboard.teams.length })} />
        <Stat value={dashboard.missingSignatures} label={t('orgs.statMissing', { count: dashboard.missingSignatures })} />
        <Stat value={dashboard.games.length} label={t('orgs.statGames', { count: dashboard.games.length })} />
      </View>

      <Text className="mb-2 text-lg font-semibold text-ink">{t('orgs.missingWaivers')}</Text>
      {unsigned.length === 0 ? <Text className="mb-4 text-muted">{t('orgs.allSigned')}</Text> : null}
      {unsigned.map(({ team, waiver }) => (
        <Pressable
          key={`${team.teamId}-${waiver.waiverId}`}
          accessibilityRole="button"
          className="mb-2 rounded-xl bg-inset p-3"
          onPress={() => router.push({ pathname: '/teams/[teamId]/waivers', params: { teamId: team.teamId } })}
        >
          <Text className="font-semibold text-ink">{`${team.name} · ${waiver.title}`}</Text>
          <Text className="text-muted">
            {t('orgs.waiverMissing', { count: waiver.missing, members: waiver.members })}
            {waiver.dueDate !== undefined ? ` · ${t('payments.dueOn', { date: waiver.dueDate })}` : ''}
          </Text>
        </Pressable>
      ))}
      {unsigned.length > 0 ? <View className="mb-2" /> : null}

      <Text className="mb-2 text-lg font-semibold text-ink">{t('orgs.upcomingGames')}</Text>
      {dashboard.games.length === 0 ? <Text className="text-muted">{t('orgs.noGames')}</Text> : null}
      {dashboard.games.map((game) => (
        <View key={`${game.teamId}-${game.eventId}-${game.startsAt}`} className="mb-2 rounded-xl bg-inset p-3">
          <Text className="text-sm text-muted">{gameTime(game.startsAt)}</Text>
          <Text className="font-semibold text-ink">{`${game.teamName} · ${eventLabel(t, { eventType: 'game', ...game })}`}</Text>
          {game.location !== undefined ? <Text className="text-muted">{game.location}</Text> : null}
        </View>
      ))}
    </View>
  );
};
