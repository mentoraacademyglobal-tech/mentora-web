-- Metadata only. Inspect policy coverage alongside Manager's permissions.ts.
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies WHERE schemaname='public' AND tablename IN
 ('memberships','courses','exams','invoices','recordings','products','resources','students')
ORDER BY tablename, policyname;
