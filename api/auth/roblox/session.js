const {roblox,cookie,encrypt}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
 try{
  const token=String(req.body?.access_token||"");
  if(!token||token.length>10000)return res.status(400).json({error:"Missing or invalid Roblox access token."});
  const profile=await roblox("/userinfo",{headers:{Authorization:"Bearer "+token}});
  if(!profile.sub)return res.status(401).json({error:"Roblox did not return a verified user ID."});
  const session={profile:{id:String(profile.sub),username:profile.preferred_username||"",displayName:profile.name||profile.nickname||"",profileUrl:profile.profile||("https://www.roblox.com/users/"+profile.sub+"/profile"),avatar:profile.picture||null},accessToken:token,refreshToken:req.body.refresh_token||null,expiresAt:Date.now()+Math.min(Number(req.body.expires_in||900),3600)*1000};
  cookie(res,"mtp_session",encrypt(session),60*60*24*7);
  return res.status(200).json({ok:true});
 }catch(e){return res.status(502).json({error:"Could not verify Roblox session: "+e.message});}
};