/**
 * Profile photo, phone, positions, notifications, reminder times, calendar sync, family links, emergency info,
 * dues and waivers links, theme note, and sign-out.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import Plus from 'lucide-react-native/icons/plus';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { positionsWithinLimit, toE164Phone } from '@gameplan/rules';
import { config } from '@/src/config';
import { errorMessageKey, queryError } from '@/src/errors';
import { PROFILE_PHOTO_MAX_DIMENSION, pickAndUploadImage, useDownloadUrl } from '@/src/media';
import { ReminderSettings } from '@/src/reminder-settings';
import { CalendarSync } from '@/src/calendar-sync';
import { EmergencyInfoSection } from '@/src/emergency-info';
import { FamilySection } from '@/src/family-section';
import { loadPushStatus, registerPush, type PushStatus } from '@/src/push';
import { isOwed } from '@/src/payment-status';
import { myDuesQuery } from '@/src/queries/payments';
import { myWaiversQuery } from '@/src/queries/waivers';
import { waiversToSign } from '@/src/waiver-rules';
import { meQuery, updateProfileMutation } from '@/src/queries/profile';
import { RefreshableScroll } from '@/src/pull-refresh';
import { setPositionsMutation } from '@/src/queries/teams';
import { clearPersistedCache } from '@/src/query-client';
import { useApp } from '@/src/state';
import { Button, ErrorText, Field, ProfilePhoto } from '@/src/ui';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { api, live, teams, brand } = useApp();
  const queryClient = useQueryClient();
  const me = useQuery(meQuery(api));
  const dues = useQuery(myDuesQuery(api));
  const duesToPay = (dues.data ?? []).filter((due) => due.canPay && isOwed(due.status)).length;
  const waivers = useQuery(myWaiversQuery(api));
  const toSign = waiversToSign(waivers.data ?? []);
  const saveProfile = useMutation(updateProfileMutation(api, queryClient));
  const savePositionsMutation = useMutation(setPositionsMutation(api, queryClient));
  const profile = me.data ?? api.user;
  const photoUrl = useDownloadUrl(profile?.photoKey);
  const [phone, setPhone] = useState(api.user?.phoneNumber ?? '');
  const [phoneReady, setPhoneReady] = useState(false);
  const phoneChanged = phone.trim() !== (profile?.phoneNumber ?? '');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | undefined>();
  const [notifications, setNotifications] = useState<PushStatus | undefined>();

  useEffect(() => {
    if (phoneReady || me.data === undefined) return;
    setPhone(me.data.phoneNumber ?? '');
    setPhoneReady(true);
  }, [me.data, phoneReady]);

  useEffect(() => {
    void loadPushStatus().then(setNotifications);
  }, []);

  useEffect(() => {
    const failed = queryError(me.error);
    if (failed !== undefined) setError(t(errorMessageKey(failed, 'errors.profile.loadFailed')));
  }, [me.error, t]);

  const upload = async (): Promise<void> => {
    const result = await pickAndUploadImage(api, { quality: 0.8, maxDimension: PROFILE_PHOTO_MAX_DIMENSION });
    if (result === undefined) return;
    if ('error' in result) {
      setError(t('chats.attachFailed'));
      return;
    }
    try {
      await saveProfile.mutateAsync({ photoKey: result.key });
    } catch {
      setError(t('chats.attachFailed'));
    }
  };

  const savePhone = async (): Promise<void> => {
    const trimmed = phone.trim();
    const e164 = trimmed.length === 0 ? null : toE164Phone(trimmed);
    if (e164 === undefined) {
      setError(t('errors.profile.badPhone'));
      return;
    }
    try {
      setError(undefined);
      await saveProfile.mutateAsync({ phoneNumber: e164 });
      setPhone(e164 ?? '');
    } catch (err) {
      setError(t(errorMessageKey(err, 'errors.profile.savePhoneFailed')));
    }
  };

  const savePositions = async (teamId: string, next: readonly string[]): Promise<boolean> => {
    if (!positionsWithinLimit(next)) {
      setError(t('errors.position.tooMany'));
      return false;
    }
    try {
      setError(undefined);
      await savePositionsMutation.mutateAsync({ teamId, positions: [...next] });
      return true;
    } catch (err) {
      setError(
        t(
          errorMessageKey(err, 'errors.position.saveFailed', {
            too_many_positions: 'errors.position.tooMany',
            invalid_body: 'errors.position.invalid',
          }),
        ),
      );
      return false;
    }
  };

  const addPosition = async (teamId: string, current: readonly string[]): Promise<void> => {
    const value = (drafts[teamId] ?? '').trim();
    if (value.length === 0) return;
    const saved = await savePositions(teamId, [...current, value]);
    if (saved) setDrafts((existing) => ({ ...existing, [teamId]: '' }));
  };

  const logout = async (): Promise<void> => {
    live.disconnect();
    await clearPersistedCache(queryClient);
    if (!config.authDisabled && Platform.OS !== 'web') {
      await api.logout();
      await WebBrowser.openBrowserAsync(`${config.apiBaseUrl}/identity/oauth/logout`);
      router.replace('/login');
      return;
    }
    await api.logout();
    if (Platform.OS !== 'web') router.replace('/login');
  };

  return (
    <View className="flex-1">
    <RefreshableScroll className="flex-1 px-4 pt-4">
      <ErrorText message={error} />
      <View className="mb-3 h-24 w-24">
        <ProfilePhoto name={profile?.displayName} uri={photoUrl} />
        <Pressable
          accessibilityLabel={t('profile.addPhoto')}
          className="absolute -right-1 -top-1 h-7 w-7 items-center justify-center rounded-full border-2 border-paper"
          style={{ backgroundColor: brand.primary }}
          onPress={() => void upload()}
        >
          <Plus size={14} color={brand.onPrimary} strokeWidth={3} />
        </Pressable>
      </View>
      <Text className="mb-1 text-2xl font-bold text-ink">{profile?.displayName}</Text>
      <Text className="mb-4 text-muted">{profile?.email}</Text>
      <Field
        label={t('profile.phoneNumber')}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        onSave={phoneChanged ? savePhone : undefined}
      />
      <Text className="mb-2 mt-4 text-lg font-semibold text-ink">{t('profile.positions')}</Text>
      {teams.map((team) => {
        const positions = team.positions ?? [];
        return (
          <View key={team.teamId} className="mb-3">
            <Text className="mb-1 font-semibold text-ink">{team.name}</Text>
            <View className="flex-row flex-wrap items-center">
              {positions.map((name) => (
                <View key={name} className="mb-2 mr-2 flex-row items-center rounded-full border border-line bg-paper px-2 py-1">
                  <Text className="text-sm text-ink">{name}</Text>
                  <Pressable
                    accessibilityLabel={t('profile.removePosition', { position: name })}
                    className="ml-1 h-5 w-5 items-center justify-center"
                    onPress={() => void savePositions(team.teamId, positions.filter((item) => item !== name))}
                  >
                    <Text className="text-sm leading-4 text-muted">×</Text>
                  </Pressable>
                </View>
              ))}
              <TextInput
                className="mb-2 mr-2 w-28 rounded-full border border-line bg-inset px-2 py-1 text-sm leading-5 text-ink"
                value={drafts[team.teamId] ?? ''}
                onChangeText={(value) => setDrafts((existing) => ({ ...existing, [team.teamId]: value }))}
                placeholder={t('profile.position')}
                onSubmitEditing={() => void addPosition(team.teamId, positions)}
              />
              <Pressable
                accessibilityLabel={t('common.add')}
                className="mb-2 h-7 w-7 items-center justify-center rounded-full"
                style={{ backgroundColor: brand.primary }}
                onPress={() => void addPosition(team.teamId, positions)}
              >
                <Plus size={12} color={brand.onPrimary} strokeWidth={3} />
              </Pressable>
            </View>
          </View>
        );
      })}
      <NotificationSettings status={notifications} onEnable={async () => setNotifications(await registerPush(api))} />
      <ReminderSettings />
      <CalendarSync />
      <FamilySection />
      <EmergencyInfoSection />
      {(dues.data?.length ?? 0) > 0 ? (
        <View className="mt-2">
          <Button
            label={duesToPay > 0 ? t('dues.openOwed', { count: duesToPay }) : t('dues.open')}
            tone="secondary"
            onPress={() => router.push('/dues')}
          />
        </View>
      ) : null}
      {(waivers.data?.length ?? 0) > 0 ? (
        <View className="mt-2">
          <Button
            label={toSign > 0 ? t('waivers.openToSign', { count: toSign }) : t('waivers.open')}
            tone="secondary"
            onPress={() => router.push('/waivers')}
          />
        </View>
      ) : null}
    </RefreshableScroll>
    <View className="px-4 pb-2">
      <Button label={t('profile.signOut')} onPress={() => void logout()} tone="danger" />
    </View>
    </View>
  );
}

/** Notification switch for this phone or browser, and why it is off when it is. */
const NotificationSettings = ({
  status,
  onEnable,
}: {
  status: PushStatus | undefined;
  onEnable: () => Promise<void>;
}) => {
  const { t } = useTranslation();
  if (status === undefined || status === 'unsupported') return null;
  return (
    <View className="mb-2 mt-4">
      <Text className="mb-1 text-lg font-semibold text-ink">{t('profile.notifications')}</Text>
      {status === 'prompt' ? (
        <Button label={t('profile.turnOnNotifications')} onPress={() => void onEnable()} />
      ) : (
        <Text className="text-muted">
          {status === 'granted'
            ? t('profile.notificationsOn')
            : status === 'denied'
              ? t('profile.notificationsBlocked')
              : t('profile.notificationsNeedInstall')}
        </Text>
      )}
    </View>
  );
};
