const crypto = require("node:crypto");
const OAUTH = "https://apis.roblox.com/oauth/v1";
const GROUP_ID = "188626462";
function required(name){const v=process.env[name];if(!v)throw new Error(name+" is not configured in Vercel.");if(name==="SUPABASE_URL"){try{const url=new URL(String(v).trim());if(url.protocol!=="https:")throw new Error("HTTPS is required.");url.pathname="";url.search="";url.hash="";return url.origin;}catch{throw new Error("SUPABASE_URL must be the HTTPS Supabase project URL, such as https://PROJECT.supabase.co. A REST path or table name may also be pasted; it will be normalized to the project root.");}}return v;}
function b64(v){return Buffer.from(v).toString("base64url");}
function secret(){return required("SESSION_SECRET");}
function sign(value){return crypto.createHmac("sha256",secret()).update(value).digest("base64url");}
function signed(value){const body=b64(JSON.stringify(value));return body+"."+sign(body);}
function unsign(value){if(!value)return null;const [body,mac]=value.split(".");if(!body||!mac)return null;const expected=Buffer.from(sign(body));const actual=Buffer.from(mac);if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return null;try{return JSON.parse(Buffer.from(body,"base64url").toString());}catch{return null;}}
function appendSetCookie(res,value){const current=res.getHeader("Set-Cookie");const values=current?(Array.isArray(current)?current:[current]):[];res.setHeader("Set-Cookie",[...values,value]);}
function cookie(res,name,value,maxAge){appendSetCookie(res,name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+maxAge);}
function clearCookie(res,name){appendSetCookie(res,name+"=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");}
function cookies(req){return Object.fromEntries((req.headers.cookie||"").split(";").map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf("=");return [x.slice(0,i),x.slice(i+1)]}));}
function encrypt(value){const key=crypto.createHash("sha256").update(secret()).digest();const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv("aes-256-gcm",key,iv);const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return [iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),data.toString("base64url")].join(".");}
function decrypt(value){try{const [iv,tag,data]=value.split(".");const key=crypto.createHash("sha256").update(secret()).digest();const decipher=crypto.createDecipheriv("aes-256-gcm",key,Buffer.from(iv,"base64url"));decipher.setAuthTag(Buffer.from(tag,"base64url"));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,"base64url")),decipher.final()]).toString());}catch{return null;}}
function redirectUri(){return required("ROBLOX_REDIRECT_URI").trim();}
async function roblox(path,options={}){const r=await fetch(OAUTH+path,options);const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error_description||data.message||"Roblox request failed ("+r.status+")");return data;}
async function openCloud(path){
 const key=required("ROBLOX_API_KEY");
 const r=await fetch("https://apis.roblox.com"+path,{headers:{"x-api-key":key,"Accept":"application/json"}});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){const e=new Error(data.message||data.error||"Roblox Open Cloud request failed ("+r.status+")");e.status=r.status;throw e;}
 return data;
}
async function getGroupAccess(userId,username=""){
 let resolvedUserId=String(userId??"").trim();
 const groupId=GROUP_ID; // Always verify against the confirmed Random Supermarket group.
 const rawUserId=String(userId??"").trim();
 if(!/^\d+$/.test(rawUserId))throw new Error("The signed-in Roblox account returned an invalid numeric user ID. Please sign out and reconnect Roblox.");
 const userIdString=encodeURIComponent(rawUserId);
 // Resolve the OAuth subject to Roblox's canonical public platform user ID.
 // Roblox OAuth subject IDs are not always accepted by the legacy Groups API.
 if(!String(username||"").trim()){
  try{
   const profileResponse=await fetch("https://users.roblox.com/v1/users/"+encodeURIComponent(rawUserId),{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/3.2"}});
   const profileData=await profileResponse.json().catch(()=>({}));
   if(profileResponse.ok)username=String(profileData.name||"").trim();
  }catch(error){console.warn("Could not resolve Roblox username from OAuth subject:",error.message);}
 }
 const requestJson=async(url,label)=>{
  let lastError;
  for(let attempt=0;attempt<2;attempt++){
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),5000);
   try{
    const response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/1.0"},signal:controller.signal});
    const data=await response.json().catch(()=>({}));
    if(response.ok)return data;
    const error=new Error(label+" failed ("+response.status+"): "+(data.errors?.[0]?.message||data.message||"Roblox API request failed."));
    error.status=response.status;lastError=error;
    if(response.status!==429&&response.status<500)throw error;
    const retryAfter=Number(response.headers.get("retry-after"));
    if(attempt<1)await new Promise(resolve=>setTimeout(resolve,Number.isFinite(retryAfter)&&retryAfter>0?Math.min(retryAfter*1000,1000):350));
   }catch(error){
    lastError=error;
    if(error.status&&error.status!==429&&error.status<500)throw error;
    if(attempt<1)await new Promise(resolve=>setTimeout(resolve,350));
   }finally{clearTimeout(timer);}
  }
  throw lastError||new Error(label+" failed: Roblox did not respond after several attempts.");
 };
 const lookupMembership=async(id)=>{
  const encoded=encodeURIComponent(String(id));
  try{
   const data=await requestJson("https://groups.roblox.com/v2/users/"+encoded+"/groups/roles","Roblox v2 group membership lookup");
   if(!Array.isArray(data.data))throw new Error("Roblox v2 group membership response was incomplete.");
   return data;
  }catch(v2Error){
   console.warn("Roblox v2 group lookup failed; trying v1:",v2Error.message);
   try{
    const data=await requestJson("https://groups.roblox.com/v1/users/"+encoded+"/groups/roles","Roblox v1 group membership fallback");
    if(!Array.isArray(data.data))throw new Error("Roblox v1 group membership response was incomplete.");
    return data;
   }catch(v1Error){
    const combined=new Error("Roblox group membership lookup failed. v2: "+v2Error.message+"; v1: "+v1Error.message);
    combined.status=v1Error.status||v2Error.status;
    throw combined;
   }
  }
 };
 let membershipData;
 try{
  membershipData=await lookupMembership(rawUserId);
 }catch(primaryError){
  // Some Roblox OAuth app identities can differ from the platform-wide user ID
  // expected by legacy Groups endpoints. Resolve the current OAuth username
  // to its canonical Roblox user ID, then retry both membership endpoints.
  const canonicalUsername=String(username||"").trim();
  if(!canonicalUsername||!/invalid|does not exist|not found|user.*exist|unknown user|could not find user/i.test(primaryError.message||""))throw primaryError;
  try{
   const response=await fetch("https://users.roblox.com/v1/usernames/users",{
    method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({usernames:[canonicalUsername],excludeBannedUsers:false})
   });
   const resolved=await response.json().catch(()=>({}));
   const canonicalId=String(resolved.data?.[0]?.id||"");
   if(!response.ok||!/^\d+$/.test(canonicalId)||canonicalId===rawUserId)throw primaryError;
   console.warn("Resolved OAuth Roblox identity to canonical platform user ID; retrying group membership.");
   resolvedUserId=canonicalId;
   membershipData=await lookupMembership(canonicalId);
  }catch(resolveError){
   if(resolveError===primaryError)throw primaryError;
   throw new Error(primaryError.message+"; canonical username lookup also failed: "+resolveError.message);
  }
 }
 const memberships=membershipData.data;
 const membership=memberships.find(item=>String(item.group?.id??item.groupId??item.id??"")===groupId);
 if(!membership){
  return {id:groupId,name:"Random Supermarket",verified:false,isGroupMember:false,isStaff:false,isManagement:false,isHrOrAbove:false,isMr:false,isHr:false,isPresidential:false,isPresidentOrAbove:false,roleName:"Not a group member"};
 }
 // Roblox group memberships can return a single legacy role or a multi-role array.
 const roleCandidates=[];
 if(Array.isArray(membership.roles))roleCandidates.push(...membership.roles);
 if(membership.role)roleCandidates.push(membership.role);
 if(membership.groupRole)roleCandidates.push(membership.groupRole);
 const normalizedCandidates=roleCandidates.map(item=>item?.role||item).filter(item=>item&&typeof item==="object");
 const uniqueRoles=[];
 const seenRoles=new Set();
 for(const role of normalizedCandidates){
  const key=String(role.id??role.roleId??role.name??"").toLowerCase();
  if(key&&!seenRoles.has(key)){seenRoles.add(key);uniqueRoles.push(role);}
 }
 const memberRole=uniqueRoles[0]||{};
 const roleName=String(memberRole.name||membership.roleName||membership.name||"Unknown role").trim();
 const memberRank=Number(memberRole.rank??membership.rank);
 const normalizedRole=roleName.toLowerCase();
 if(!roleName||roleName==="Unknown role")throw new Error("Roblox confirmed the group membership but did not include a readable role. Please retry in a moment.");
 // Role metadata is only used for dashboard classification; a metadata outage
 // must never turn an already-confirmed group member into a verification failure.
 let roles=[];
 try{
  const roleData=await requestJson("https://groups.roblox.com/v1/groups/"+groupId+"/roles","Roblox group role lookup");
  roles=Array.isArray(roleData.roles)?roleData.roles:[];
 }catch(error){console.warn("Roblox role metadata unavailable; using the returned membership roles:",error.message);}
 const findRole=name=>roles.find(role=>String(role.name||"").trim().toLowerCase()===name.toLowerCase());
 const assistant=findRole("Store Assistant");
 const storeManager=findRole("Store Manager");
 const director=findRole("Store Director");
 const staffingAspirant=findRole("Staffing Aspirant");
 const staffingColead=findRole("Staffing Co-lead")||findRole("Staffing Co Lead");
 const staffingColeadRank=Number(staffingColead?.rank);
 const isStaffingColeadOrAbove=Number.isFinite(staffingColeadRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=staffingColeadRank);

 const assistantRank=Number(assistant?.rank),storeManagerRank=Number(storeManager?.rank),staffingAspirantRank=Number(staffingAspirant?.rank),directorRank=Number(director?.rank);
 const hasValidMrThreshold=Number.isFinite(assistantRank)&&Number.isFinite(directorRank)&&assistantRank!==directorRank;
 const mrMinRank=hasValidMrThreshold?Math.min(assistantRank,directorRank):null;
 const mrMaxRank=hasValidMrThreshold?Math.max(assistantRank,directorRank):null;
 const presidentialRoles=new Set(["vice president","president","vice chairman","chairman","store chairman","chief executive officer","chief administrative officer","chief administative officer","chief operating officer","chief operations officer"]);
 const hrDashboardRoles=new Set(["staffing department","staffing lead","staffing co-lead","staffing co lead","senior executive","senior executive staffing"]);
 const memberRoleNames=new Set([normalizedRole,...uniqueRoles.map(role=>String(role.name||"").trim().toLowerCase())]);
 const isPresidentOrAbove=[...presidentialRoles].some(name=>memberRoleNames.has(name));
 const isPresidential=isPresidentOrAbove;
 const quotaMrRoles=new Set(["staffing aspirant","relations aspirant","head of engineers"]);
 const isMr=uniqueRoles.some(role=>{const rank=Number(role.rank);const name=String(role.name||"").trim().toLowerCase();return name==="store assistant"||name==="store director"||quotaMrRoles.has(name)||(hasValidMrThreshold&&Number.isFinite(rank)&&rank>=mrMinRank&&rank<=mrMaxRank);});
 const isHr=[...hrDashboardRoles].some(name=>memberRoleNames.has(name));
 // Only the approved MR, HR, and Presidential role sets can enter the staff portal.
 return {
  id:groupId,
  robloxUserId:resolvedUserId,
  name:"Random Supermarket",
  verified:isMr||isHr||isPresidential||(Number.isFinite(staffingAspirantRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=staffingAspirantRank)),
  isGroupMember:true,
  isMr,
  isHr,
  isPresidential,
  isPresidentOrAbove,
  isStaff:isMr||isHr||isPresidential||(Number.isFinite(staffingAspirantRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=staffingAspirantRank)),
  isManagement:isMr||isPresidential,
  isHrOrAbove:isHr||isPresidential,
  roleName,
  rank:Number.isFinite(memberRank)?memberRank:null,
  isStoreAssistantOrAbove:Number.isFinite(assistantRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=assistantRank),
  isStoreManagerOrAbove:isPresidential||(Number.isFinite(storeManagerRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=storeManagerRank)),
  isStaffingAspirantOrAbove:isPresidential||(Number.isFinite(staffingAspirantRank)&&uniqueRoles.some(role=>Number.isFinite(Number(role.rank))&&Number(role.rank)>=staffingAspirantRank)),
  isStaffingColeadOrAbove:isStaffingColeadOrAbove||isPresidential,
  roles:uniqueRoles.map(role=>({id:role.id??null,name:String(role.name||"").trim(),rank:Number.isFinite(Number(role.rank))?Number(role.rank):null}))
 };
}
module.exports={crypto,OAUTH,GROUP_ID,required,b64,signed,unsign,cookie,clearCookie,cookies,encrypt,decrypt,redirectUri,roblox,openCloud,getGroupAccess};
