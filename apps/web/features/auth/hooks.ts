'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountKey, platformAccessKey, platformSessionKey, profileGenerationKey, profileKey, sessionKey } from '../../lib/query-keys';
import { getSession, signOut } from './api';

export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: ({ signal }) => getSession(signal) });
}

export function useSignOut() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: signOut,
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: accountKey });
      client.setQueryData(sessionKey, null);
      client.setQueryData(platformSessionKey, null);
      client.setQueryData(profileKey, null);
      client.removeQueries({ queryKey: profileGenerationKey });
      client.removeQueries({ queryKey: platformAccessKey });
    },
  });
}
