export const accountKey = ['account'] as const;
export const sessionKey = [...accountKey, 'session'] as const;
export const profileKey = [...accountKey, 'profile'] as const;
export const profileGenerationKey = [...accountKey, 'profile-generation'] as const;
export const platformSessionKey = [...accountKey, 'platform', 'session'] as const;
export const platformAccessKey = [...accountKey, 'platform', 'access'] as const;
