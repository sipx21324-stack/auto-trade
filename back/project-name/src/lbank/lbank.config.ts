export const LBankConfig = {
  restBaseUrl: "https://api.lbkex.com",
  /** Official + mirrors — rotate on hung CONNECTING / failed handshake. */
  wsUrls: [
    "wss://api.lbkex.com/ws/V2/",
    "wss://www.lbkex.net/ws/V2/",
    "wss://api.lbank.info/ws/V2/",
  ],
  /** @deprecated prefer wsUrls; kept for any external references */
  wsUrl: "wss://api.lbkex.com/ws/V2/",
  apiKey: process.env.LBANK_API_KEY ?? "",
  secretKey: process.env.LBANK_SECRET_KEY ?? "",
  apiName: process.env.LBANK_API_NAME ?? "o2main",
  tradingEnabled: process.env.LBANK_TRADING_ENABLED === "true",
};
