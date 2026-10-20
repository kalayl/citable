import {sql} from 'drizzle-orm';
export const monitoringSchemaCheck=sql`SELECT
 to_regclass('public.monitoring_runs') IS NOT NULL AND to_regclass('public.monitoring_notification_outbox') IS NOT NULL AND to_regclass('public.monitoring_dispatch_budgets') IS NOT NULL AND to_regclass('public.monitoring_dispatch_receipts') IS NOT NULL AND to_regclass('public.monitoring_customer_feedback') IS NOT NULL AND to_regclass('public.monitoring_operation_receipts') IS NOT NULL AND to_regclass('public.monitoring_reconciliations') IS NOT NULL
 AND to_regprocedure('public.monitoring_enqueue(text,text,text,text,jsonb,jsonb,jsonb)') IS NOT NULL
 AND to_regprocedure('public.monitoring_claim(text,integer,integer)') IS NOT NULL
 AND to_regprocedure('public.monitoring_dispatch(text,text,text,bigint,integer,bigint)') IS NOT NULL
 AND to_regprocedure('public.monitoring_terminal(text,text,text)') IS NOT NULL
 AND (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal AND t.tgenabled IN ('O','A') AND (c.relname,t.tgname) IN (('monitoring_evidence','monitoring_evidence_immutable'),('monitoring_runs','monitoring_run_snapshot'),('monitoring_jobs','monitoring_job_snapshot'),('monitoring_jobs','monitoring_finalized_job'),('monitoring_experiments','monitoring_experiment_finalized')))=5 AS ready`;
