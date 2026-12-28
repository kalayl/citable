import {ident,lit,type Baseline} from './tracking-activation-native';
/** Generates SQL for exact-byte review, never executes CREATE ROLE or prints a
 * password. Parent creates a new NOINHERIT scoped LOGIN with a fresh private
 * credential via its native operator channel, preserving working owner login.
 * PUBLIC privileges are shared state: explicitly review captured prior ACLs.
 * Role SQL applies only in the held upgrade transaction, rollback on failure.
 */
export function scopedRolePlan(b:Baseline,appRole:string){if(!/^citable_tracking_app_[a-z0-9_]+$/.test(appRole))throw new Error('New scoped app role required');const role=ident(appRole),db=ident(b.identity.database);const mutable=b.tables.filter(t=>t.schema==='public'&&t.name!=='audit_snapshots');
 return `-- REVIEW ONLY. Role must already exist NOINHERIT, no memberships, no ownership.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, ${role};
REVOKE CREATE, TEMPORARY ON DATABASE ${db} FROM ${role};
GRANT CONNECT ON DATABASE ${db} TO ${role};
GRANT USAGE ON SCHEMA public, citable_ops TO ${role};
REVOKE ALL ON ALL TABLES IN SCHEMA public, citable_ops FROM ${role};
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public, citable_ops FROM ${role};
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public, citable_ops FROM ${role};
GRANT SELECT,INSERT,UPDATE,DELETE ON ${mutable.map(t=>ident(t.schema)+'.'+ident(t.name)).join(',')} TO ${role};
GRANT SELECT,INSERT ON public.audit_snapshots,public.audit_validation_records TO ${role};
-- Invoker SELECT FOR UPDATE needs a column UPDATE grant. Immutable BEFORE
-- UPDATE trigger still rejects every UPDATE, including this identity column.
GRANT UPDATE(id) ON public.audit_validation_records TO ${role};
GRANT SELECT ON public.audit_tracking_schema TO ${role};
GRANT SELECT ON citable_ops.migration_ledger,public.audit_native_upgrade_ledger TO ${role};
-- PUBLIC grants must not restore forbidden effective privileges.
REVOKE ALL ON public.audit_snapshots,public.audit_validation_records,public.audit_tracking_schema,public.audit_native_upgrade_ledger,citable_ops.migration_ledger FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_native_finish(text,text,text,text,jsonb,jsonb),public.cleanup_rate_limits(bigint) TO ${role};
-- Privileged owner stays unchanged. Ordinary app cannot erase evidence.
-- No RLS added with a spoofable owner GUC. Authenticated route owner filters
-- remain the tenant boundary; shared app role is not per-tenant DB isolation.
DO $role$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=${lit(appRole)} AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolinherit) OR EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname=${lit(appRole)}) THEN RAISE EXCEPTION 'scoped role not safe'; END IF; END $role$;
`;
}
