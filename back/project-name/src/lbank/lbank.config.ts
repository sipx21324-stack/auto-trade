export const LBankConfig = {
  restBaseUrl: "https://api.lbkex.com",
  wsUrl: "wss://www.lbkex.net/ws/V2/",
  apiKey: process.env.LBANK_API_KEY ?? "",
  secretKey: process.env.LBANK_SECRET_KEY ?? "",
  apiName: process.env.LBANK_API_NAME ?? "o2main",
  tradingEnabled: process.env.LBANK_TRADING_ENABLED === "true",
};
