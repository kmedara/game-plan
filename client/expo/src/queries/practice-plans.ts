/**
 * Practice plan queries and the writes that update them: team plans, the plan
 * on one event occurrence, and the organization's shared library.
 *
 * Plans are a team document, so every write refetches the team's list. Nothing
 * is kept on the device: the server decides what a member may read or write.
 */

import { mutationOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import type {
  CreatePracticePlanBody,
  PublishPracticePlanBody,
  PutPracticePlanLinkBody,
  UpdatePracticePlanBody,
} from '@gameplan/types';
import type { ApiClient } from '../api';
import { queryKeys } from './keys';

export const practicePlansQuery = (api: Pick<ApiClient, 'listPracticePlans'>, teamId: string) =>
  queryOptions({ queryKey: queryKeys.practicePlans(teamId), queryFn: () => api.listPracticePlans(teamId) });

export const practicePlanLinkQuery = (
  api: Pick<ApiClient, 'getPracticePlanLink'>,
  teamId: string,
  eventId: string,
  occurrenceStartsAt: string,
) =>
  queryOptions({
    queryKey: queryKeys.practicePlanLink(teamId, eventId, occurrenceStartsAt),
    queryFn: () => api.getPracticePlanLink(teamId, { eventId, occurrenceStartsAt }),
  });

export const practiceLibraryQuery = (api: Pick<ApiClient, 'listTeamPracticeLibrary'>, teamId: string) =>
  queryOptions({ queryKey: queryKeys.practiceLibrary(teamId), queryFn: () => api.listTeamPracticeLibrary(teamId) });

export const orgPracticeLibraryQuery = (api: Pick<ApiClient, 'listOrgPracticeLibrary'>, orgId: string) =>
  queryOptions({ queryKey: queryKeys.orgPracticeLibrary(orgId), queryFn: () => api.listOrgPracticeLibrary(orgId) });

/**
 * Refetches a team's practice plans after a write, and the occurrences that
 * show them, since a renamed or deleted plan changes those too.
 *
 * @param queryClient - The app client.
 * @param teamId - The team.
 * @returns When the refetch settles.
 */
export const refreshPracticePlans = (queryClient: QueryClient, teamId: string): Promise<unknown> =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.practicePlans(teamId) }),
    queryClient.invalidateQueries({ queryKey: ['practicePlanLink', teamId] }),
  ]);

export const createPracticePlanMutation = (
  api: Pick<ApiClient, 'createPracticePlan'>,
  queryClient: QueryClient,
  teamId: string,
) =>
  mutationOptions({
    mutationFn: (body: CreatePracticePlanBody) => api.createPracticePlan(teamId, body),
    onSuccess: () => refreshPracticePlans(queryClient, teamId),
  });

export const updatePracticePlanMutation = (
  api: Pick<ApiClient, 'updatePracticePlan'>,
  queryClient: QueryClient,
  teamId: string,
  planId: string,
) =>
  mutationOptions({
    mutationFn: (body: UpdatePracticePlanBody) => api.updatePracticePlan(teamId, planId, body),
    onSuccess: () => refreshPracticePlans(queryClient, teamId),
  });

export const deletePracticePlanMutation = (
  api: Pick<ApiClient, 'deletePracticePlan'>,
  queryClient: QueryClient,
  teamId: string,
) =>
  mutationOptions({
    mutationFn: (planId: string) => api.deletePracticePlan(teamId, planId),
    onSuccess: () => refreshPracticePlans(queryClient, teamId),
  });

export const detachPracticeFileMutation = (
  api: Pick<ApiClient, 'detachPracticeFile'>,
  queryClient: QueryClient,
  teamId: string,
) =>
  mutationOptions({
    mutationFn: (planId: string) => api.detachPracticeFile(teamId, planId),
    onSuccess: () => refreshPracticePlans(queryClient, teamId),
  });

export const putPracticePlanLinkMutation = (
  api: Pick<ApiClient, 'putPracticePlanLink'>,
  queryClient: QueryClient,
  teamId: string,
) =>
  mutationOptions({
    mutationFn: (body: PutPracticePlanLinkBody) => api.putPracticePlanLink(teamId, body),
    onSuccess: (link) =>
      queryClient.setQueryData(queryKeys.practicePlanLink(teamId, link.eventId, link.occurrenceStartsAt), link),
  });

export const copyPracticePlanMutation = (
  api: Pick<ApiClient, 'copyPracticePlan'>,
  queryClient: QueryClient,
  teamId: string,
) =>
  mutationOptions({
    mutationFn: (entryId: string) => api.copyPracticePlan(teamId, { entryId }),
    onSuccess: () => refreshPracticePlans(queryClient, teamId),
  });

export const publishPracticePlanMutation = (
  api: Pick<ApiClient, 'publishPracticePlan'>,
  queryClient: QueryClient,
  orgId: string,
) =>
  mutationOptions({
    mutationFn: (body: PublishPracticePlanBody) => api.publishPracticePlan(orgId, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.orgPracticeLibrary(orgId) }),
        queryClient.invalidateQueries({ queryKey: ['practiceLibrary'] }),
      ]),
  });

export const removePracticeLibraryEntryMutation = (
  api: Pick<ApiClient, 'removePracticeLibraryEntry'>,
  queryClient: QueryClient,
  orgId: string,
) =>
  mutationOptions({
    mutationFn: (entryId: string) => api.removePracticeLibraryEntry(orgId, entryId),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.orgPracticeLibrary(orgId) }),
        queryClient.invalidateQueries({ queryKey: ['practiceLibrary'] }),
      ]),
  });
