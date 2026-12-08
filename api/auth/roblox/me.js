const {cookies,decrypt,clearCookie,cookie,encrypt,getGroupAccess}=require("../../_lib/roblox");
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");
 if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
 const session=decrypt(cookies(req).mtp_session);
 if(!session||!session.profile){clearCookie(res,"mtp_session");return res.status(401).json({authenticated:false});}
 // Renew the compact encrypted session while preserving the user's login.
 cookie(res,"mtp_session",encrypt(session),60*60*24*30);
 const userId=String(session.profile.id||"").trim();
 if(!userId){clearCookie(res,"mtp_session");return res.status(401).json({authenticated:false});}
 // Resolve profile, avatar, and group access concurrently instead of waiting
 // for three sequential Roblox network round-trips.
 const [userResult,avatarResult,groupResult]=await Promise.allSettled([
  fetch("https://users.roblox.com/v1/users/"+encodeURIComponent(userId),{headers:{Accept:"application/json"},signal:AbortSignal.timeout(6500)}),
  fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds="+encodeURIComponent(userId)+"&size=150x150&format=Png&isCircular=true",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(6500)}),
  getGroupAccess(userId,session.profile.username)
 ]);
 let verifiedRobloxUser={};
 if(userResult.status==="fulfilled"&&userResult.value.ok)verifiedRobloxUser=await userResult.value.json().catch(()=>({}));
 let avatarHeadshotUrl=null;
 if(avatarResult.status==="fulfilled"&&avatarResult.value.ok){
  const data=await avatarResult.value.json().catch(()=>({}));
  avatarHeadshotUrl=data.data?.[0]?.imageUrl||null;
 }
 const canonicalId=groupResult.status==="fulfilled"?String(groupResult.value.robloxUserId||session.profile.id):String(session.profile.id);
 const profile={
  ...session.profile,
  id:canonicalId,
  username:verifiedRobloxUser.name||session.profile.username||"",
  displayName:verifiedRobloxUser.displayName||session.profile.displayName||verifiedRobloxUser.name||session.profile.username||"",
  avatarHeadshotUrl:avatarHeadshotUrl||session.profile.avatar||null
 };
 if(groupResult.status==="fulfilled"){
  const group=groupResult.value;
  if(canonicalId!==String(session.profile.id)){session.profile.id=canonicalId;cookie(res,"mtp_session",encrypt(session),60*60*24*30);}
  if(!group.verified){
   // A successful Roblox lookup confirmed that this account no longer has
   // an approved group role. Revoke the persistent portal session immediately.
   clearCookie(res,"mtp_session");
   const reason=group.isGroupMember
    ?"Your Random Supermarket rank ("+String(group.roleName||"unknown")+") is no longer approved for portal access. Your saved portal session has been revoked."
    :"This Roblox account is no longer a member of Random Supermarket. Your saved portal session has been revoked.";
   return res.status(401).json({authenticated:false,accessRevoked:true,error:reason,group});
  }
  return res.status(200).json({authenticated:true,profile,accessTokenExpiresAt:session.expiresAt,group});
 }
 const error=groupResult.reason;
 console.error("Roblox group verification failed:",error);
 return res.status(200).json({
  authenticated:true,profile,accessTokenExpiresAt:session.expiresAt,
  group:{id:"188626462",name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false,isMr:false,isHr:false,isPresidential:false,isPresidentOrAbove:false,roleName:"Verification pending"},
  error:"Group verification failed",detail:error&&error.message?error.message:"Roblox group verification is temporarily unavailable."
 });
};
