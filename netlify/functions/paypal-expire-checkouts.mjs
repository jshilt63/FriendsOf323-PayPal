import { db, paymentEnvironment, response } from '../lib/paypal.mjs';

export const config = { schedule: '*/15 * * * *' };

export default async () => {
  try {
    const environment = paymentEnvironment();
    const cutoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    const rows = await db(`/rest/v1/paypal_checkouts?environment=eq.${environment}&status=eq.created&capture_id=is.null&created_at=lt.${encodeURIComponent(cutoff)}`, {
      method: 'PATCH', body: {status: 'expired'}
    });
    return response(200, {expired: rows?.length || 0});
  } catch (error) {
    return response(500, {error: 'Checkout expiration failed.'});
  }
};
