import {returnWebpayTest, resultPage} from '../server/webpay-test-handler.mjs';
import {testConfig, verifyTestState} from '../server/webpay-integration.mjs';
import {STORE_URL} from '../admin-src/src/config.js';

export async function handleWebpayReturn(request, options = {}) {
  const url = new URL(request.url);
  // Webpay can return from an expired form with an empty GET. The merchant's
  // signed state remains in the registered return URL and identifies the test.
  const emptyReturn = request.method === 'GET' && url.origin === STORE_URL
    && url.searchParams.size === 1 && url.searchParams.has('state');
  if (emptyReturn) {
    try {
      const config = testConfig(options.env || process.env);
      const identity = verifyTestState(config, url.searchParams.get('state'));
      return resultPage({outcome: 'expired', identity});
    } catch {
      // Preserve the original error handling for an invalid or expired state.
    }
  }
  return returnWebpayTest(request, options);
}
export default {fetch: request => handleWebpayReturn(request)};
