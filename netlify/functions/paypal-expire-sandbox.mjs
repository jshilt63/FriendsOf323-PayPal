import {staff,paymentEnvironment,response} from '../lib/paypal.mjs';
import expire from './paypal-expire-checkouts.mjs';
export default async request=>{
 if(request.method!=='POST')return response(405,{error:'Method not allowed.'});
 try{
  await staff(request);
  if(paymentEnvironment()!=='sandbox')return response(403,{error:'Manual expiration is Sandbox only.'});
  return await expire();
 }catch(error){return response(error.status||500,{error:error.message});}
};