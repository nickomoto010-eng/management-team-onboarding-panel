const crypto = require("node:crypto");
const OAUTH = "https://apis.roblox.com/oauth/v1";
const GROUP_ID = "188626462";
function required(name){const v=process.env[name];if(!v)throw new Error(name+" is not configured in Vercel.");return v;}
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
function redirectUri(){return required("ROBLOX_REDIRECT_URI");}
async function roblox(path,options={}){const r=await fetch(OAUTH+path,options);const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error_description||data.message||"Roblox request failed ("+r.status+")");return data;}
async function openCloud(path){
 const key=required("ROBLOX_API_KEY");
 const r=await fetch("https://apis.roblox.com"+path,{headers:{"x-api-key":key,"Accept":"application/json"}});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){const e=new Error(data.message||data.error||"Roblox Open Cloud request failed ("+r.status+")");e.status=r.status;throw e;}
 return data;
}
async function getGroupAccess(userId){
 const groupId=String(process.env.ROBLOX_GROUP_ID||GROUP_ID);
 const rawUserId=String(userId??"").trim();
 if(!/^\d+$/.test(rawUserId))throw new Error("The signed-in Roblox account returned an invalid numeric user ID. Please sign out and reconnect Roblox.");
 const userIdString=encodeURIComponent(rawUserId);
 const requestJson=async(url,label)=>{
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
   try{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    let response;
    try{response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/1.0"},signal:controller.signal});}
    finally{clearTimeout(timer);}
    const data=await response.json().catch(()=>({}));
    if(response.ok)return data;
    const error=new Error(label+" failed ("+response.status+"): "+(data.errors?.[0]?.message||data.message||"Roblox API request failed."));
    error.status=response.status;
    lastError=error;
    if(response.status!==429&&response.status<500)throw error;
   }catch(error){
    lastError=error;
    if(error.status&&error.status!==429&&error.status<500)throw error;
   }
   if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
  }
  throw lastError||new Error(label+" failed: Roblox did not respond. Please try again.");
 };
 const membershipData=await requestJson(
  "https://groups.roblox.com/v2/users/"+userIdString+"/groups/roles",
  "Roblox group membership lookup"
 );
 const memberships=Array.isArray(membershipData.data)?membershipData.data:[];
 const membership=memberships.find(item=>String(item.group?.id||"")===groupId);
 if(!membership){
  return {id:groupId,name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false,isMr:false,isHr:false,isPresidential:false,isPresidentOrAbove:false,roleName:"Not a group member"};
 }
 const memberRole=membership.role||{};
 const roleName=String(memberRole.name||"Unknown role").trim();
 const memberRank=Number(memberRole.rank);
 if(!Number.isFinite(memberRank))throw new Error("Roblox confirmed your group membership but did not return a valid role rank.");
 const normalizedRole=roleName.toLowerCase();
 // Group-role metadata is useful for rank thresholds, but it must not block
 // verification of a member whose membership endpoint already confirmed them.
 let roles=[];
 try{
  const roleData=await requestJson(
   "https://groups.roblox.com/v1/groups/"+encodeURIComponent(groupId)+"/roles",
   "Roblox group role lookup"
  );
  roles=Array.isArray(roleData.roles)?roleData.roles:[];
 }catch(error){
  console.warn("Roblox role metadata unavailable; using the verified membership role name:",error.message);
 }
 const findRole=name=>roles.find(role=>String(role.name||"").trim().toLowerCase()===name.toLowerCase());
 const assistant=findRole("Store Assistant");
 const director=findRole("Store Director");
 const assistantRank=Number(assistant?.rank);
 const directorRank=Number(director?.rank);
 // If either MR boundary is missing, deny MR classification only; do not
 // accidentally deny Presidential access to the President or higher ranks.
 const hasValidMrThreshold=Number.isFinite(assistantRank)&&Number.isFinite(directorRank)&&assistantRank<=directorRank;
 const presidentRole=findRole("President");
 const presidentRank=Number(presidentRole?.rank);
 const isPresidentOrAbove=normalizedRole==="president"||(!!presidentRole&&Number.isFinite(presidentRank)&&memberRank>=presidentRank);
 const isPresidential=normalizedRole==="vice president"||isPresidentOrAbove;
 const isMr=hasValidMrThreshold&&memberRank>=assistantRank&&memberRank<=directorRank;
 const hrDashboardRoles=new Set(["store executive","senior executive staffing","staffing department"]);
 const isHr=hrDashboardRoles.has(normalizedRole);
 return {
  id:groupId,
  name:"Random Supermarket",
  verified:true,
  isMr,
  isHr,
  isPresidential,
  isPresidentOrAbove,
  isStaff:isMr||isHr||isPresidential,
  isManagement:isMr||isPresidential,
  isHrOrAbove:isHr||isPresidential,
  roleName,
  rank:memberRank
 };
}
module.exports={crypto,OAUTH,GROUP_ID,required,b64,signed,unsign,cookie,clearCookie,cookies,encrypt,decrypt,redirectUri,roblox,openCloud,getGroupAccess};
