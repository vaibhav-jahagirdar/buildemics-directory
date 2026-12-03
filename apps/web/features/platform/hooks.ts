'use client';

import { useQuery } from '@tanstack/react-query';
import { platformAccessKey, platformSessionKey } from '../../lib/query-keys';
import { getPlatformAccess, getPlatformSession } from './api';

export function usePlatformSession() {
  return useQuery({ queryKey: platformSessionKey, queryFn: ({ signal }) => getPlatformSession(signal) });
}

export function usePlatformAccess(enabled: boolean) {
  return useQuery({ queryKey: platformAccessKey, queryFn: ({ signal }) => getPlatformAccess(signal), enabled });
}
