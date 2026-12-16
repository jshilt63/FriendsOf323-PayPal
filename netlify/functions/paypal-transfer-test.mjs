import {staff,paymentEnvironment,response} from '../lib/paypal.mjs';
import {sendSandboxTransferNotification} from '../lib/transfer-notifications.mjs';
export default async request=>{
 if(!['GET','POST'].includes(request.method))return response(405,{error:'Method not allowed.'});
 try{
  const user=await staff(request);
  if(paymentEnvironment()!=='sandbox')return response(403,{error:'Sandbox only.'});
  if(!user.email || !user.email_confirmed_at)return response(403,{error:'A confirmed account email is required.'});
  if(request.method==='POST'){
   await sendSandboxTransferNotification(user.email);
   return response(200,{sent:true,recipient:user.email});
  }
  const base={payout_number:'SANDBOX-TEST',purpose:'Summer Camp',total_amount:100,bank_offset_amount:16.5,paypal_amount:83.5,source:'paypal',status:'paid',transfer_date:new Date().toISOString().slice(0,10),created_at:new Date().toISOString()};
  return response(200,{recipient:user.email,rows:[{...base,scout_first_name:'Sample',scout_last_name:'Scout',guardian_first_name:'Sample',guardian_last_name:'Guardian',amount:60},{...base,scout_first_name:'Demo',scout_last_name:'Scout',guardian_first_name:'Demo',guardian_last_name:'Guardian',amount:40}]});
 }catch(error){return response(error.status||500,{error:request.method==='POST'?'Test email could not be confirmed. Check SMTP configuration and inbox before retrying.':error.message});}
};