/**
 * Guardian links: the caller's guardians, children, and pending invites.
 */

import { mutationOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import type { ApiClient } from '../api';
import { queryKeys } from './keys';

export const familyQuery = (api: Pick<ApiClient, 'getFamily'>) =>
  queryOptions({ queryKey: queryKeys.family, queryFn: () => api.getFamily() });

/** Children's teams the caller is not on, merged into the schedule. */
export const familyTeamsQuery = (api: Pick<ApiClient, 'listFamilyTeams'>) =>
  queryOptions({ queryKey: queryKeys.familyTeams, queryFn: () => api.listFamilyTeams() });

/** A link change also changes whose emergency info the caller keeps. */
const refreshFamily = async (queryClient: QueryClient): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.family }),
    queryClient.invalidateQueries({ queryKey: queryKeys.medical }),
    queryClient.invalidateQueries({ queryKey: queryKeys.familyTeams }),
  ]);
};

export const inviteGuardianMutation = (api: Pick<ApiClient, 'inviteGuardian'>, queryClient: QueryClient) =>
  mutationOptions({
    mutationFn: (email: string) => api.inviteGuardian(email),
    onSuccess: () => refreshFamily(queryClient),
  });

export const acceptGuardianInviteMutation = (
  api: Pick<ApiClient, 'acceptGuardianInvite'>,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: (inviteId: string) => api.acceptGuardianInvite(inviteId),
    onSuccess: () => refreshFamily(queryClient),
  });

export const cancelGuardianInviteMutation = (
  api: Pick<ApiClient, 'cancelGuardianInvite'>,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: (inviteId: string) => api.cancelGuardianInvite(inviteId),
    onSuccess: () => refreshFamily(queryClient),
  });

export const removeGuardianLinkMutation = (
  api: Pick<ApiClient, 'removeGuardianLink'>,
  queryClient: QueryClient,
) =>
  mutationOptions({
    mutationFn: (otherUserId: string) => api.removeGuardianLink(otherUserId),
    onSuccess: () => refreshFamily(queryClient),
  });
