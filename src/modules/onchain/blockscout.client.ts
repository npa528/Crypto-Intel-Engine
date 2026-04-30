import { BLOCKSCOUT_BASE_URLS } from "./chains.js";
import type { SupportedChain } from "./chains.js";
import type { BlockscoutTransactionsResponse } from "./onchain.types.js";

export class BlockscoutClient {
  async getAddressTransactions(
    chain: SupportedChain,
    address: string,
  ): Promise<BlockscoutTransactionsResponse> {
    const baseUrl = BLOCKSCOUT_BASE_URLS[chain];

    const url = new URL(`${baseUrl}/addresses/${address}/transactions`);

    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(
        `Blockscout request failed: ${response.status} ${await response.text()}`,
      );
    }

    return response.json() as Promise<BlockscoutTransactionsResponse>;
  }
}
