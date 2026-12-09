-- Keep the free plan small: pg_cron logs every run (~400 a day) and never cleans up.
-- Keep a week of history, enough to debug a failing job.
select cron.schedule(
  'purge-cron-history',
  '45 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
