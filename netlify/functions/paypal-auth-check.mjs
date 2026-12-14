import { paymentEnvironment, paypalAccessToken, response, staff, db } from '../lib/paypal.mjs';

export default async function handler(request) {
  if (!['GET','POST'].includes(request.method)) return response(405, { error: 'GET or POST required.' });
  try { await staff(request); }
  catch (error) { return response([401,403].includes(error.status) ? error.status : 503, { error: 'Staff authorization required.' }); }
  const environment = process.env.PAYPAL_ENV || 'sandbox';
  const status = { environment: ['sandbox','live'].includes(environment) ? environment : 'invalid', client_id_configured: !!process.env.PAYPAL_CLIENT_ID, client_secret_configured: !!process.env.PAYPAL_CLIENT_SECRET, webhook_configured: !!process.env.PAYPAL_WEBHOOK_ID, live_enabled: environment === 'live' && process.env.PAYPAL_ENABLE_LIVE === 'true', database_ready: false, authenticated: null };
  const tables = {paypal_checkouts:'id', paypal_refunds:'id', paypal_webhook_events:'event_id', paypal_pack_transfers:'id', paypal_pack_transfer_lines:'id'};
  status.database_checks = Object.fromEntries(await Promise.all(Object.entries(tables).map(async ([table, column]) => {
    try {
      await db(`/rest/v1/${table}?select=${column}&limit=1`);
      return [table, true];
    } catch { return [table, false]; }
  })));
  status.database_ready = Object.values(status.database_checks).every(Boolean);
  if (request.method === 'POST') {
    try {
      if (paymentEnvironment() !== 'sandbox') return response(403, {...status, error:'Sandbox only.'});
      await paypalAccessToken();
      status.authenticated = true;
    } catch { return response(503, {...status, authenticated:false, error:'Sandbox authentication failed. Check Netlify credentials.'}); }
  }
  return response(200,status);
}
