/**
 * Read-only pieces of a practice plan, shared by the plans screen and the event sheet.
 */

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PracticePlan, PracticePlanAttachment } from '@gameplan/types';
import { errorMessageKey } from './errors';
import { openLink } from './open-link';
import { downloadQuery } from './queries/media';
import { useApp } from './state';
import { Button, ErrorText } from './ui';

/**
 * Opens a plan's file. The media API checks the viewer is on the team.
 *
 * @param props - The team and the file.
 */
export const PracticeFileButton = ({ teamId, attachment }: { teamId: string; attachment: PracticePlanAttachment }) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | undefined>();
  const open = async (): Promise<void> => {
    setError(undefined);
    try {
      await openLink(await queryClient.fetchQuery(downloadQuery(api, attachment.objectKey, { teamId })));
    } catch (err) {
      setError(t(errorMessageKey(err, 'errors.common.loadFailed')));
    }
  };
  return (
    <View className="mb-2">
      <Button label={t('practicePlans.openFile', { name: attachment.fileName })} tone="secondary" onPress={open} />
      <ErrorText message={error} />
    </View>
  );
};

/**
 * A plan's length, notes, link, and file, as every member sees them.
 *
 * @param props - The team and the plan.
 */
export const PracticePlanBody = ({ teamId, plan }: { teamId: string; plan: PracticePlan }) => {
  const { t } = useTranslation();
  const { brand } = useApp();
  const link = plan.link;
  return (
    <View>
      {plan.durationMinutes !== undefined ? (
        <Text className="mb-2 text-muted">{t('practicePlans.minutes', { count: plan.durationMinutes })}</Text>
      ) : null}
      {plan.notes !== undefined && plan.notes.length > 0 ? <Text className="mb-3 text-ink">{plan.notes}</Text> : null}
      {link !== undefined ? (
        <Pressable accessibilityRole="link" className="mb-3" onPress={() => void openLink(link)}>
          <Text style={{ color: brand.secondary }}>{link}</Text>
        </Pressable>
      ) : null}
      {plan.attachment !== undefined ? <PracticeFileButton teamId={teamId} attachment={plan.attachment} /> : null}
    </View>
  );
};
