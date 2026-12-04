const {clearCookie}=require("../../_lib/roblox");
module.exports=function(req,res){if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});clearCookie(res,"mtp_session");res.setHeader("Cache-Control","no-store");return res.status(200).json({ok:true});};
