/**
 * Guardian links on the profile. A minor invites a parent by email and sees
 * who is linked; an adult accepts or declines invites and sees their children.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorMessageKey, queryError } from './errors';
import {
  acceptGuardianInviteMutation,
  cancelGuardianInviteMutation,
  familyQuery,
  inviteGuardianMutation,
  removeGuardianLinkMutation,
} from './queries/family';
import { useApp } from './state';
import { Button, ErrorText, Field } from './ui';

/** Sentences for guardian errors whose wording depends on this section. */
export const FAMILY_ERRORS: Readonly<Record<string, string>> = {
  not_found: 'errors.family.notFound',
  guardian_must_be_adult: 'errors.family.mustBeAdult',
  guardian_already_linked: 'errors.family.alreadyLinked',
  guardian_already_invited: 'errors.family.alreadyInvited',
  invalid_body: 'errors.family.badEmail',
};

export const FamilySection = () => {
  const { t } = useTranslation();
  const { api, brand } = useApp();
  const queryClient = useQueryClient();
  const family = useQuery(familyQuery(api));
  const invite = useMutation(inviteGuardianMutation(api, queryClient));
  const accept = useMutation(acceptGuardianInviteMutation(api, queryClient));
  const cancel = useMutation(cancelGuardianInviteMutation(api, queryClient));
  const remove = useMutation(removeGuardianLinkMutation(api, queryClient));
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState<string | undefined>();
  const minor = api.user?.accountKind === 'minor';
  const loadError = queryError(family.error);
  const data = family.data;
  if (data === undefined && loadError === undefined) return null;

  const run = async (action: () => Promise<unknown>, fallbackKey: string): Promise<boolean> => {
    setError(undefined);
    try {
      await action();
      return true;
    } catch (err) {
      setError(t(errorMessageKey(err, fallbackKey, FAMILY_ERRORS)));
      return false;
    }
  };

  const sendInvite = async (): Promise<void> => {
    const trimmed = email.trim();
    if (trimmed.length === 0) return;
    if (await run(() => invite.mutateAsync(trimmed), 'errors.family.inviteFailed')) setEmail('');
  };

  return (
    <View className="mb-2 mt-4">
      <Text className="mb-1 text-lg font-semibold text-ink">{t('family.title')}</Text>
      <Text className="mb-2 text-muted">{minor ? t('family.minorHint') : t('family.adultHint')}</Text>
      <ErrorText message={loadError === undefined ? error : t(errorMessageKey(loadError, 'errors.common.loadFailed'))} />

      {(data?.receivedInvites ?? []).map((received) => (
        <View key={received.inviteId} className="mb-3 rounded-xl bg-inset p-3">
          <Text className="mb-2 text-ink">{t('family.invitedYou', { name: received.minorName })}</Text>
          <View className="flex-row">
            <View className="mr-2 flex-1">
              <Button
                label={t('family.accept')}
                busy={accept.isPending && accept.variables === received.inviteId}
                onPress={() => void run(() => accept.mutateAsync(received.inviteId), 'errors.family.acceptFailed')}
              />
            </View>
            <View className="flex-1">
              <Button
                label={t('family.decline')}
                tone="secondary"
                onPress={() => void run(() => cancel.mutateAsync(received.inviteId), 'errors.family.declineFailed')}
              />
            </View>
          </View>
        </View>
      ))}

      {(data?.children ?? []).map((child) => (
        <View key={child.userId} className="mb-2 flex-row items-center justify-between rounded-xl bg-inset p-3">
          <View className="flex-1">
            <Text className="font-semibold text-ink">{child.displayName}</Text>
            <Text className="text-sm text-muted">{t('family.yourChild')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            className="px-2 py-1"
            onPress={() => {
              if (confirming !== child.userId) {
                setConfirming(child.userId);
                return;
              }
              setConfirming(undefined);
              void run(() => remove.mutateAsync(child.userId), 'errors.family.removeFailed');
            }}
          >
            <Text className="text-danger">
              {confirming === child.userId ? t('family.removeConfirm') : t('family.remove')}
            </Text>
          </Pressable>
        </View>
      ))}

      {(data?.guardians ?? []).map((guardian) => (
        <View key={guardian.userId} className="mb-2 rounded-xl bg-inset p-3">
          <Text className="font-semibold text-ink">{guardian.displayName}</Text>
          <Text className="text-sm text-muted">{t('family.yourGuardian')}</Text>
        </View>
      ))}

      {(data?.sentInvites ?? []).map((sent) => (
        <View key={sent.inviteId} className="mb-2 flex-row items-center justify-between rounded-xl bg-inset p-3">
          <View className="flex-1">
            <Text className="text-ink">{sent.email}</Text>
            <Text className="text-sm text-muted">{t('family.waiting')}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            className="px-2 py-1"
            onPress={() => void run(() => cancel.mutateAsync(sent.inviteId), 'errors.family.declineFailed')}
          >
            <Text style={{ color: brand.secondary }}>{t('family.withdraw')}</Text>
          </Pressable>
        </View>
      ))}

      {minor ? (
        <View className="mt-1">
          <Field
            label={t('family.guardianEmail')}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            placeholder={t('family.guardianEmailPlaceholder')}
          />
          <Button
            label={t('family.invite')}
            busy={invite.isPending}
            disabled={email.trim().length === 0}
            onPress={() => void sendInvite()}
          />
        </View>
      ) : null}
    </View>
  );
};
