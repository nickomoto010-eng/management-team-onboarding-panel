const {required,cookies,decrypt}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).send("Method not allowed");
 const existing=decrypt(cookies(req).mtp_session);
 if(existing&&existing.profile&&Number(existing.expiresAt||0)>Date.now())return res.redirect(302,"/");

 const code=String(req.query.code||""),state=String(req.query.state||""),error=String(req.query.error_description||req.query.error||"");
 const clientId=required("ROBLOX_CLIENT_ID"),redirectUri=required("ROBLOX_REDIRECT_URI");
 const safe=v=>JSON.stringify(v).replace(/</g,"\\u003c");
 res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","text/html; charset=utf-8");
 res.status(200).send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connecting Roblox</title></head><body style="font:16px Arial;background:#06183f;color:white;padding:24px"><h2>Connecting your Roblox account…</h2><p id="status">Please keep this page open.</p><script>
(async()=>{
 const code=${safe(code)},state=${safe(state)},oauthError=${safe(error)},clientId=${safe(clientId)},redirectUri=${safe(redirectUri)};
 const status=document.getElementById("status"),fail=m=>{status.textContent=m;localStorage.removeItem("mtp_oauth_state");localStorage.removeItem("mtp_oauth_verifier");};
 try{
  if(oauthError)throw new Error(oauthError);
  const expected=localStorage.getItem("mtp_oauth_state"),verifier=localStorage.getItem("mtp_oauth_verifier");
  if(!code||!state||!expected||state!==expected||!verifier)throw new Error("Login state was lost. Return to the panel and start a fresh login.");
  localStorage.removeItem("mtp_oauth_state");localStorage.removeItem("mtp_oauth_verifier");
  const form=new URLSearchParams({grant_type:"authorization_code",client_id:clientId,code,redirect_uri:redirectUri,code_verifier:verifier});
  const tokenResponse=await fetch("https://apis.roblox.com/oauth/v1/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form.toString()});
  const tokens=await tokenResponse.json();
  if(!tokenResponse.ok||!tokens.access_token)throw new Error(tokens.error_description||tokens.error||"Roblox token exchange failed ("+tokenResponse.status+").");
  const sessionResponse=await fetch("/api/auth/roblox/session",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({access_token:tokens.access_token,refresh_token:tokens.refresh_token||null,expires_in:tokens.expires_in||900})});
  const result=await sessionResponse.json().catch(()=>({}));
  if(!sessionResponse.ok)throw new Error(result.error||"Could not create your panel session.");
  location.replace("/?roblox=connected");
 }catch(e){fail("Could not complete Roblox sign-in: "+e.message+" Return to the panel and try again.");}
})();
</script></body></html>`);
};