import { checkoutBy, verifyReturnToken, paypal, db, response, uuid } from '../lib/paypal.mjs';
export default async request => {
  if(request.method !== 'POST') return response(405,{error:'Method not allowed.'});
  try {
    const body=await request.json();
    if(!uuid(body.checkout_id)) return response(400,{error:'Checkout ID is required.'});
    const row=await checkoutBy('id',body.checkout_id);
    verifyReturnToken(row,body.state);
    if(row.status!=='created' || !row.paypal_order_id) return response(200,{status:row.status});
    const order=await paypal('/v2/checkout/orders/'+encodeURIComponent(row.paypal_order_id));
    if(order.id!==row.paypal_order_id || order.purchase_units?.length!==1 || order.purchase_units[0].custom_id!==row.id) return response(409,{error:'Order mismatch.'});
    if(!['CREATED','SAVED','PAYER_ACTION_REQUIRED'].includes(order.status) || order.purchase_units[0].payments?.captures?.length) return response(409,{error:'Payment requires verification; cancellation was not recorded.'});
    const rows=await db('/rest/v1/paypal_checkouts?id=eq.'+row.id+'&status=eq.created&capture_id=is.null',{method:'PATCH',body:{status:'cancelled'}});
    return response(200,{status:rows?.[0]?.status || 'unchanged'});
  }catch(error){return response(error.status||500,{error:'Unable to record cancellation.'});}
};
