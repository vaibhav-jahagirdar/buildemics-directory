CREATE FUNCTION protect_platform_owner_membership() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  changes_owner boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    changes_owner := OLD.role = 'owner';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    changes_owner := changes_owner OR NEW.role = 'owner';
  END IF;

  IF changes_owner AND NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
    RAISE EXCEPTION 'Platform owner memberships require a database administrator'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_platform_owner_membership
BEFORE INSERT OR UPDATE OR DELETE ON platform_memberships
FOR EACH ROW EXECUTE FUNCTION protect_platform_owner_membership();
