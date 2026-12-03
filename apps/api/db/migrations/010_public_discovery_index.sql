CREATE INDEX user_profiles_public_discovery_slug ON user_profiles (slug COLLATE "C")
  WHERE directory_consent AND published_at IS NOT NULL;
