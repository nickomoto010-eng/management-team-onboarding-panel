const {required,cookies,unsign,clearCookie,roblox,cookie,encrypt}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).send("Method not allowed");
 res.setHeader("Cache-Control","no-store");
 const fail=message=>{clearCookie(res,"mtp_oauth");return res.redirect(302,"/?roblox=error&reason="+encodeURIComponent(message));};
 try{
  const queryError=String(req.query.error_description||req.query.error||"");
  if(queryError)return fail(queryError);
  const code=String(req.query.code||"");
  const state=String(req.query.state||"");
  const oauth=unsign(cookies(req).mtp_oauth);
  if(!oauth||Number(oauth.expiresAt||0)<Date.now())return fail("Your Roblox sign-in expired. Please start again.");
  if(!code||!state||state!==oauth.state)return fail("Roblox sign-in could not be verified. Please start again.");
  const body=new URLSearchParams({
   grant_type:"authorization_code",
   client_id:oauth.clientId||required("ROBLOX_CLIENT_ID"),
   code,
   redirect_uri:oauth.redirectUri||required("ROBLOX_REDIRECT_URI"),
   code_verifier:oauth.verifier
  });
  const tokens=await roblox("/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:body.toString()});
  if(!tokens.access_token)throw new Error("Roblox did not return an access token.");
  const profile=await roblox("/userinfo",{headers:{Authorization:"Bearer "+tokens.access_token}});
  if(!profile.sub)throw new Error("Roblox did not return a verified user ID.");
  const session={
   profile:{
    id:String(profile.sub),
    username:profile.preferred_username||"",
    displayName:profile.name||profile.nickname||"",
    profileUrl:profile.profile||("https://www.roblox.com/users/"+profile.sub+"/profile"),
    avatar:profile.picture||null
   },
   accessToken:tokens.access_token,
   refreshToken:tokens.refresh_token||null,
   expiresAt:Date.now()+Math.min(Number(tokens.expires_in||900),3600)*1000
  };
  cookie(res,"mtp_session",encrypt(session),60*60*24*7);
  clearCookie(res,"mtp_oauth");
  return res.redirect(302,"/?roblox=connected");
 }catch(e){
  console.error("Roblox OAuth callback failed:",e);
  return fail("Roblox sign-in failed: "+(e.message||"Please try again."));
 }
};
