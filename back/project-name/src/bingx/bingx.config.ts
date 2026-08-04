export const BingxConfig = {
  restBaseUrl:
    process.env.BINGX_API_BASE?.replace(/\/$/, '') ||
    'https://open-api.bingx.com',
};
