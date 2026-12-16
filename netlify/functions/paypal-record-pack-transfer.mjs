import {notifyTransfer} from '../lib/transfer-notifications.mjs';
import {staff, db, response, uuid, cents, fail, paymentEnvironment, paypal} from '../lib/paypal.mjs';
export default async request=>{
 if(!['GET','POST'].includes(request.method))return response(405,{error:'Method not allowed.'});
 try{
  const user=await staff(request);
  if(request.method==='GET'){
   const [deposits,legacy,payouts,used]=await Promise.all([
    db('/rest/v1/pack_bank_deposits?select=id,amount'),
    db('/rest/v1/pack_bank_deposit_allocations?select=deposit_id,payout_id,amount'),
    db('/rest/v1/credit_payouts?select=id,status'),
    db('/rest/v1/paypal_pack_deposit_allocations?select=deposit_id,amount')
   ]);
   const active=new Set(payouts.filter(p=>['draft','submitted','paid'].includes(p.status)).map(p=>p.id));
   const available=deposits.reduce((sum,d)=>sum+Math.max(0,cents(d.amount)-legacy.filter(a=>a.deposit_id===d.id&&active.has(a.payout_id)).reduce((n,a)=>n+cents(a.amount),0)-used.filter(a=>a.deposit_id===d.id).reduce((n,a)=>n+cents(a.amount),0)),0);
   let paypalAvailable=null;try{const report=await paypal('/v1/reporting/balances');const value=report.balances?.find(b=>b.currency==='USD')?.available_balance?.value;if(value!=null&&Number.isFinite(Number(value)))paypalAvailable=Number(value);}catch{}
   return response(200,{available_deposits:available/100,environment:paymentEnvironment(),paypal_available:paypalAvailable});
  }
  if(paymentEnvironment()!=='live')fail('Pack transfers affect real Scout credits and are disabled in Sandbox.',409);
  const body=await request.json();
  if(!uuid(body.request_key)||!['paypal','bank'].includes(body.source)||!String(body.reference||'').trim()||!String(body.purpose||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(body.transfer_date||''))fail('Complete the transfer details.');
  if(!Array.isArray(body.lines)||!body.lines.length||body.lines.some(l=>!uuid(l.scout_id)||cents(l.amount)<=0))fail('Choose valid Scout credits.');
  if(body.expected_bank_offset==null||body.expected_paypal_amount==null)fail('Confirm both funding amounts.');
  const offset=cents(body.expected_bank_offset),paypalAmount=cents(body.expected_paypal_amount);
  if(offset+paypalAmount!==body.lines.reduce((sum,l)=>sum+cents(l.amount),0)||body.source!==(paypalAmount?'paypal':'bank'))fail('Confirmed funding amounts do not match Scout credits.');
  const transfer=await db('/rest/v1/rpc/record_paypal_pack_transfer',{method:'POST',body:{p_request_key:body.request_key,p_created_by:user.id,p_source:body.source,p_reference:body.reference,p_purpose:body.purpose,p_date:body.transfer_date,p_lines:body.lines,p_expected_bank_offset:offset/100,p_expected_paypal_amount:paypalAmount/100}});
  let parent_notifications=[];try {parent_notifications=await notifyTransfer(transfer);}catch(error){parent_notifications=[{status:"failed"}];}
  return response(200,{success:true,transfer,parent_notifications});
 }catch(error){return response(error.status||500,{error:error.message});}
};
