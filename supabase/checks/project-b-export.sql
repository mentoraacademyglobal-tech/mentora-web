-- Project B only (xqdnmvnzrgawadooshhl). Export results as a private CSV.
-- Hex preserves UTF-8 and line endings. It does not encrypt the SQL.
WITH expected(name, version) AS (
  VALUES ('mentora_staging_baseline', '20261225103108'),
         ('mentora_staging_portal_contract', '20261225103129'),
         ('mentora_staging_upload_limit', '20261225103252'),
         ('mentora_staging_column_grants', '20261225103424')
), source AS MATERIALIZED (
  SELECT e.version, e.name, to_jsonb(h)->'statements' AS body
  FROM expected e
  JOIN supabase_migrations.schema_migrations h ON h.name=e.name AND h.version=e.version
), payload AS MATERIALIZED (
  SELECT version, name, convert_to(body::text, 'UTF8') AS bytes
  FROM source
  WHERE jsonb_typeof(body)='array' AND jsonb_typeof(body->0)='string'
    AND jsonb_array_length(body)=1
)
SELECT version, name, n AS part, (length(bytes)+4095)/4096 AS parts,
       encode(substring(bytes FROM (n-1)*4096+1 FOR 4096), 'hex') AS payload_hex
FROM payload
CROSS JOIN LATERAL generate_series(1, (length(bytes)+4095)/4096) AS n
WHERE (SELECT count(*) FROM source)=4
  AND (SELECT count(DISTINCT version) FROM payload)=4
ORDER BY version, part;
