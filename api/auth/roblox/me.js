const {cookies,decrypt,clearCookie,cookie,encrypt,getGroupAccess}=require("../../_lib/roblox");
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 const session=decrypt(cookies(req).mtp_session);
 if(!session||!session.profile){clearCookie(res,"mtp_session");return res.status(401).json({authenticated:false});}
 // Sliding persistent login: renew the encrypted, HttpOnly session cookie for 30 days.
 cookie(res,"mtp_session",encrypt(session),60*60*24*30);
 let avatarHeadshotUrl=null;
 let verifiedRobloxUser={};
 const userId=String(session.profile.id||"").trim();
 // Resolve the canonical username from the verified Roblox user ID.
 try{
  const userResponse=await fetch("https://users.roblox.com/v1/users/"+encodeURIComponent(userId),{headers:{Accept:"application/json"}});
  if(userResponse.ok)verifiedRobloxUser=await userResponse.json().catch(()=>({}));
 }catch(error){console.warn("Roblox user lookup failed:",error.message);}
 // Always request the headshot using the verified user ID, not an OAuth picture URL.
 try{
  const thumb=await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds="+encodeURIComponent(userId)+"&size=150x150&format=Png&isCircular=true",{headers:{Accept:"application/json"}});
  if(thumb.ok){
   const thumbData=await thumb.json().catch(()=>({}));
   const item=thumbData.data?.[0];
   if(item?.imageUrl)avatarHeadshotUrl=item.imageUrl;
  }
 }catch(error){console.warn("Roblox avatar thumbnail lookup failed:",error.message);}
 const profile={
  ...session.profile,
  username:verifiedRobloxUser.name||session.profile.username||"",
  displayName:verifiedRobloxUser.displayName||session.profile.displayName||session.profile.name||verifiedRobloxUser.name||session.profile.username,
  avatarHeadshotUrl:avatarHeadshotUrl||session.profile.avatar||null
 };
 try{
  const group=await getGroupAccess(session.profile.id);
  return res.status(200).json({authenticated:true,profile,accessTokenExpiresAt:session.expiresAt,group});
 }catch(e){
  console.error("Roblox group verification failed:",e);
  return res.status(200).json({authenticated:true,profile,accessTokenExpiresAt:session.expiresAt,group:{id:"188626462",name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false,isMr:false,isHr:false,isPresidential:false,isPresidentOrAbove:false,roleName:"Verification pending"},error:"Group verification failed",detail:e.message});
 }
};