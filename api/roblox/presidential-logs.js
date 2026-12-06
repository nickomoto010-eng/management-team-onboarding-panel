const {cookies,decrypt,getGroupAccess,required}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return send(res,405,{error:"Method not allowed"});
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified||!access.isPresidentOrAbove)return send(res,403,{error:"President rank and above is required for executive audit logs."});
  const base=required("SUPABASE_URL").replace(/\/+$/,"");
  const key=required("SUPABASE_SERVICE_ROLE_KEY");
  const endpoint=base+"/rest/v1/presidential_audit_logs";
  const headers={apikey:key,Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json"};
  const request=async(url,options={})=>{
   const response=await fetch(url,{...options,headers:{...headers,...options.headers}});
   const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}
   if(!response.ok){const error=new Error(data.message||data.hint||data.details||"Supabase audit log request failed ("+response.status+").");error.status=response.status;throw error;}
   return data;
  };
  if(req.method==="GET"){
   const query=new URLSearchParams({select:"id,actor_id,actor_name,actor_role,event_type,target,details,created_at",order:"created_at.desc",limit:"100"});
   return send(res,200,{logs:await request(endpoint+"?"+query.toString())});
  }
  const body=req.body&&typeof req.body==="object"?req.body:{};
  const allowed=new Set(["Department oversight","Quota review","Staffing decision","Policy update","Access review","Other"]);
  const eventType=String(body.eventType||"").trim();
  const details=String(body.details||"").trim();
  const target=String(body.target||"").trim();
  if(!allowed.has(eventType))return send(res,400,{error:"Choose a valid presidential log category."});
  if(details.length<5||details.length>1500)return send(res,400,{error:"Log details must be between 5 and 1500 characters."});
  if(target.length>100)return send(res,400,{error:"Target must be 100 characters or fewer."});
  const row={actor_id:String(session.profile.id),actor_name:String(session.profile.displayName||session.profile.username||"Executive").slice(0,64),actor_role:access.roleName,event_type:eventType,target,details,created_at:new Date().toISOString()};
  const saved=await request(endpoint,{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(row)});
  return send(res,201,{log:Array.isArray(saved)?saved[0]||null:saved});
 }catch(error){
  console.error("Presidential audit log API error:",error);
  return send(res,error.status||500,{error:"Presidential audit log storage is unavailable.",detail:error.message});
 }
};