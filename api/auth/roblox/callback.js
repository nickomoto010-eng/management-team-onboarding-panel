const {required,redirectUri,roblox,cookies,unsign,cookie,encrypt,clearCookie}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).send("Method not allowed");
 const jar=cookies(req),flow=unsign(jar.roblox_oauth);
 clearCookie(res,"roblox_oauth");
 if(!flow||Date.now()-flow.created>10*60*1000||!req.query.state||req.query.state!==flow.state)return res.status(400).send("Roblox login expired or state validation failed. Please try again.");
 if(req.query.error)return res.status(400).send("Roblox authorization failed: "+String(req.query.error_description||req.query.error).slice(0,250));
 if(!req.query.code)return res.status(400).send("Missing authorization code.");
 try{
  const form=new URLSearchParams({grant_type:"authorization_code",client_id:required("ROBLOX_CLIENT_ID"),code:String(req.query.code),redirect_uri:redirectUri(),code_verifier:flow.verifier});
  const tokens=await roblox("/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});
  const profile=await roblox("/userinfo",{headers:{Authorization:"Bearer "+tokens.access_token}});
  if(!profile.sub)throw new Error("Roblox did not return a verified user ID.");
  const session={profile:{id:String(profile.sub),username:profile.preferred_username||"",displayName:profile.name||profile.nickname||"",profileUrl:profile.profile||("https://www.roblox.com/users/"+profile.sub+"/profile"),avatar:profile.picture||null},accessToken:tokens.access_token,refreshToken:tokens.refresh_token||null,expiresAt:Date.now()+Number(tokens.expires_in||900)*1000};
  cookie(res,"mtp_session",encrypt(session),60*60*24*7);
  res.redirect(302,"/?roblox=connected");
 }catch(e){res.status(502).send("Could not complete Roblox sign-in: "+e.message);}
};
