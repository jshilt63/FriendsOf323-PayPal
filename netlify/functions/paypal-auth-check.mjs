import { paymentEnvironment, paypalAccessToken, response, staff } from '../lib/paypal.mjs';

export default async function handler(request) {
  if (request.method !== 'POST') return response(405, { error: 'POST required.' });
  try {
    await staff(request);
  } catch (error) {
    return response([401,403].includes(error.status) ? error.status : 503, { error: 'Staff authorization required.' });
  }
  try {
    if (paymentEnvironment() !== 'sandbox') return response(403, { error: 'Sandbox only.' });
    await paypalAccessToken();
    return response(200, { authenticated: true, environment: 'sandbox' });
  } catch {
    return response(503, { authenticated: false, error: 'Sandbox authentication failed. Check Netlify credentials.' });
  }
}
