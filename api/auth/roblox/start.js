const {required,redirectUri}=require("../../_lib/roblox");
module.exports=async function(req,res){
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 try{res.setHeader("Cache-Control","no-store");return res.status(200).json({clientId:required("ROBLOX_CLIENT_ID"),redirectUri:redirectUri()});}
 catch(e){return res.status(500).json({error:e.message});}
};