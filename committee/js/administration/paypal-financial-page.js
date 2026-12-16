import {requirePortalUser} from '../../assets/auth-common.js';
import {supabase} from '../../assets/supabase-client.js';
import {renderPortalLayout,escapeHtml} from '../components/layout.js';
const result=await requirePortalUser();
if(result && !['coffee_bean','treasurer'].includes(result.profile.role)){
 location.replace('/committee/dashboard.html');
}else if(result){
 const {user,profile}=result;
 const content=renderPortalLayout({user,profile,pageTitle:'PayPal Financial Dashboard'});
 const e=v=>escapeHtml(String(v??'—'));
 const amount=v=>{if(!v||!Number.isFinite(Number(v.value)))return '—';try{return e(new Intl.NumberFormat('en-US',{style:'currency',currency:v.currency_code}).format(Number(v.value)));}catch{return e(v.currency_code+' '+v.value);}};
 const statuses={S:'Successful',P:'Pending',D:'Denied',V:'Reversed'};
 const events={T1900:'General adjustment',T0000:'General payment',T0003:'Preapproved payment',T0006:'PayPal Checkout payment',T0007:'Website payment',T0011:'Mobile payment',T1107:'Payment refund',T0400:'General withdrawal',T0401:'Auto withdrawal',T0403:'Withdrawal to bank account'};
 const net=t=>{if(!t.amount||!t.fee||t.amount.currency_code!==t.fee.currency_code)return '—';return amount({currency_code:t.amount.currency_code,value:Number(t.amount.value)+Number(t.fee.value)});};
 const kind=t=>t.event==='T1900'?'Account adjustment':t.event?.startsWith('T11')?'Refund / reversal':t.event?.startsWith('T04')?'Withdrawal':t.event?.startsWith('T00')?(Number(t.amount?.value)>0?'Incoming payment':'Outgoing payment'):'Other activity';
 const tone=t=>kind(t)==='Incoming payment'?'#167044':kind(t)==='Account adjustment'||kind(t)==='Other activity'?'inherit':'#a12b2b';
 const source=t=>t.source==='Storefront'?'Storefront':kind(t)==='Incoming payment'?'Unmatched — possible direct payment':'Account activity';
 content.innerHTML='<div class="page-heading"><div><h1>PayPal Financial Dashboard</h1><p>Read-only account reporting directly from PayPal. Direct payments are not automatically credited to Scouts.</p></div><button id="refresh-report" class="table-action">Refresh</button></div><section class="panel" id="financial-report" aria-live="polite"></section>';
 const target=content.querySelector('#financial-report'),button=content.querySelector('#refresh-report');
 async function load(){
  button.disabled=true;target.textContent='Loading PayPal account report…';
  try{
   const {data:{session}}=await supabase.auth.getSession();
   const res=await fetch('/.netlify/functions/paypal-financial-summary',{headers:{Authorization:'Bearer '+session.access_token}});
   const data=await res.json();if(!res.ok)throw Error(data.error);
   target.innerHTML=`<h2>${e(data.environment.toUpperCase())} account</h2><p>Retrieved ${e(new Date(data.as_of).toLocaleString())}. PayPal reporting may be delayed by up to three hours.</p><h3>Account balances</h3>${data.balance_error?'<p>'+e(data.balance_error)+'</p>':data.balances.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Currency</th><th>Total</th><th>Available</th><th>Withheld</th></tr></thead><tbody>${data.balances.map(b=>`<tr><td>${e(b.currency)}</td><td>${amount(b.total)}</td><td>${amount(b.available)}</td><td>${amount(b.withheld)}</td></tr>`).join('')}</tbody></table></div>`:'<p>No balances returned.</p>'}<h3>Latest five PayPal transactions (last 30 days)</h3>${data.transactions_error?'<p>'+e(data.transactions_error)+'</p>':data.transactions.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Date</th><th>Payer</th><th>Amount</th><th>Fee</th><th>Net</th><th>Status</th><th>Activity</th><th>Source</th><th>Reference</th></tr></thead><tbody>${data.transactions.map(t=>`<tr><td>${e(new Date(t.date).toLocaleString())}</td><td>${e(t.payer)}<br>${e(t.email)}</td><td style="color:${tone(t)};font-weight:600">${amount(t.amount)}</td><td>${amount(t.fee)}</td><td>${net(t)}</td><td>${e(statuses[t.status]||t.status)}</td><td>${e(events[t.event]||kind(t))} <small>(${e(t.event)})</small></td><td>${e(source(t))}</td><td>${e(t.id)}</td></tr>`).join('')}</tbody></table></div>`:'<p>No transactions returned in this period.</p>'}`;
  }catch(error){target.textContent=error.message||'Unable to load reporting.';}finally{button.disabled=false;}
 }
 button.onclick=load;await load();
 if(profile.role==='coffee_bean'){
  const {data:{session}}=await supabase.auth.getSession();
  const res=await fetch('/.netlify/functions/paypal-financial-summary',{headers:{Authorization:'Bearer '+session.access_token}});
  const data=await res.json();
  if(res.ok&&data.environment==='sandbox'){
   const test=document.createElement('button');test.className='table-action';test.textContent='Expire Abandoned Sandbox Checkouts';button.after(test);
   const result=document.createElement('p');result.setAttribute('role','status');target.before(result);
   test.onclick=async()=>{test.disabled=true;try{const {data:{session}}=await supabase.auth.getSession();const res=await fetch('/.netlify/functions/paypal-expire-sandbox',{method:'POST',headers:{Authorization:'Bearer '+session.access_token}});const data=await res.json();if(!res.ok)throw Error(data.error);result.textContent=data.expired+' abandoned Sandbox checkout(s) expired.';}catch(e){result.textContent=e.message;}finally{test.disabled=false;}};
  }
 }
}
