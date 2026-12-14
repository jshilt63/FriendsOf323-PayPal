import { staff, paypal, db, paymentEnvironment, response } from '../lib/paypal.mjs';
export default async request => {
 if(request.method!=='GET') return response(405,{error:'Method not allowed.'});
 try {
  await staff(request,['coffee_bean','treasurer']);
  const environment=paymentEnvironment();
  // Reporting can lag by up to three hours. Search the latest 30 days.
  const end=new Date(), start=new Date(end.getTime()-30*86400000);
  const stamp=d=>d.toISOString().replace(/\.\d{3}Z$/,'Z');
  const query=new URLSearchParams({start_date:stamp(start),end_date:stamp(end),fields:'transaction_info,payer_info',page_size:'500',page:'1'});
  const [balanceResult,reportResult]=await Promise.allSettled([paypal('/v1/reporting/balances'),(async()=>{
   const first=await paypal('/v1/reporting/transactions?'+query);
   const entries=[...(first.transaction_details||[])];
   const pages=Number(first.total_pages||1);
   if(pages>20) throw Error('Reporting window contains too many transactions to safely determine the latest five.');
   for(let page=2;page<=pages;page++){query.set('page',String(page));const next=await paypal('/v1/reporting/transactions?'+query);entries.push(...(next.transaction_details||[]));}
   const latest=entries.sort((a,b)=>Date.parse(b.transaction_info?.transaction_initiation_date)-Date.parse(a.transaction_info?.transaction_initiation_date)).slice(0,5).map(x=>({id:x.transaction_info?.transaction_id,date:x.transaction_info?.transaction_initiation_date,event:x.transaction_info?.transaction_event_code,status:x.transaction_info?.transaction_status,amount:x.transaction_info?.transaction_amount,fee:x.transaction_info?.fee_amount,payer:x.payer_info?.payer_name?.alternate_full_name||[x.payer_info?.payer_name?.given_name,x.payer_info?.payer_name?.surname].filter(Boolean).join(' '),email:x.payer_info?.email_address}));
   for(const t of latest){
    if(!t.id) continue;
    const id=encodeURIComponent(t.id);
    const rows=await db(`/rest/v1/paypal_checkouts?environment=eq.${environment}&or=(capture_id.eq.${id},paypal_order_id.eq.${id})&select=id&limit=1`);
    t.source=rows?.length?'Storefront': 'Unmatched PayPal activity';
   }
   return latest;
  })()]);
  return response(200,{environment,as_of:end.toISOString(),start_date:stamp(start),balances:balanceResult.status==='fulfilled'?(balanceResult.value.balances||[]).map(b=>({currency:b.currency,total:b.total_balance,available:b.available_balance,withheld:b.withheld_balance})):null,balance_error:balanceResult.status==='rejected'?'Balance unavailable. Verify PayPal Reporting API permissions.':null,transactions:reportResult.status==='fulfilled'?reportResult.value:null,transactions_error:reportResult.status==='rejected'?'Transaction report unavailable. Verify Reporting API permissions or try again later.':null});
 }catch(error){return response(error.status||500,{error:'Unable to access PayPal financial reporting.'});}
};
