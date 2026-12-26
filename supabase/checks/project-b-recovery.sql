-- Run only in the Project B SQL editor (xqdnmvnzrgawadooshhl).
-- Returns metadata and checksums only. No SQL bodies or application rows.
WITH expected(name, expected_version) AS (
  VALUES ('mentora_staging_baseline', '20261225103108'),
         ('mentora_staging_portal_contract', '20261225103129'),
         ('mentora_staging_upload_limit', '20261225103252'),
         ('mentora_staging_column_grants', '20261225103424')
), matches AS (
  SELECT e.name, e.expected_version, count(h.name) AS copies,
         min(h.version::text) AS actual_version,
         (jsonb_agg(to_jsonb(h)->'statements')->0) AS body
  FROM expected e
  LEFT JOIN supabase_migrations.schema_migrations h ON h.name = e.name
  GROUP BY e.name, e.expected_version
), inspected AS (
  SELECT m.*, s.statement_count, s.sql_bytes
  FROM matches m
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE jsonb_typeof(value) = 'string'
                                  AND value #>> '{}' !~ '^[[:space:]]*$') AS statement_count,
           coalesce(sum(octet_length(value #>> '{}')),0) AS sql_bytes
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(body) = 'array'
                                  THEN body ELSE '[]'::jsonb END)
  ) s
)
SELECT name, actual_version AS version,
       CASE WHEN copies = 0 THEN 'missing'
            WHEN copies > 1 THEN 'duplicate'
            WHEN actual_version IS DISTINCT FROM expected_version THEN 'version mismatch'
            WHEN statement_count = 0 THEN 'no SQL'
            WHEN statement_count <> jsonb_array_length(body) THEN 'check entries'
            ELSE 'SQL present' END AS status,
       statement_count, sql_bytes,
       CASE WHEN copies = 1 AND statement_count > 0
            THEN encode(sha256(convert_to(body::text, 'UTF8')), 'hex') END AS statements_sha256
FROM inspected ORDER BY expected_version;
