SELECT
  chain,
  address,
  score,
  status,
  reason,
  created_at
FROM candidate_addresses
ORDER BY score DESC, created_at DESC
LIMIT 20;