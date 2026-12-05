const {cookies,decrypt,getGroupAccess,required}=require("../_lib/roblox");

function send(res,status,data){return res.status(status).json(data);}

module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return send(res,405,{error:"Method not allowed."});}
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified||!(access.isHr||access.isPresidential))return send(res,403,{error:"Recruitment records are restricted to verified Staffing Department and Presidential Team roles."});
  const base=required("SUPABASE_URL").replace(/\\/+$/,"");
  const key=required("SUPABASE_SERVICE_ROLE_KEY");
  const query=new URLSearchParams({
   select:"id,application_type,roblox_user_id,roblox_username,discord_username,discord_id,experience,motivation,goals,status,created_at",
   order:"created_at.desc",
   limit:"200"
  });
  const response=await fetch(base+"/rest/v1/applications?"+query.toString(),{
   headers:{apikey:key,Authorization:"Bearer "+key,Accept:"application/json"}
  });
  const raw=await response.text();
  let data=[];try{data=raw?JSON.parse(raw):[]}catch{}
  if(!response.ok){
   console.error("Recruitment records query failed:",response.status,raw);
   return send(res,502,{error:"Could not load recruitment applications from the shared database."});
  }
  return send(res,200,{applications:Array.isArray(data)?data:[],viewerRole:access.roleName,source:"Random Supermarket Recruitment"});
 }catch(error){
  console.error("Recruitment bridge error:",error);
  return send(res,error.status||500,{error:error.message||"Recruitment connection failed."});
 }
};
