/**
 * The practice plan on one occurrence: every member reads it next to RSVP; a
 * coach with `manage_practice_plans` picks, changes, or removes it.
 */

import Pencil from 'lucide-react-native/icons/pencil';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ScheduleOccurrence } from '@gameplan/types';
import { errorMessageKey } from '@/src/errors';
import { PRACTICE_PLAN_ERRORS } from '@/src/practice-plan';
import { PracticePlanBody } from '@/src/practice-plan-view';
import {
  practicePlanLinkQuery,
  practicePlansQuery,
  putPracticePlanLinkMutation,
} from '@/src/queries/practice-plans';
import { useApp } from '@/src/state';
import { useTeamAccess } from '@/src/team-access';
import { TrashIcon } from '@/src/team-media';
import { Button, ErrorText } from '@/src/ui';
import { ICON } from './rsvp';

export const PracticePlanSection = ({ item, teamId }: { item: ScheduleOccurrence; teamId: string }) => {
  const { t } = useTranslation();
  const { api, teams } = useApp();
  const queryClient = useQueryClient();
  const canLink = useTeamAccess(teams.find((team) => team.teamId === teamId)).can('manage_practice_plans');
  const link = useQuery(practicePlanLinkQuery(api, teamId, item.eventId, item.startsAt));
  const [choosing, setChoosing] = useState(false);
  const plans = useQuery({ ...practicePlansQuery(api, teamId), enabled: canLink && choosing });
  const put = useMutation(putPracticePlanLinkMutation(api, queryClient, teamId));
  const [error, setError] = useState<string | undefined>();
  const plan = link.data?.plan;

  if (plan === undefined && !canLink) return null;

  const choose = (planId: string | null): void => {
    setError(undefined);
    put.mutate(
      { eventId: item.eventId, occurrenceStartsAt: item.startsAt, planId },
      {
        onSuccess: () => setChoosing(false),
        onError: (err) => setError(t(errorMessageKey(err, 'errors.common.saveFailed', PRACTICE_PLAN_ERRORS))),
      },
    );
  };

  return (
    <View className="mb-3 mt-4">
      <Text className="mb-1 text-base font-semibold text-ink">{t('practicePlans.onEvent')}</Text>
      <ErrorText message={error} />
      {plan !== undefined ? (
        <View className="mb-2 rounded-xl bg-inset p-3">
          <View className="mb-1 flex-row items-start">
            <Text className="flex-1 font-semibold text-ink">{plan.title}</Text>
            {canLink && !choosing ? (
              <View className="-mr-1.5 -mt-1.5 flex-row items-center">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('practicePlans.change')}
                  className="p-1.5"
                  onPress={() => setChoosing(true)}
                >
                  <Pencil {...ICON} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('practicePlans.unlink')}
                  className="p-1.5"
                  disabled={put.isPending}
                  onPress={() => choose(null)}
                >
                  <TrashIcon />
                </Pressable>
              </View>
            ) : null}
          </View>
          <PracticePlanBody teamId={teamId} plan={plan} />
        </View>
      ) : (
        <Text className="mb-2 text-muted">{t('practicePlans.noneLinked')}</Text>
      )}
      {canLink && choosing ? (
        <View className="mb-2 rounded-xl border border-line bg-raised p-3">
          {plans.data?.length === 0 ? <Text className="mb-2 text-muted">{t('practicePlans.none')}</Text> : null}
          {plans.data?.map((option) => (
            <Pressable
              key={option.planId}
              accessibilityRole="button"
              disabled={put.isPending}
              className="mb-2 py-1"
              onPress={() => choose(option.planId)}
            >
              <Text className={option.planId === plan?.planId ? 'font-semibold text-ink' : 'text-ink'}>
                {option.title}
              </Text>
            </Pressable>
          ))}
          <Button label={t('common.cancel')} tone="secondary" onPress={() => setChoosing(false)} />
        </View>
      ) : null}
      {canLink && !choosing && plan === undefined ? (
        <Button label={t('practicePlans.choose')} tone="secondary" onPress={() => setChoosing(true)} />
      ) : null}
    </View>
  );
};
