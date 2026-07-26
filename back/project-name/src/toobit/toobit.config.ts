/**
 * Read env at access time (not import time).
 * Nest ConfigModule loads `.env` after modules are imported, so static
 * `process.env.X ?? ''` at module load would stay empty forever.
 */
export const ToobitConfig = {
  get restBaseUrl() {
    return process.env.TOOBIT_API_BASE?.trim() || 'https://api.toobit.com';
  },
  get apiKey() {
    return process.env.TOOBIT_API_KEY?.trim() || '';
  },
  get secretKey() {
    return process.env.TOOBIT_SECRET_KEY?.trim() || '';
  },
  get apiName() {
    return process.env.TOOBIT_API_NAME?.trim() || 'newToobit';
  },
  get recvWindow() {
    return Number(process.env.TOOBIT_RECV_WINDOW ?? '5000') || 5000;
  },
  /** Parent user id for MAIN ↔ FUTURES transfers (optional if discoverable). */
  get uid() {
    const raw = process.env.TOOBIT_UID?.trim();
    return raw ? Number(raw) : null;
  },
};
