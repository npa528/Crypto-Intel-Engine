INSERT INTO sources (kind, external_key, poll_mode)
VALUES
  ('reddit_subreddit', 'CryptoCurrency', 'new'),
  ('reddit_subreddit', 'ethfinance', 'new'),
  ('reddit_subreddit', 'ethereum', 'new'),
  ('reddit_subreddit', 'Bitcoin', 'new'),
  ('reddit_subreddit', 'CryptoScams', 'new')
ON CONFLICT DO NOTHING;