const {cookies,decrypt,clearCookie}=require("../../_lib/roblox");
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 const session=decrypt(cookies(req).mtp_session);
 if(!session||!session.profile){clearCookie(res,"mtp_session");return res.status(401).json({authenticated:false});}
 return res.status(200).json({authenticated:true,profile:session.profile,accessTokenExpiresAt:session.expiresAt,group:{id:"188626462",name:"Random Supermarket",verified:false,note:"Group membership and role verification are not enabled yet."}});
};
