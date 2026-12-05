const {cookies,unsign,roblox,cookie,clearCookie,encrypt}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).send("Method not allowed");
 res.setHeader("Cache-Control","no-store");
 const fail=(message)=>{
  clearCookie(res,"mtp_oauth");
  return res.redirect(302,"/?roblox=error&reason="+encodeURIComponent(message||"Roblox sign-in failed. Please try again."));
 };
 try{
  const params=new URLSearchParams(req.url.split("?")[1]||"");
  const providerError=params.get("error_description")||params.get("error");
  if(providerError)return fail(providerError);
  const code=params.get("code"),state=params.get("state");
  const oauth=unsign(cookies(req).mtp_oauth);
  if(!code||!state||!oauth||state!==oauth.state||Number(oauth.expiresAt||0)<Date.now()){
   return fail("Your Roblox sign-in session expired or could not be matched. Please start sign-in again.");
  }
  const tokenFields={
   grant_type:"authorization_code",
   client_id:String(oauth.clientId),
   code,
   redirect_uri:String(oauth.redirectUri),
   code_verifier:String(oauth.verifier)
  };
  // Confidential Roblox OAuth apps require their client secret at token exchange;
  // public PKCE apps must keep this field absent.
  if(process.env.ROBLOX_CLIENT_SECRET)tokenFields.client_secret=process.env.ROBLOX_CLIENT_SECRET;
  const tokenBody=new URLSearchParams(tokenFields);
  const tokenResponse=await fetch("https://apis.roblox.com/oauth/v1/token",{
   method:"POST",
   headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
   body:tokenBody.toString(),
   cache:"no-store"
  });
  const tokens=await tokenResponse.json().catch(()=>({}));
  if(!tokenResponse.ok||!tokens.access_token){
   console.error("Roblox authorization-code exchange failed:",tokenResponse.status,tokens);
   return fail(tokens.error_description||tokens.message||"Roblox could not exchange the authorization code. Please start a fresh sign-in.");
  }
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
 }catch(error){
  console.error("Roblox OAuth callback failed:",error);
  return fail(error.message||"Roblox sign-in could not be completed.");
 }
};
