/**
 * Team practice plans: every member reads them; a coach with
 * `manage_practice_plans` writes, edits, and deletes them, attaches a file,
 * shares one with the club's library, and copies one from it.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { PracticePlan } from '@gameplan/types';
import { errorMessageKey, queryError } from '@/src/errors';
import { pickAndUploadPracticeFile, type PracticeFileSource } from '@/src/media';
import { canAddPracticePlan, PRACTICE_FILE_ERRORS, PRACTICE_PLAN_ERRORS } from '@/src/practice-plan';
import { PracticeFileButton, PracticePlanBody } from '@/src/practice-plan-view';
import { teamEntitlements } from '@/src/plan';
import {
  copyPracticePlanMutation,
  createPracticePlanMutation,
  deletePracticePlanMutation,
  detachPracticeFileMutation,
  practiceLibraryQuery,
  practicePlansQuery,
  publishPracticePlanMutation,
  refreshPracticePlans,
  updatePracticePlanMutation,
} from '@/src/queries/practice-plans';
import { teamQuery } from '@/src/queries/teams';
import { RefreshableScroll } from '@/src/pull-refresh';
import { Sheet } from '@/src/sheet';
import { useTeamAccess } from '@/src/team-access';
import { useApp, useBrandTeam } from '@/src/state';
import { Button, ErrorText, Field, SubmitButton } from '@/src/ui';
import { UpgradeCard } from '@/src/upgrade-card';

/** Which plan the sheet is for: `new`, an existing one by id, or none when closed. */
type Editing = 'new' | { planId: string } | undefined;

export default function TeamPracticePlansScreen() {
  const { t } = useTranslation();
  const { api, teams } = useApp();
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const id = teamId ?? '';
  const enabled = id.length > 0;
  useBrandTeam(enabled ? id : undefined);
  const summary = teams.find((item) => item.teamId === id);
  const access = useTeamAccess(summary);
  const canManage = access.can('manage_practice_plans');
  const team = useQuery({ ...teamQuery(api, id), enabled });
  const plans = useQuery({ ...practicePlansQuery(api, id), enabled });
  const entitlements = teamEntitlements(team.data);
  const library = useQuery({ ...practiceLibraryQuery(api, id), enabled: enabled && canManage && entitlements.orgFeatures });
  const [editing, setEditing] = useState<Editing>();
  const [error, setError] = useState<string | undefined>();
  const atLimit = plans.data !== undefined && !canAddPracticePlan(plans.data.length, entitlements.practicePlans);
  const orgId = library.data?.orgId;

  useEffect(() => {
    const failed = queryError(plans.error);
    if (failed !== undefined) setError(t(errorMessageKey(failed, 'errors.common.loadFailed', PRACTICE_PLAN_ERRORS)));
  }, [plans.error, t]);

  return (
    <RefreshableScroll className="flex-1 px-4 pt-4">
      <Text className="mb-2 text-lg font-semibold text-ink">{t('practicePlans.title')}</Text>
      <Text className="mb-3 text-muted">{t('practicePlans.subtitle')}</Text>
      <ErrorText message={error} />
      {canManage && atLimit ? <UpgradeCard teamId={id} message={t('practicePlans.upgrade')} /> : null}
      {canManage && !atLimit ? <Button label={t('practicePlans.new')} onPress={() => setEditing('new')} /> : null}
      {plans.data?.length === 0 ? <Text className="mb-4 text-muted">{t('practicePlans.none')}</Text> : null}
      {plans.data?.map((plan) => (
        <Pressable
          key={plan.planId}
          accessibilityRole="button"
          onPress={() => setEditing({ planId: plan.planId })}
          className="mb-2 rounded-xl border border-line bg-inset p-3"
        >
          <Text className="font-semibold text-ink">{plan.title}</Text>
          {plan.durationMinutes !== undefined ? (
            <Text className="text-muted">{t('practicePlans.minutes', { count: plan.durationMinutes })}</Text>
          ) : null}
          {plan.attachment !== undefined ? <Text className="text-muted">{plan.attachment.fileName}</Text> : null}
        </Pressable>
      ))}
      {canManage && library.data !== undefined && library.data.entries.length > 0 ? (
        <LibrarySection teamId={id} entries={library.data.entries} atLimit={atLimit} />
      ) : null}
      <PlanSheet
        teamId={id}
        editing={editing}
        plans={plans.data ?? []}
        canManage={canManage}
        orgId={orgId}
        onClose={() => setEditing(undefined)}
      />
    </RefreshableScroll>
  );
}

/** Plans the club shares, each one copy away from being the team's own. */
const LibrarySection = ({
  teamId,
  entries,
  atLimit,
}: {
  teamId: string;
  entries: { entryId: string; title: string; teamName?: string }[];
  atLimit: boolean;
}) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const queryClient = useQueryClient();
  const copy = useMutation(copyPracticePlanMutation(api, queryClient, teamId));
  return (
    <View className="mb-8 mt-4">
      <Text className="mb-1 text-base font-semibold text-ink">{t('practicePlans.library')}</Text>
      <Text className="mb-2 text-muted">{t('practicePlans.libraryHint')}</Text>
      {entries.map((entry) => (
        <View key={entry.entryId} className="mb-2 rounded-xl bg-inset p-3">
          <Text className="font-semibold text-ink">{entry.title}</Text>
          {entry.teamName !== undefined ? (
            <Text className="mb-2 text-muted">{t('practicePlans.fromTeam', { team: entry.teamName })}</Text>
          ) : null}
          <SubmitButton
            label={t('practicePlans.copy')}
            tone="secondary"
            disabled={atLimit}
            loadedText={t('practicePlans.copied')}
            onPress={async () => {
              await copy.mutateAsync(entry.entryId);
              return true;
            }}
            message={(err) => t(errorMessageKey(err, 'errors.common.saveFailed', PRACTICE_PLAN_ERRORS))}
          />
        </View>
      ))}
    </View>
  );
};

/**
 * The read or edit sheet for one plan.
 *
 * Members see the text and file; a coach with the grant changes or deletes
 * the plan, its file, and shares it with the club.
 */
const PlanSheet = ({
  teamId,
  editing,
  plans,
  canManage,
  orgId,
  onClose,
}: {
  teamId: string;
  editing: Editing;
  plans: readonly PracticePlan[];
  canManage: boolean;
  orgId: string | undefined;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const queryClient = useQueryClient();
  // Read the plan from the list, so a new file shows as soon as the list refetches.
  const existing = editing !== undefined && editing !== 'new' ? plans.find((plan) => plan.planId === editing.planId) : undefined;
  const create = useMutation(createPracticePlanMutation(api, queryClient, teamId));
  const update = useMutation(updatePracticePlanMutation(api, queryClient, teamId, existing?.planId ?? ''));
  const remove = useMutation(deletePracticePlanMutation(api, queryClient, teamId));
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('');
  const [notes, setNotes] = useState('');
  const [link, setLink] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (editing === undefined) return;
    setTitle(existing?.title ?? '');
    setMinutes(existing?.durationMinutes !== undefined ? String(existing.durationMinutes) : '');
    setNotes(existing?.notes ?? '');
    setLink(existing?.link ?? '');
    setConfirmingDelete(false);
    setError(undefined);
  }, [editing]);

  const errorText = (err: unknown): string =>
    t(errorMessageKey(err, 'errors.common.saveFailed', PRACTICE_PLAN_ERRORS));

  const parsedMinutes = minutes.trim().length === 0 ? undefined : Number.parseInt(minutes, 10);

  const save = async (): Promise<boolean> => {
    if (title.trim().length === 0) throw new Error('invalid_body');
    // A typed word must not quietly clear the length, so it fails here instead.
    if (parsedMinutes !== undefined && Number.isNaN(parsedMinutes)) throw new Error('invalid_body');
    const fields = {
      title: title.trim(),
      durationMinutes: parsedMinutes,
      notes: notes.trim(),
      link: link.trim(),
    };
    if (existing === undefined) {
      await create.mutateAsync({
        title: fields.title,
        ...(fields.durationMinutes !== undefined ? { durationMinutes: fields.durationMinutes } : {}),
        ...(fields.notes.length > 0 ? { notes: fields.notes } : {}),
        ...(fields.link.length > 0 ? { link: fields.link } : {}),
      });
    } else {
      await update.mutateAsync({
        title: fields.title,
        durationMinutes: fields.durationMinutes ?? null,
        notes: fields.notes.length > 0 ? fields.notes : null,
        link: fields.link.length > 0 ? fields.link : null,
      });
    }
    onClose();
    return true;
  };

  // Alert has no buttons on the website, so deleting asks with a second tap instead.
  const deletePlan = (): void => {
    if (existing === undefined) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setError(undefined);
    remove.mutate(existing.planId, { onSuccess: onClose, onError: (err) => setError(errorText(err)) });
  };

  return (
    <Sheet
      visible={editing !== undefined}
      title={existing === undefined ? t('practicePlans.new') : existing.title}
      closeLabel={t('common.cancel')}
      onClose={onClose}
    >
      {canManage ? (
        <>
          <Field label={t('practicePlans.titleField')} value={title} onChangeText={setTitle} />
          <Field label={t('practicePlans.minutesField')} value={minutes} onChangeText={setMinutes} />
          <Field label={t('practicePlans.notesField')} value={notes} onChangeText={setNotes} multiline />
          <Field label={t('practicePlans.linkField')} value={link} onChangeText={setLink} placeholder="https://" />
          <SubmitButton
            label={existing === undefined ? t('common.create') : t('common.save')}
            onPress={save}
            loadedText=""
            message={errorText}
          />
          {existing !== undefined ? (
            <>
              <FileControls teamId={teamId} plan={existing} />
              {orgId !== undefined ? <ShareButton orgId={orgId} teamId={teamId} planId={existing.planId} /> : null}
              <View className="mt-3">
                <ErrorText message={error} />
                <Button
                  label={confirmingDelete ? t('practicePlans.deleteConfirm') : t('practicePlans.delete')}
                  tone="secondary"
                  onPress={deletePlan}
                />
              </View>
            </>
          ) : (
            <Text className="mt-2 text-sm text-muted">{t('practicePlans.fileAfterSave')}</Text>
          )}
        </>
      ) : existing !== undefined ? (
        <PracticePlanBody teamId={teamId} plan={existing} />
      ) : null}
    </Sheet>
  );
};

/** Attach, replace, open, or remove the plan's one file. */
const FileControls = ({ teamId, plan }: { teamId: string; plan: PracticePlan }) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const queryClient = useQueryClient();
  const detach = useMutation(detachPracticeFileMutation(api, queryClient, teamId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const attach = async (source: PracticeFileSource): Promise<void> => {
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const result = await pickAndUploadPracticeFile(api, teamId, plan.planId, source);
      if (result !== undefined && 'error' in result) setError(t(PRACTICE_FILE_ERRORS[result.error]));
      else if (result !== undefined) await refreshPracticePlans(queryClient, teamId);
    } finally {
      setBusy(false);
    }
  };

  const replacing = plan.attachment !== undefined;

  return (
    <View className="mt-4 rounded-xl border border-line bg-raised p-3">
      <Text className="mb-2 font-semibold text-ink">{t('practicePlans.file')}</Text>
      {plan.attachment !== undefined ? <PracticeFileButton teamId={teamId} attachment={plan.attachment} /> : null}
      <ErrorText message={error} />
      {busy ? (
        <Button label={t('practicePlans.uploading')} tone="secondary" onPress={() => undefined} />
      ) : Platform.OS === 'web' ? (
        <Button
          label={replacing ? t('practicePlans.replace') : t('practicePlans.attach')}
          tone="secondary"
          onPress={() => void attach('document')}
        />
      ) : (
        <View className="flex-row">
          <View className="mr-2 flex-1">
            <Button
              label={replacing ? t('practicePlans.replaceWithFile') : t('practicePlans.attachFile')}
              tone="secondary"
              onPress={() => void attach('document')}
            />
          </View>
          <View className="flex-1">
            <Button
              label={replacing ? t('practicePlans.replaceWithPhoto') : t('practicePlans.attachPhoto')}
              tone="secondary"
              onPress={() => void attach('photo')}
            />
          </View>
        </View>
      )}
      {plan.attachment !== undefined ? (
        <View className="mt-2">
          <Button
            label={t('practicePlans.removeFile')}
            tone="secondary"
            onPress={() =>
              detach.mutate(plan.planId, {
                onError: (err) => setError(t(errorMessageKey(err, 'errors.common.saveFailed', PRACTICE_PLAN_ERRORS))),
              })
            }
          />
        </View>
      ) : null}
      <Text className="mt-2 text-sm text-muted">{t('practicePlans.fileHint')}</Text>
    </View>
  );
};

/** Publishes a copy of the plan to the club's library. */
const ShareButton = ({ orgId, teamId, planId }: { orgId: string; teamId: string; planId: string }) => {
  const { t } = useTranslation();
  const { api } = useApp();
  const queryClient = useQueryClient();
  const publish = useMutation(publishPracticePlanMutation(api, queryClient, orgId));
  return (
    <View className="mt-3">
      <SubmitButton
        label={t('practicePlans.share')}
        tone="secondary"
        loadedText={t('practicePlans.shared')}
        onPress={async () => {
          await publish.mutateAsync({ teamId, planId });
          return true;
        }}
        message={(err) => t(errorMessageKey(err, 'errors.common.saveFailed', PRACTICE_PLAN_ERRORS))}
      />
      <Text className="mt-1 text-sm text-muted">{t('practicePlans.shareHint')}</Text>
    </View>
  );
};
