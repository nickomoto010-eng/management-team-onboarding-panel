const {cookies,decrypt,getGroupAccess}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
const CACHE=new Map(),TTL=30*1000;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function publicJson(url){
 let last;
 for(let i=0;i<4;i++){
  try{
   const r=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/3.2"}});
   const data=await r.json().catch(()=>({}));
   if(r.ok)return data;
   const error=new Error(data.errors?.[0]?.message||data.message||"Roblox public API returned "+r.status);
   error.status=r.status;last=error;
   if(r.status!==429&&r.status<500)throw error;
  }catch(error){last=error;if(error.status&&error.status!==429&&error.status<500)throw error;}
  await sleep(400*(i+1));
 }
 throw last||new Error("Roblox public API request failed.");
}
module.exports=async function handler(req,res){
 res.setHeader("Cache-Control","private, no-store, max-age=0");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return send(res,405,{error:"Method not allowed."});}
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id,session.profile.username);
  if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return send(res,403,{error:"Verified management team access is required."});
  const groupId="188626462",currentId=String(access.robloxUserId||session.profile.id);
  const cached=CACHE.get(groupId);
  let members=cached&&Date.now()-cached.time<TTL?cached.members.map(x=>({...x})):null;
  if(!members){
   // Use Roblox's public Groups API because each membership record contains
   // its own authoritative role name and numeric rank. This avoids fragile
   // Open Cloud role-path joins that can silently omit valid rank groups.
   const roleData=await publicJson("https://groups.roblox.com/v1/groups/"+groupId+"/roles");
   const roles=Array.isArray(roleData.roles)?roleData.roles:[];
   const assistant=roles.find(r=>String(r.name||"").trim().toLowerCase()==="store assistant");
   if(!assistant||!Number.isFinite(Number(assistant.rank)))throw new Error("Store Assistant rank could not be read from the Roblox group role catalogue.");
   const assistantRank=Number(assistant.rank);
   const byId=new Map();let cursor="",pages=0;
   do{
    const url="https://groups.roblox.com/v1/groups/"+groupId+"/users?limit=100&sortOrder=Asc"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
    const data=await publicJson(url);
    if(!Array.isArray(data.data))throw new Error("Roblox returned an incomplete group-membership list.");
    for(const row of data.data){
     const user=row.user||{},role=row.role||{};
     const rank=Number(role.rank);
     const id=String(user.userId??user.id??"");
     if(!id||!Number.isFinite(rank)||rank<assistantRank)continue;
     byId.set(id,{id,username:String(user.username||user.name||"Roblox User"),displayName:String(user.displayName||user.username||user.name||"Roblox User"),role:String(role.name||"Management member"),roleRank:rank,isCurrentUser:id===currentId});
    }
    cursor=data.nextPageCursor||"";pages++;
    if(pages>500)throw new Error("Roblox group pagination exceeded its safety limit.");
   }while(cursor);
   members=[...byId.values()];
   if(!members.length)throw new Error("No group members were returned at Store Assistant rank or above. Verify the Store Assistant rank in the Roblox group.");
   CACHE.set(groupId,{members:members.map(m=>({...m})),time:Date.now()});
  }
  members=members.map(m=>({...m,isCurrentUser:String(m.id)===currentId}));
  members.sort((a,b)=>Number(Boolean(b.isCurrentUser))-Number(Boolean(a.isCurrentUser))||b.roleRank-a.roleRank||a.username.localeCompare(b.username));
  for(let i=0;i<members.length;i+=100){
   const batch=members.slice(i,i+100);
   try{
    const t=await publicJson("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(m=>m.id).join(","));
    const byId=new Map((t.data||[]).map(x=>[String(x.targetId),x.imageUrl]));
    for(const m of batch)m.avatar=byId.get(m.id)||"";
   }catch(error){for(const m of batch)m.avatar="";}
  }
  CACHE.set(groupId,{members:members.map(({isCurrentUser,...m})=>m),time:Date.now()});
  return send(res,200,{members,total:members.length,groupId,currentUserId:currentId,currentUserRole:access.roleName,assistantRank,partial:false,warnings:[]});
 }catch(error){
  console.error("Roblox Team Directory failed:",error);
  return send(res,error.status||502,{error:"Roblox could not load the Random Supermarket directory.",detail:error.message||"Unknown Roblox API error."});
 }
};