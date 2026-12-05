export default async function handler(req,res){
  res.setHeader("Cache-Control","s-maxage=300, stale-while-revalidate=600");
  const GROUP_ID="188626462";
  try{
    const get=async url=>{const r=await fetch(url,{headers:{Accept:"application/json"}});if(!r.ok)throw new Error("Roblox API returned "+r.status);return r.json();};
    const roleData=await get("https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles");
    const roles=(roleData.roles||[]).filter(r=>Number(r.rank)>=Number((roleData.roles||[]).find(x=>x.name==="Store Assistant")?.rank??255));
    const people=new Map();
    for(const role of roles){
      let cursor="";
      do{
        const url="https://groups.roblox.com/v1/groups/"+GROUP_ID+"/roles/"+role.id+"/users?limit=100&sortOrder=Asc"+(cursor?"&cursor="+encodeURIComponent(cursor):"");
        const page=await get(url);
        for(const item of page.data||[]){
          const u=item.user||item;
          if(u.userId&&!people.has(String(u.userId)))people.set(String(u.userId),{id:String(u.userId),username:u.username||"Roblox User",displayName:u.displayName||u.username||"Roblox User",role:role.name});
        }
        cursor=page.nextPageCursor||"";
      }while(cursor);
    }
    const members=[...people.values()];
    for(let i=0;i<members.length;i+=100){
      const batch=members.slice(i,i+100);
      const thumbs=await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?size=150x150&format=Png&isCircular=true&userIds="+batch.map(x=>x.id).join(","));
      if(thumbs.ok){const data=await thumbs.json();const map=new Map((data.data||[]).map(x=>[String(x.targetId),x.imageUrl]));for(const m of batch)m.avatar=map.get(m.id)||"";}
    }
    res.status(200).json({members,total:members.length,groupId:GROUP_ID});
  }catch(error){res.status(502).json({error:"Could not load the Roblox management directory.",detail:error.message});}
}