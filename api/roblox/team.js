const {cookies,decrypt,getGroupAccess}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
const DIRECTORY_CACHE=new Map();
const CACHE_TTL=90*1000;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function getJson(url){
 let lastError;
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/3.0"},signal:controller.signal});
   const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{};}catch{}
   if(response.ok)return data;
   const error=new Error("Roblox API returned "+response.status+": "+(data.errors?.[0]?.message||data.message||"Request failed."));
   error.status=response.status;lastError=error;
   if(response.status!==429&&response.status<500)throw error;
   if(attempt<2)await sleep(response.status===429?900:350);
  }catch(error){
   lastError=error;
   if(error.status&&error.status!==429&&error.status<500)throw error;
   if(attempt<2)await sleep(350*(attempt+1));
  }finally{clearTimeout(timer);}
 }
 throw lastError||new Error("Roblox did not respond after three attempts.");
}
module.exports=async function handler(req,res){
 res.setHeader("Cache-Control","private, max-age=20, stale-while-revalidate=60");
 if(req.method!=="GET"){res.setHeader("Allow","GET");return send(res,405,{error:"Method not allowed."});}
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return send(res,403,{error:"Verified management team access is required."});
  const GROUP_ID="188626462",currentId=String(session.profile.id);
  const cacheKey=GROUP_ID;
  const cached=DIRECTORY_CACHE.get(cacheKey);
  let baseMembers=cached&&Date.now()-cached.savedAt<CACHE_TTL?cached.members:null;
  let warnings=[];
  if(!baseMembers){
   const roleData=await getJson("https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles");
   const allRoles=Array.isArray(roleData.roles)?roleData.roles:[];
   const assistant=allRoles.find(r=>String(r.name||"").trim().toLowerCase()==="store assistant");
   if(!assistant)throw new Error("Store Assistant role metadata is unavailable.");
   const excluded=new Set(["staffing aspirant","relations aspirant","senior staffing","senior relations"]);
   const leadership=new Set(["store chairperson","store vice chairperson","president","vice president","chief administrative officer","chief executive officer","chief operating officer","staffing lead","staffing co lead","staffing co-lead","relations lead","relations co lead","relations co-lead","head of engineers"]);
   const eligible=allRoles.filter(r=>{
    const name=String(r.name||"").trim().toLowerCase(),rank=Number(r.rank);
    if(excluded.has(name)||name.startsWith("senior staffing")||name.startsWith("senior relations"))return false;
    return (Number.isFinite(rank)&&rank>=Number(assistant.rank))||leadership.has(name);
   });
   const collected=new Map(),queue=eligible.slice();let roleFailures=[];
   const worker=async()=>{
    while(queue.length){
     const role=queue.shift();if(!role)continue;
     let cursor="",pages=0;
     try{
      do{
       const url="https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles/"+encodeURIComponent(role.id)+"/users?limit=100&sortOrder=Asc"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
       const page=await getJson(url);
       for(const item of page.data||[]){
        const user=item.user||item,id=String(user.userId||user.id||"");
        if(!/^[0-9]+$/.test(id))continue;
        collected.set(id,{id,username:user.username||"Roblox User",displayName:user.displayName||user.username||"Roblox User",role:String(role.name||"Management member"),roleRank:Number(role.rank)||0,isCurrentUser:id===currentId});
       }
       cursor=page.nextPageCursor||"";pages++;
       if(pages>=30&&cursor){roleFailures.push(role.name+" has more than 3,000 members; remaining pages skipped.");break;}
      }while(cursor);
     }catch(error){roleFailures.push(role.name+": "+error.message);}
    }
   };
   await Promise.all(Array.from({length:Math.min(4,queue.length)},()=>worker()));
   baseMembers=[...collected.values()];
   if(roleFailures.length&&baseMembers.length)warnings=roleFailures.slice(0,4);
   if(!baseMembers.length&&roleFailures.length)throw new Error("Could not load any eligible role members. "+roleFailures.slice(0,2).join(" | "));
   DIRECTORY_CACHE.set(cacheKey,{members:baseMembers,savedAt:Date.now()});
  }
  const members=baseMembers.map(m=>({...m,isCurrentUser:String(m.id)===currentId}));
  if(!members.some(m=>m.id===currentId)){
   members.push({id:currentId,username:session.profile.username||"Roblox User",displayName:session.profile.displayName||session.profile.username||"Roblox User",role:String(access.roleName||"Verified member"),roleRank:Number(access.rank)||0,isCurrentUser:true});
  }
  members.sort((a,b)=>Number(Boolean(b.isCurrentUser))-Number(Boolean(a.isCurrentUser))||b.roleRank-a.roleRank||a.username.localeCompare(b.username));
  const missing=members.filter(m=>!m.avatar);
  for(let i=0;i<missing.length;i+=100){
   const batch=missing.slice(i,i+100);
   try{
    const thumbs=await getJson("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(m=>m.id).join(","));
    const map=new Map((thumbs.data||[]).map(x=>[String(x.targetId),x.imageUrl]));
    for(const m of batch)m.avatar=map.get(m.id)||"";
   }catch(error){warnings.push("Some avatars are temporarily unavailable.");}
  }
  DIRECTORY_CACHE.set(cacheKey,{members:members.map(({isCurrentUser,...m})=>m),savedAt:Date.now()});
  return send(res,200,{members,total:members.length,groupId:GROUP_ID,currentUserId:currentId,currentUserRole:access.roleName,partial:warnings.length>0,warnings:[...new Set(warnings)]});
 }catch(error){
  console.error("Roblox management directory failed:",error);
  return send(res,error.status||502,{error:"The management directory could not sync with Roblox.",detail:error.message});
 }
};
