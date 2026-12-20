import { createMockGoogleApi } from './mock';
import { createGoogleApi } from './real';
import type { GoogleApi } from './types';

export type { GoogleApi, GoogleClient } from './types';
export { GoogleApiError } from './types';

/** Tests and development can use the mock (`GOOGLE_OAUTH_MOCK=1`); production always talks to Google. */
export const googleMockEnabled = (): boolean =>
  process.env.GOOGLE_OAUTH_MOCK === '1' && process.env.NODE_ENV !== 'production';

export const getGoogleApi = (): GoogleApi =>
  googleMockEnabled() ? createMockGoogleApi() : createGoogleApi();
