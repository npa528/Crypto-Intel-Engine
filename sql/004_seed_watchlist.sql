INSERT INTO watched_addresses (chain, address, label, category)
VALUES
  (
    'ethereum',
    '0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae',
    'Ethereum Foundation',
    'known_entity'
  )
ON CONFLICT DO NOTHING;