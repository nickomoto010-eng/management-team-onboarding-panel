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
 const userIdString=encodeURIComponent(String(userId));
 const requestJson=async(url,label)=>{
  const response=await fetch(url,{headers:{Accept:"application/json","User-Agent":"RandomSupermarketManagementPanel/1.0"}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
   const error=new Error(label+" failed ("+response.status+"): "+(data.errors?.[0]?.message||data.message||"Roblox API request failed."));
   error.status=response.status;
   throw error;
  }
  return data;
 };

 // Use Roblox's public user-group endpoint. This avoids requiring an
 // Open Cloud API key just to confirm a member's own group membership.
 const membershipData=await requestJson(
  "https://groups.roblox.com/v2/users/"+userIdString+"/groups/roles",
  "Roblox group membership lookup"
 );
 const memberships=Array.isArray(membershipData.data)?membershipData.data:[];
 const membership=memberships.find(item=>String(item.group?.id||"")===groupId);
 if(!membership){
  return {id:groupId,name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false,roleName:"Not a group member"};
 }

 const memberRole=membership.role||{};
 const roleName=String(memberRole.name||"Unknown role");
 const memberRank=Number(memberRole.rank);
 if(!Number.isFinite(memberRank)){
  throw new Error("Roblox confirmed your group membership but did not return a valid role rank.");
 }

 // Read the group's public role list to obtain the exact numeric rank
 // thresholds for Store Assistant, Store Manager, and Staffing Department.
 const roleData=await requestJson(
  "https://groups.roblox.com/v1/groups/"+encodeURIComponent(groupId)+"/roles",
  "Roblox group role lookup"
 );
 const roles=Array.isArray(roleData.roles)?roleData.roles:[];
 const findRole=name=>roles.find(role=>String(role.name||"").trim().toLowerCase()===name.toLowerCase());
 const assistant=findRole("Store Assistant");
 const manager=findRole("Store Manager");
 const hr=findRole("Staffing Department");
 if(!assistant)throw new Error('Could not find the exact group role "Store Assistant" in Roblox group '+groupId+".");
 if(!manager)throw new Error('Could not find the exact group role "Store Manager" in Roblox group '+groupId+".");
 if(!hr)throw new Error('Could not find the exact group role "Staffing Department" in Roblox group '+groupId+".");

 const assistantRank=Number(assistant.rank);
 const managerRank=Number(manager.rank);
 const hrRank=Number(hr.rank);
 if(![assistantRank,managerRank,hrRank].every(Number.isFinite)){
  throw new Error("Roblox returned an invalid rank for one of the access threshold roles.");
 }
 const isAtOrAbove=threshold=>memberRank>=threshold;
 return {
  id:groupId,
  name:"Random Supermarket",
  verified:true,
  isStaff:isAtOrAbove(assistantRank),
  isManagement:isAtOrAbove(managerRank),
  isHrOrAbove:isAtOrAbove(hrRank),
  roleName,
  rank:memberRank
 };
}
module.exports={crypto,OAUTH,GROUP_ID,required,b64,signed,unsign,cookie,clearCookie,cookies,encrypt,decrypt,redirectUri,roblox,openCloud,getGroupAccess};
