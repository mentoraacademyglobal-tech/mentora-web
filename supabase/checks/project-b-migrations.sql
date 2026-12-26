-- Run only in the Project B SQL editor (xqdnmvnzrgawadooshhl).
-- Returns four status rows without reading migration bodies or application data.
WITH expected(name, expected_version) AS (
  VALUES ('mentora_staging_baseline', '20261225103108'),
         ('mentora_staging_portal_contract', '20261225103129'),
         ('mentora_staging_upload_limit', '20261225103252'),
         ('mentora_staging_column_grants', '20261225103424')
)
SELECT expected.name,
       CASE WHEN count(history.name) = 0 THEN 'missing'
            WHEN count(history.name) > 1 THEN 'duplicate'
            WHEN min(nullif(trim(history.version), '')) IS NULL THEN 'missing version'
            WHEN min(history.version) <> expected.expected_version THEN 'version mismatch'
            ELSE 'recorded' END AS status,
       string_agg(history.version, ', ' ORDER BY history.version) AS versions
FROM expected
LEFT JOIN supabase_migrations.schema_migrations AS history ON history.name = expected.name
GROUP BY expected.name, expected.expected_version
ORDER BY expected.name;
