-- Witness for the 90-day deletion promise.
delete from public.reports
 where created_at < now() - interval '90 days';
