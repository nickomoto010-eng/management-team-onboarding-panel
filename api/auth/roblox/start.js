const crypto=require("node:crypto");
const {required,redirectUri,signed,cookie}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
 try{
  res.setHeader("Cache-Control","no-store");
  const clientId=required("ROBLOX_CLIENT_ID").trim();
  const callbackUrl=redirectUri();
  const clientSecret=String(process.env.ROBLOX_CLIENT_SECRET||"").trim();
  const state=crypto.randomBytes(24).toString("hex");
  // Public clients use PKCE. Confidential clients authenticate with their
  // server-side secret and must not send PKCE parameters.
  const verifier=clientSecret?null:crypto.randomBytes(32).toString("base64url");
  const challenge=verifier?crypto.createHash("sha256").update(verifier).digest("base64url"):null;
  cookie(res,"mtp_oauth",signed({state,verifier,clientId,redirectUri:callbackUrl,clientType:clientSecret?"confidential":"public",expiresAt:Date.now()+10*60*1000}),600);
  const url=new URL("https://apis.roblox.com/oauth/v1/authorize");
  url.searchParams.set("client_id",clientId);
  url.searchParams.set("redirect_uri",callbackUrl);
  url.searchParams.set("scope","openid profile");
  url.searchParams.set("response_type","code");
  url.searchParams.set("state",state);
  if(challenge){
   url.searchParams.set("code_challenge",challenge);
   url.searchParams.set("code_challenge_method","S256");
  }
  return res.status(200).json({authorizationUrl:url.toString(),clientType:clientSecret?"confidential":"public"});
 }catch(e){return res.status(500).json({error:e.message||"Could not start Roblox sign-in."});}
};
