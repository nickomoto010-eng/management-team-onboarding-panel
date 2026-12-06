const {cookies,decrypt,getGroupAccess,required}=require("../_lib/roblox");

function send(res,status,payload){return res.status(status).json(payload);}
function objectBody(value){return value&&typeof value==="object"&&!Array.isArray(value)?value:{};}

module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return send(res,405,{error:"Method not allowed"});
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return send(res,403,{error:"Your verified Random Supermarket role cannot access quota records."});
  const base=required("SUPABASE_URL").replace(/\/+$/,"");
  const key=required("SUPABASE_SERVICE_ROLE_KEY");
  const table=base+"/rest/v1/management_quota_records";
  const headers={apikey:key,Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json"};
  const request=async(url,options={})=>{
   const response=await fetch(url,{...options,headers:{...headers,...options.headers}});
   const raw=await response.text();
   let data={};try{data=raw?JSON.parse(raw):{}}catch{}
   if(!response.ok){const error=new Error(data.message||data.hint||data.details||"Supabase quota storage request failed ("+response.status+").");error.status=response.status;throw error;}
   return data;
  };
  if(req.method==="GET"){
   const query=new URLSearchParams({select:"user_id,username,role_name,quota_week,normal_progress,alternative_progress,updated_at",order:"updated_at.desc",limit:"1000"});
   if(!(access.isHr||access.isPresidential))query.set("user_id","eq."+String(session.profile.id));
   const records=await request(table+"?"+query.toString());
   return send(res,200,{records,viewerRole:access.roleName});
  }
  if(!access.isMr)return send(res,403,{error:"Only MR members can submit their own quota progress."});
  const body=objectBody(req.body);
  const quotaWeek=String(body.quotaWeek||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(quotaWeek))return send(res,400,{error:"A valid Monday week-start date is required."});
  const normal=objectBody(body.normalProgress),alternative=objectBody(body.alternativeProgress);
  for(const value of [...Object.values(normal),...Object.values(alternative)]){
   if(!Number.isFinite(Number(value))||Number(value)<0||Number(value)>100000)return send(res,400,{error:"Quota progress values must be non-negative numbers."});
  }
  const record={
   user_id:String(session.profile.id),
   username:String(session.profile.displayName||session.profile.username||"Roblox User").slice(0,64),
   role_name:access.roleName,
   quota_week:quotaWeek,
   normal_progress:normal,
   alternative_progress:alternative,
   updated_at:new Date().toISOString()
  };
  const saved=await request(table+"?on_conflict=user_id,quota_week",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify(record)});
  return send(res,200,{saved:Array.isArray(saved)?saved[0]||null:saved});
 }catch(error){
  console.error("Shared quota API error:",error);
  return send(res,error.status||500,{error:"Shared quota storage is unavailable.",detail:error.message});
 }
};