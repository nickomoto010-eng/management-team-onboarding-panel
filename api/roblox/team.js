const {cookies,decrypt,getGroupAccess}=require("../_lib/roblox");
module.exports=async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).json({error:"Method not allowed."});}
  try{
    const session=decrypt(cookies(req).mtp_session);
    if(!session||!session.profile?.id)return res.status(401).json({error:"Roblox sign-in required."});
    const access=await getGroupAccess(session.profile.id);
    if(!access.verified||!(access.isMr||access.isHr||access.isPresidential))return res.status(403).json({error:"Verified management team access is required."});
  }catch(error){console.error("Management directory access check failed:",error);return res.status(503).json({error:"Could not verify management directory access. Please retry."});}
  const GROUP_ID="188626462";
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const get=async url=>{
    let lastError;
    for(let attempt=0;attempt<4;attempt++){
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),12000);
      try{
        const response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/1.0"},signal:controller.signal});
        const raw=await response.text();
        let data={};
        try{data=raw?JSON.parse(raw):{};}catch{}
        if(response.ok)return data;
        const message=data.errors?.[0]?.message||data.message||"Roblox API request failed.";
        const error=new Error("Roblox API returned "+response.status+": "+message);
        error.status=response.status;
        lastError=error;
        if(response.status!==429&&response.status<500)throw error;
        const retryAfter=Number(response.headers.get("retry-after"));
        await sleep(Number.isFinite(retryAfter)&&retryAfter>0?Math.min(retryAfter*1000,5000):500*(attempt+1));
      }catch(error){
        lastError=error;
        if(error.status&&error.status!==429&&error.status<500)throw error;
        if(attempt<3)await sleep(500*(attempt+1));
      }finally{
        clearTimeout(timer);
      }
    }
    throw lastError||new Error("Roblox did not respond after several attempts.");
  };
  try{
    const roleData=await get("https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles");
    const allRoles=Array.isArray(roleData.roles)?roleData.roles:[];
    const assistant=allRoles.find(role=>String(role.name||"").trim().toLowerCase()==="store assistant");
    if(!assistant)throw new Error("The Store Assistant rank could not be found in the Roblox group roles.");
    const assistantRank=Number(assistant.rank);
    const roles=allRoles.filter(role=>Number(role.rank)>=assistantRank).sort((a,b)=>Number(a.rank)-Number(b.rank));
    const people=new Map();
    for(const role of roles){
      let cursor="";
      let pageCount=0;
      do{
        const url="https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles/"+role.id+"/users?limit=100&sortOrder=Asc"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
        const page=await get(url);
        for(const item of page.data||[]){
          const u=item.user||item;
          const id=String(u.userId||u.id||"");
          if(/^\d+$/.test(id)&&!people.has(id)){
            people.set(id,{id,username:u.username||"Roblox User",displayName:u.displayName||u.username||"Roblox User",role:role.name});
          }
        }
        cursor=page.nextPageCursor||"";
        pageCount++;
        if(pageCount>100)throw new Error("Roblox returned too many pages for the "+role.name+" rank; directory loading was stopped safely.");
      }while(cursor);
    }
    const members=[...people.values()];
    for(let i=0;i<members.length;i+=100){
      const batch=members.slice(i,i+100);
      try{
        const thumbs=await get("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(x=>x.id).join(","));
        const map=new Map((thumbs.data||[]).map(x=>[String(x.targetId),x.imageUrl]));
        for(const member of batch)member.avatar=map.get(member.id)||"";
      }catch(error){
        console.warn("Roblox avatar lookup failed; continuing without avatars:",error.message);
        for(const member of batch)member.avatar="";
      }
    }
    return res.status(200).json({members,total:members.length,groupId:GROUP_ID});
  }catch(error){
    console.error("Roblox management directory failed:",error);
    return res.status(502).json({error:"Roblox could not finish loading the Random Supermarket staff directory. Please retry in a moment.",detail:error.message});
  }
}