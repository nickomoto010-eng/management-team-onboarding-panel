const {cookies,unsign,roblox,cookie,clearCookie,encrypt}=require("../../_lib/roblox");

module.exports=async function(req,res){
 if(req.method!=="GET"){
  res.setHeader("Allow","GET");
  return res.status(405).send("Method not allowed");
 }

 res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");
 res.setHeader("Pragma","no-cache");
 res.setHeader("Referrer-Policy","no-referrer");

 const fail=(reason)=>{
  clearCookie(res,"mtp_oauth");
  console.warn("Roblox OAuth callback did not complete:",reason);
  return res.redirect(302,"/?roblox=error&reason="+encodeURIComponent(reason));
 };

 try{
  const callbackUrl=new URL(req.url||"/","https://callback.invalid");
  const code=callbackUrl.searchParams.get("code");
  const state=callbackUrl.searchParams.get("state");
  const providerError=callbackUrl.searchParams.get("error");
  const providerDescription=callbackUrl.searchParams.get("error_description");

  if(providerError){
   console.warn("Roblox OAuth provider returned an error:",providerError,providerDescription||"");
   return fail("Roblox authorization was not completed ("+providerError+"). Please start sign-in again.");
  }

  if(!code||!state)return fail("Roblox did not return the authorization code and state to Vercel. Check the exact OAuth redirect URL in Roblox and Vercel.");

  const oauthCookie=cookies(req).mtp_oauth;
  const oauth=unsign(oauthCookie);

  if(!oauth)return fail("The sign-in session cookie did not return to Vercel. Please allow cookies and start sign-in again.");
  if(state!==oauth.state)return fail("The Roblox sign-in state did not match this browser session. Start a fresh sign-in in the same browser.");
  if(Number(oauth.expiresAt||0)<Date.now())return fail("The Roblox sign-in session expired. Please start again.");

  const tokenFields={
   grant_type:"authorization_code",
   client_id:String(oauth.clientId),
   code,
   redirect_uri:String(oauth.redirectUri)
  };
  // Use exactly one client-authentication method. Public clients use PKCE
  // without a secret; confidential clients use their secret without PKCE.
  if(oauth.verifier){
   tokenFields.code_verifier=String(oauth.verifier);
  }else{
   const clientSecret=String(process.env.ROBLOX_CLIENT_SECRET||"").trim();
   if(!clientSecret)return fail("This sign-in was started as a confidential client, but ROBLOX_CLIENT_SECRET is missing from Vercel Production.");
   tokenFields.client_secret=clientSecret;
  }

  const tokenResponse=await fetch("https://apis.roblox.com/oauth/v1/token",{
   method:"POST",
   headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
   body:new URLSearchParams(tokenFields).toString(),
   cache:"no-store"
  });
  const tokens=await tokenResponse.json().catch(()=>({}));

  if(!tokenResponse.ok||!tokens.access_token){
   console.error("Roblox authorization-code exchange failed:",{
    status:tokenResponse.status,
    error:tokens.error||"unknown",
    description:tokens.error_description||tokens.message||"",
    clientType:oauth.clientType||"unknown",
    usedPkce:Boolean(oauth.verifier)
   });
   return fail("Roblox token exchange failed ("+(tokens.error||tokenResponse.status)+"): "+String(tokens.error_description||tokens.message||"No additional details returned by Roblox.")+". Start a fresh sign-in; authorization codes expire quickly and can only be used once.");
  }

  const profile=await roblox("/userinfo",{
   headers:{Authorization:"Bearer "+tokens.access_token}
  });
  if(!profile.sub)return fail("Roblox sign-in completed, but Roblox did not return a verified account ID.");

  // Some OAuth userinfo responses omit preferred_username. Enrich the
  // verified profile from Roblox's public user endpoint so group checks
  // can resolve the canonical platform user ID when needed.
  let verifiedUsername=String(profile.preferred_username||profile.username||"").trim();
  let verifiedDisplayName=String(profile.name||profile.nickname||"").trim();
  if(!verifiedUsername){
   try{
    const userResponse=await fetch("https://users.roblox.com/v1/users/"+encodeURIComponent(String(profile.sub)),{
     headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/3.2"},
     cache:"no-store"
    });
    const userData=await userResponse.json().catch(()=>({}));
    if(userResponse.ok){
     verifiedUsername=String(userData.name||"").trim();
     if(!verifiedDisplayName)verifiedDisplayName=String(userData.displayName||userData.name||"").trim();
    }
   }catch(error){
    console.warn("Could not enrich Roblox OAuth profile with its public username:",error.message);
   }
  }

  // Keep the browser session cookie compact. Roblox OAuth tokens are
  // not needed after /userinfo and can exceed browser cookie size limits.
  // Discard them instead of putting credentials into the client cookie.
  const session={
   profile:{
    id:String(profile.sub),
    username:verifiedUsername,
    displayName:verifiedDisplayName||verifiedUsername,
    profileUrl:profile.profile||("https://www.roblox.com/users/"+profile.sub+"/profile")
   },
   expiresAt:Date.now()+60*60*24*30*1000
  };
  const encryptedSession=encrypt(session);
  if(Buffer.byteLength(encryptedSession,"utf8")>3500){
   return fail("Roblox returned an unusually large profile session. Please try signing in again.");
  }
  cookie(res,"mtp_session",encryptedSession,60*60*24*30);
  clearCookie(res,"mtp_oauth");
  return res.redirect(302,"/?roblox=connected");
 }catch(error){
  console.error("Roblox OAuth callback exception:",error&&error.message?error.message:"Unknown callback error");
  return fail("Vercel received the Roblox response but could not finish sign-in. Please try again; if it repeats, share the exact error shown on the page.");
 }
};
