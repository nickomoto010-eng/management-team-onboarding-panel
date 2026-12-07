const {cookies,decrypt,getGroupAccess}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
module.exports=async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET"){res.setHeader("Allow","GET");return send(res,405,{error:"Method not allowed."});}
  try{
    const session=decrypt(cookies(req).mtp_session);
    if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
    const access=await getGroupAccess(session.profile.id);
    if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return send(res,403,{error:"Verified management team access is required."});
    const GROUP_ID="188626462";
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const get=async url=>{
      let lastError;
      for(let attempt=0;attempt<2;attempt++){
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),8000);
        try{
          const response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/2.0"},signal:controller.signal});
          const raw=await response.text();
          let data={};try{data=raw?JSON.parse(raw):{};}catch{}
          if(response.ok)return data;
          const error=new Error("Roblox API returned "+response.status+": "+(data.errors?.[0]?.message||data.message||"Request failed."));
          error.status=response.status;lastError=error;
          if(response.status!==429&&response.status<500)throw error;
          if(attempt<1){const retryAfter=Number(response.headers.get("retry-after"));await sleep(Number.isFinite(retryAfter)&&retryAfter>0?Math.min(retryAfter*1000,1000):300);}
        }catch(error){
          lastError=error;
          if(error.status&&error.status!==429&&error.status<500)throw error;
          if(attempt<1)await sleep(300);
        }finally{clearTimeout(timer);}
      }
      throw lastError||new Error("Roblox did not respond after two attempts.");
    };
    const roleData=await get("https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles");
    const allRoles=Array.isArray(roleData.roles)?roleData.roles:[];
    const assistant=allRoles.find(role=>String(role.name||"").trim().toLowerCase()==="store assistant");
    if(!assistant)throw new Error("The Store Assistant role could not be be found.");
    const excludedRoleNames=new Set(["staffing aspirant","relations aspirant","senior staffing","senior relations"]);
    const includedLeadershipNames=new Set([
      "store chairperson","store vice chairperson","president","vice president",
      "chief administrative officer","chief executive officer","chief operating officer",
      "staffing lead","staffing co lead","staffing co-lead","relations lead","relations co lead","relations co-lead"
    ]);
    const roles=allRoles.filter(role=>{
      const rank=Number(role.rank),name=String(role.name||"").trim().toLowerCase();
      if(excludedRoleNames.has(name)||name.startsWith("senior staffing")||name.startsWith("senior relations"))return false;
      return (Number.isFinite(rank)&&rank>=Number(assistant.rank))||includedLeadershipNames.has(name);
    });
    const people=new Map(),warnings=[];
    const currentId=String(session.profile.id);
    const currentRole=String(access.roleName||session.profile.roleName||"Verified member");
    people.set(currentId,{id:currentId,username:session.profile.username||"Roblox User",displayName:session.profile.displayName||session.profile.username||"Roblox User",role:currentRole,roleRank:Number(access.rank)||0,isCurrentUser:true});
    // Use Roblox's group-wide member endpoint so the directory can collect every
    // member and their assigned role, rather than silently depending on each
    // individual role-users endpoint.
    const allowedRoleIds=new Set(roles.map(role=>String(role.id)));
    const allowedRoleNames=new Set(roles.map(role=>String(role.name||"").trim().toLowerCase()));
    let cursor="",pageCount=0;
    do{
      const url="https://groups.roblox.com/v1/groups/"+GROUP_ID+"/users?limit=100&sortOrder=Asc"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
      const page=await get(url);
      for(const item of page.data||[]){
        const user=item.user||item,id=String(user.userId||user.id||"");
        const role=item.role||user.role||{};
        const roleId=String(role.id||role.roleId||"");
        const roleName=String(role.name||"").trim();
        const normalizedName=roleName.toLowerCase();
        const rank=Number(role.rank);
        const included=allowedRoleIds.has(roleId)||allowedRoleNames.has(normalizedName)||((Number.isFinite(rank)&&rank>=Number(assistant.rank))&&!excludedRoleNames.has(normalizedName)&&!normalizedName.startsWith("senior staffing")&&!normalizedName.startsWith("senior relations"));
        if(included&&/^[0-9]+$/.test(id)&&!people.has(id)){
          people.set(id,{id,username:user.username||"Roblox User",displayName:user.displayName||user.username||"Roblox User",role:roleName||"Management member",roleRank:Number.isFinite(rank)?rank:0,isCurrentUser:false});
        }
      }
      cursor=page.nextPageCursor||"";pageCount++;
      if(pageCount>1000)throw new Error("The group directory exceeded 1000 pages; loading stopped to protect the service.");
    }while(cursor);
    const members=[...people.values()],batches=[];
    for(let i=0;i<members.length;i+=100)batches.push(members.slice(i,i+100));
    let batchIndex=0;
    const avatarWorker=async()=>{
      while(true){
        const batch=batches[batchIndex++];
        if(!batch)return;
        try{
          const thumbs=await get("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(x=>x.id).join(","));
          const map=new Map((thumbs.data||[]).map(x=>[String(x.targetId),x.imageUrl]));
          for(const member of batch)member.avatar=map.get(member.id)||"";
        }catch(error){warnings.push("Some staff avatars could not be loaded.");for(const member of batch)member.avatar="";console.warn("Staff avatar lookup failed:",error.message);}
      }
    };
    await Promise.all(Array.from({length:Math.min(2,batches.length)},()=>avatarWorker()));
    members.sort((a,b)=>Number(Boolean(b.isCurrentUser))-Number(Boolean(a.isCurrentUser))||b.roleRank-a.roleRank||a.username.localeCompare(b.username));
    return send(res,200,{members,total:members.length,groupId:GROUP_ID,currentUserId:currentId,currentUserRole:currentRole,partial:warnings.length>0,warnings:[...new Set(warnings)]});
  }catch(error){
    console.error("Roblox management directory failed:",error);
    return send(res,error.status||502,{error:"Roblox could not finish loading the Random Supermarket staff directory. Please retry in a moment.",detail:error.message});
  }
};