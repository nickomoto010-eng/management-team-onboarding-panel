const {cookies,unsign,roblox,cookie,clearCookie,encrypt}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
 res.setHeader("Cache-Control","no-store");
 try{
  const body=req.body||{};
  const state=String(body.state||"");
  const accessToken=String(body.accessToken||"");
  if(!state||!accessToken)return res.status(400).json({error:"Roblox authorization details are missing. Please sign in again."});
  const oauth=unsign(cookies(req).mtp_oauth);
  if(!oauth||Number(oauth.expiresAt||0)<Date.now()||state!==oauth.state)return res.status(400).json({error:"Your Roblox sign-in session expired or could not be matched. Please start again."});
  const profile=await roblox("/userinfo",{headers:{Authorization:"Bearer "+accessToken}});
  if(!profile.sub)throw new Error("Roblox did not return a verified user ID.");
  const session={
   profile:{
    id:String(profile.sub),
    username:profile.preferred_username||"",
    displayName:profile.name||profile.nickname||"",
    profileUrl:profile.profile||("https://www.roblox.com/users/"+profile.sub+"/profile"),
    avatar:profile.picture||null
   },
   accessToken,
   refreshToken:body.refreshToken||null,
   expiresAt:Date.now()+Math.min(Number(body.expiresIn||900),3600)*1000
  };
  cookie(res,"mtp_session",encrypt(session),60*60*24*7);
  clearCookie(res,"mtp_oauth");
  return res.status(200).json({ok:true});
 }catch(e){
  console.error("Roblox OAuth completion failed:",e);
  return res.status(401).json({error:e.message||"Roblox sign-in could not be completed."});
 }
};
