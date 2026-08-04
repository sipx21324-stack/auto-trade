export const MexcConfig = {
  spotBaseUrl:
    process.env.MEXC_SPOT_API_BASE?.replace(/\/$/, '') ||
    'https://api.mexc.com',
  futuresBaseUrl:
    process.env.MEXC_FUTURES_API_BASE?.replace(/\/$/, '') ||
    'https://contract.mexc.com',
};
