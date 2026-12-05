const {cookies,decrypt,clearCookie,getGroupAccess}=require("../../_lib/roblox");
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 const session=decrypt(cookies(req).mtp_session);
 if(!session||!session.profile){clearCookie(res,"mtp_session");return res.status(401).json({authenticated:false});}
 let avatarHeadshotUrl=null;
 try{
  const thumb=await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds="+encodeURIComponent(String(session.profile.id))+"&size=150x150&format=Png&isCircular=true",{headers:{Accept:"application/json"}});
  if(thumb.ok){
   const thumbData=await thumb.json().catch(()=>({}));
   avatarHeadshotUrl=thumbData.data?.[0]?.imageUrl||null;
  }
 }catch(error){console.warn("Roblox avatar thumbnail lookup failed:",error.message);}
 const profile={...session.profile,displayName:session.profile.displayName||session.profile.name||session.profile.username,avatarHeadshotUrl};
 try{
  const group=await getGroupAccess(session.profile.id);
  return res.status(200).json({authenticated:true,profile,accessTokenExpiresAt:session.expiresAt,group});
 }catch(e){
  console.error("Roblox group verification failed:",e);
  return res.status(502).json({authenticated:true,profile,group:{id:"188626462",name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false},error:"Group verification failed",detail:e.message});
 }
};