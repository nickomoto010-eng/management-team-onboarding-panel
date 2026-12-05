const {clearCookie}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).send("Method not allowed");
 res.setHeader("Cache-Control","no-store");
 res.setHeader("Content-Type","text/html; charset=utf-8");
 const page=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connecting Roblox</title><style>body{font-family:system-ui;background:#0b1630;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}.panel{max-width:440px;background:#14264a;border:1px solid #29436f;border-radius:18px;padding:28px;text-align:center}p{color:#c8d6ef}</style></head><body><main class="panel"><h2>Finishing Roblox sign-in…</h2><p id="status">Securely completing your connection. Please keep this page open.</p></main><script>
(async()=>{
 const fail=(message)=>{location.replace("/?roblox=error&reason="+encodeURIComponent(message));};
 try{
  const params=new URLSearchParams(location.search);
  const providerError=params.get("error_description")||params.get("error");
  if(providerError)throw new Error(providerError);
  const code=params.get("code"),state=params.get("state");
  const savedState=sessionStorage.getItem("rs_roblox_oauth_state");
  const verifier=sessionStorage.getItem("rs_roblox_oauth_verifier");
  const clientId=sessionStorage.getItem("rs_roblox_oauth_client");
  const redirectUri=sessionStorage.getItem("rs_roblox_oauth_redirect");
  if(!code||!state||!savedState||state!==savedState||!verifier||!clientId||!redirectUri)throw new Error("Your Roblox sign-in session could not be matched. Please start sign-in again.");
  const body=new URLSearchParams({grant_type:"authorization_code",client_id:clientId,code,redirect_uri:redirectUri,code_verifier:verifier});
  const tokenResponse=await fetch("https://apis.roblox.com/oauth/v1/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:body.toString(),cache:"no-store"});
  const tokens=await tokenResponse.json().catch(()=>({}));
  if(!tokenResponse.ok||!tokens.access_token)throw new Error(tokens.error_description||tokens.message||"Roblox could not complete the authorization-code exchange.");
  const completeResponse=await fetch("/api/auth/roblox/complete",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({state,accessToken:tokens.access_token,refreshToken:tokens.refresh_token||null,expiresIn:tokens.expires_in||900})});
  const result=await completeResponse.json().catch(()=>({}));
  if(!completeResponse.ok||!result.ok)throw new Error(result.error||"The Random Supermarket panel could not finish linking your Roblox account.");
  sessionStorage.removeItem("rs_roblox_oauth_state");sessionStorage.removeItem("rs_roblox_oauth_verifier");sessionStorage.removeItem("rs_roblox_oauth_client");sessionStorage.removeItem("rs_roblox_oauth_redirect");
  location.replace("/?roblox=connected");
 }catch(error){fail(error&&error.message?error.message:"Roblox sign-in failed. Please try again.");}
})();
</script></body></html>`;
 return res.status(200).send(page);
};
