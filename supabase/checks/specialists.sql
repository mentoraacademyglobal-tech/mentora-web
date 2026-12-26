-- Metadata only. Inspect policy coverage alongside Manager's permissions.ts.
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies WHERE schemaname='public' AND tablename IN
 ('memberships','classes','mm_exams','mm_invoices','recordings','mm_products','mm_resources','profiles')
ORDER BY tablename, policyname;
