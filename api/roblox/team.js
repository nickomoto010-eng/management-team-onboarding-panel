const {cookies,decrypt,getGroupAccess,openCloud}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
const CACHE=new Map(),TTL=90*1000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function cloud(path){let last;for(let i=0;i<3;i++){try{return await openCloud(path)}catch(e){last=e;if(e.status&&e.status!==429&&e.status<500)throw e;await sleep(350*(i+1));}}throw last||new Error("Roblox Open Cloud request failed.");}
async function publicJson(url){const r=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/3.1"}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error("Roblox public API returned "+r.status);return d;}
module.exports=async function handler(req,res){
 res.setHeader("Cache-Control","private, max-age=20, stale-while-revalidate=60");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return send(res,405,{error:"Method not allowed."});}
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return send(res,403,{error:"Verified management team access is required."});
  const groupId="188626462",currentId=String(session.profile.id),cache=CACHE.get(groupId);
  let members=cache&&Date.now()-cache.time<TTL?cache.members.map(x=>({...x})):null,warnings=[];
  if(!members){
   // Use the existing ROBLOX_API_KEY secret via the shared Open Cloud helper.
   // Accept current Open Cloud and legacy Groups API role response shapes.
   let rolesData=await cloud("/cloud/v2/groups/"+groupId+"/roles?pageSize=100");
   let roleList=Array.isArray(rolesData.groupRoles)?rolesData.groupRoles:
     Array.isArray(rolesData.roles)?rolesData.roles:
     Array.isArray(rolesData.data?.groupRoles)?rolesData.data.groupRoles:[];
   const roleName=r=>String(r.displayName||r.name||r.role?.displayName||r.role?.name||"").trim();
   const roleId=r=>String(r.id||r.roleId||String(r.path||r.role?.path||"").split("/").pop()||"");
   let assistant=roleList.find(r=>roleName(r).toLowerCase()==="store assistant");
   if(!assistant){
    try{
     const legacy=await publicJson("https://groups.roblox.com/v1/groups/"+groupId+"/roles");
     const legacyRoles=Array.isArray(legacy.roles)?legacy.roles:[];
     if(legacyRoles.length)roleList=legacyRoles;
     assistant=roleList.find(r=>roleName(r).toLowerCase()==="store assistant");
    }catch(fallbackError){warnings.push("Could not read the public group role catalogue.");}
   }
   if(!assistant){
    const names=roleList.map(roleName).filter(Boolean).slice(0,25);
    throw new Error("Store Assistant was not found in the role catalogue. Roles returned: "+(names.join(", ")||"none")+". Open Cloud payload keys: "+Object.keys(rolesData||{}).join(", "));
   }
   const roleByPath=new Map(),roleById=new Map();
   for(const role of roleList){const path=String(role.path||"");const rid=String(role.id||path.split("/").pop()||"");if(path)roleByPath.set(path,role);if(rid)roleById.set(rid,role);}
   const excluded=new Set(["staffing aspirant","relations aspirant","senior staffing","senior relations"]);
   const leadership=new Set(["store chairperson","store vice chairperson","president","vice president","chief administrative officer","chief executive officer","chief operating officer","staffing lead","staffing co lead","staffing co-lead","relations lead","relations co lead","relations co-lead","head of engineers"]);
   const isEligible=role=>{const name=roleName(role).toLowerCase(),rank=Number(role.rank);if(excluded.has(name)||name.startsWith("senior staffing")||name.startsWith("senior relations"))return false;return (Number.isFinite(rank)&&rank>=Number(assistant.rank))||leadership.has(name);};
   const memberMap=new Map();let token="",pageCount=0;
   do{
    const path="/cloud/v2/groups/"+groupId+"/memberships?maxPageSize=100"+(token?"&pageToken="+encodeURIComponent(token):"");
    const data=await cloud(path),rows=data.groupMemberships||[];
    for(const membership of rows){
     const userValue=membership.user||"",userPath=String(typeof userValue==="object"?(userValue.path||userValue.name||""):userValue);
     const uid=(userPath.match(/(?:users\/)?([0-9]+)$/)||[])[1];
     const roleValue=membership.role||"",rolePath=String(typeof roleValue==="object"?(roleValue.path||roleValue.name||""):roleValue);
     const role=roleByPath.get(rolePath)||roleById.get(rolePath.split("/").pop());
     if(!uid||!role||!isEligible(role))continue;
     memberMap.set(uid,{id:uid,username:"",displayName:"",role:roleName(role)||"Management member",roleRank:Number(role.rank)||0,isCurrentUser:uid===currentId});
    }
    token=data.nextPageToken||"";pageCount++;
    if(pageCount>500)throw new Error("Group membership pagination exceeded its safety limit.");
   }while(token);
   members=[...memberMap.values()];
   if(!members.length)throw new Error("Open Cloud successfully returned group memberships, but none matched the Team Directory role rules. Check role names and ranks in the group.");
   CACHE.set(groupId,{members:members.map(m=>({...m})),time:Date.now()});
   // Resolve usernames in small concurrent batches. Membership reads are already authenticated with Open Cloud.
   let cursor=0;
   const userWorker=async()=>{while(cursor<members.length){const m=members[cursor++];try{const u=await publicJson("https://users.roblox.com/v1/users/"+m.id);m.username=u.name||"Roblox User";m.displayName=u.displayName||u.name||"Roblox User";}catch(e){m.username="Roblox User";m.displayName="Roblox User";warnings.push("Some usernames could not be resolved.");}}};
   await Promise.all(Array.from({length:Math.min(8,members.length)},()=>userWorker()));
   CACHE.set(groupId,{members:members.map(m=>({...m})),time:Date.now()});
  }
  members=members.map(m=>({...m,isCurrentUser:String(m.id)===currentId}));
  if(!members.some(m=>m.id===currentId))members.push({id:currentId,username:session.profile.username||"Roblox User",displayName:session.profile.displayName||session.profile.username||"Roblox User",role:access.roleName||"Verified member",roleRank:Number(access.rank)||0,isCurrentUser:true});
  members.sort((a,b)=>Number(Boolean(b.isCurrentUser))-Number(Boolean(a.isCurrentUser))||b.roleRank-a.roleRank||a.username.localeCompare(b.username));
  for(let i=0;i<members.length;i+=100){const batch=members.slice(i,i+100);try{const t=await publicJson("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(m=>m.id).join(","));const byId=new Map((t.data||[]).map(x=>[String(x.targetId),x.imageUrl]));for(const m of batch)m.avatar=byId.get(m.id)||"";}catch(e){warnings.push("Some avatars are temporarily unavailable.");}}
  CACHE.set(groupId,{members:members.map(({isCurrentUser,...m})=>m),time:Date.now()});
  return send(res,200,{members,total:members.length,groupId,currentUserId:currentId,currentUserRole:access.roleName,partial:warnings.length>0,warnings:[...new Set(warnings)]});
 }catch(error){
  console.error("Roblox Open Cloud team directory failed:",error);
  const message=error.message||"Unknown Open Cloud error.";
  return send(res,error.status||502,{error:"Roblox Open Cloud could not load the Random Supermarket directory.",detail:message});
 }
};
