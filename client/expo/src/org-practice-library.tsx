/**
 * The organization's shared practice library, for its admins: what coaches on
 * member teams have published, and removing an entry. Teams that already
 * copied an entry keep their copy. Needs the organization plan.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { effectivePlanTier } from '@gameplan/rules';
import type { OrgDetail } from '@gameplan/types';
import { orgPracticeLibraryQuery, removePracticeLibraryEntryMutation } from './queries/practice-plans';
import { useApp } from './state';
import { ErrorText } from './ui';

export const OrgPracticeLibrary = ({ org, message }: { org: OrgDetail; message: (err: unknown) => string }) => {
  const { t } = useTranslation();
  const { api, brand } = useApp();
  const queryClient = useQueryClient();
  const paid = effectivePlanTier(org.plan) === 'organization';
  const library = useQuery({ ...orgPracticeLibraryQuery(api, org.orgId), enabled: paid });
  const remove = useMutation(removePracticeLibraryEntryMutation(api, queryClient, org.orgId));
  const [confirming, setConfirming] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const entries = library.data?.entries ?? [];

  return (
    <View className="mb-8">
      <Text className="mb-2 text-lg font-semibold text-ink">{t('practicePlans.library')}</Text>
      {!paid ? (
        <Text className="text-muted">{t('practicePlans.libraryNeedsPlan')}</Text>
      ) : (
        <>
          <Text className="mb-2 text-muted">{t('practicePlans.libraryAdminHint')}</Text>
          <ErrorText message={error} />
          {library.data !== undefined && entries.length === 0 ? (
            <Text className="text-muted">{t('practicePlans.libraryEmpty')}</Text>
          ) : null}
          {entries.map((entry) => (
            <View key={entry.entryId} className="mb-2 rounded-xl bg-inset p-3">
              <Text className="font-semibold text-ink">{entry.title}</Text>
              {entry.teamName !== undefined ? (
                <Text className="text-muted">{t('practicePlans.fromTeam', { team: entry.teamName })}</Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                className="mt-1 py-1"
                onPress={() => {
                  if (confirming !== entry.entryId) {
                    setConfirming(entry.entryId);
                    return;
                  }
                  setError(undefined);
                  remove.mutate(entry.entryId, {
                    onSuccess: () => setConfirming(undefined),
                    onError: (err) => setError(message(err)),
                  });
                }}
              >
                <Text style={{ color: brand.secondary }}>
                  {confirming === entry.entryId ? t('practicePlans.removeConfirm') : t('practicePlans.remove')}
                </Text>
              </Pressable>
            </View>
          ))}
        </>
      )}
    </View>
  );
};
