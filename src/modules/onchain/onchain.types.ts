export interface WatchedAddress {
  id: string;
  chain: string;
  address: string;
  label: string | null;
  category: string | null;
  last_seen_tx_hash: string | null;
}

export interface BlockscoutAddressRef {
  hash: string;
  name?: string | null;
  is_contract?: boolean;
}

export interface BlockscoutTransaction {
  hash: string;
  block_number: number;
  timestamp: string;
  from?: BlockscoutAddressRef;
  to?: BlockscoutAddressRef | null;
  value?: string;
}

export interface BlockscoutTransactionsResponse {
  items: BlockscoutTransaction[];
  next_page_params?: Record<string, unknown> | null;
}
