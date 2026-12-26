-- Run only in the Project B SQL editor (xqdnmvnzrgawadooshhl).
-- Returns four status rows without reading migration bodies or application data.
WITH expected(name) AS (
  VALUES ('mentora_staging_baseline'),
         ('mentora_staging_portal_contract'),
         ('mentora_staging_upload_limit'),
         ('mentora_staging_column_grants')
)
SELECT expected.name,
       CASE WHEN count(history.name) = 0 THEN 'missing'
            WHEN count(history.name) > 1 THEN 'duplicate'
            WHEN min(nullif(trim(history.version), '')) IS NULL THEN 'missing version'
            ELSE 'recorded' END AS status,
       string_agg(history.version, ', ' ORDER BY history.version) AS versions
FROM expected
LEFT JOIN supabase_migrations.schema_migrations AS history ON history.name = expected.name
GROUP BY expected.name
ORDER BY expected.name;
