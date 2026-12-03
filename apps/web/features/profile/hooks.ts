'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProfileEditorState, Publication } from '@buildemics/contracts/profile';
import { profileKey } from '../../lib/query-keys';
import { getProfileEditor, publishProfile, saveProfileDraft, updateProfileConsent } from './api';

export function useProfileEditor() {
  return useQuery({
    queryKey: profileKey,
    queryFn: ({ signal }) => getProfileEditor(signal),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useProfileMutations() {
  const client = useQueryClient();
  const cancelProfileRequest = () => client.cancelQueries({ queryKey: profileKey });

  function updatePublication(publication: Publication) {
    client.setQueryData<ProfileEditorState>(profileKey, (current) => current && {
      ...current,
      publication,
      preview: current.preview && {
        ...current.preview, slug: publication.slug, isBuildemicsResearcher: publication.isBuildemicsResearcher,
      },
    });
  }

  const saveDraft = useMutation({
    mutationFn: saveProfileDraft,
    onMutate: cancelProfileRequest,
    onSuccess: (state) => { client.setQueryData(profileKey, state); },
  });
  const updateConsent = useMutation({
    mutationFn: updateProfileConsent,
    onMutate: cancelProfileRequest,
    onSuccess: updatePublication,
  });
  const publish = useMutation({
    mutationFn: publishProfile,
    onMutate: cancelProfileRequest,
    onSuccess: updatePublication,
  });

  return { saveDraft, updateConsent, publish };
}
