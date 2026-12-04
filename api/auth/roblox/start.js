const {crypto,b64,signed,cookie,redirectUri,required}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 try{
  const verifier=b64(crypto.randomBytes(32));
  const challenge=b64(crypto.createHash("sha256").update(verifier).digest());
  const state=b64(crypto.randomBytes(24));
  cookie(res,"roblox_oauth",signed({state,verifier,created:Date.now()}),600);
  const url=new URL("https://apis.roblox.com/oauth/v1/authorize");
  url.searchParams.set("client_id",required("ROBLOX_CLIENT_ID"));
  url.searchParams.set("redirect_uri",redirectUri());
  url.searchParams.set("scope","openid profile");
  url.searchParams.set("response_type","code");
  url.searchParams.set("state",state);
  url.searchParams.set("code_challenge",challenge);
  url.searchParams.set("code_challenge_method","S256");
  res.redirect(302,url.toString());
 }catch(e){res.status(500).json({error:e.message});}
};
