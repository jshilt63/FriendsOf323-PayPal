import {staff,db,response,paymentEnvironment,uuid,cents} from '../lib/paypal.mjs';
export default async request=>{
 try{
  if(!['GET','POST'].includes(request.method))return response(405,{error:'Method not allowed.'});
  const user=await staff(request,request.method==='GET'?['coffee_bean','treasurer']:['coffee_bean']);
  const environment=paymentEnvironment();
  const body=request.method==='POST'?await request.json():{purchase_order_id:new URL(request.url).searchParams.get('id')};
  const id=body.purchase_order_id;
  if(!uuid(id))return response(400,{error:'Invalid purchase order.'});
  const rows=await db('/rest/v1/roaster_payments?purchase_order_id=eq.'+id);
  if(request.method==='GET')return response(200,{payment:rows[0]||null,environment});
  if(environment!=='live')return response(403,{error:'Recording real roaster payments is disabled in Sandbox.'});
  const order=(await db('/rest/v1/purchase_orders?id=eq.'+id+'&select=status'))[0];
  if(!order||!['submitted','partially_received','received'].includes(order.status))return response(409,{error:'Submit the purchase order first.'});
  if(rows.length)return response(409,{error:'Payment already recorded for this purchase order.'});
  const amount=cents(body.amount)/100;
  if(!amount||!['paypal_debit_card','other'].includes(body.payment_method)||!/^\d{4}-\d{2}-\d{2}$/.test(body.payment_date))return response(400,{error:'Enter a valid payment amount, method and date.'});
  const saved=await db('/rest/v1/roaster_payments',{method:'POST',body:{purchase_order_id:id,amount,payment_date:body.payment_date,payment_method:body.payment_method,reference:String(body.reference||'').trim().slice(0,250),notes:String(body.notes||'').trim().slice(0,2000),created_by:user.id}});
  return response(201,{payment:saved[0]});
 }catch(error){return response(error.status||500,{error:error.message});}
};