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
 const groupId=process.env.ROBLOX_GROUP_ID||GROUP_ID;
 const filter=encodeURIComponent("user == 'users/"+String(userId)+"'");
 const memberships=await openCloud("/cloud/v2/groups/"+groupId+"/memberships?filter="+filter+"&maxPageSize=10");
 const membership=(memberships.groupMemberships||memberships.memberships||[])[0];
 if(!membership)return {id:groupId,name:"Random Supermarket",verified:false,isStaff:false,isManagement:false,isHrOrAbove:false,roleName:"Not a group member"};
 const rolePath=membership.role||membership.rolePath||"";
 const roleId=String(rolePath).split("/").pop();
 const rolesData=await openCloud("/cloud/v2/groups/"+groupId+"/roles?maxPageSize=20");
 const roles=rolesData.groupRoles||rolesData.roles||[];
 const role=roles.find(x=>String(x.id||"")===roleId||String(x.path||"").endsWith("/"+roleId));
 if(!role)throw new Error("Your group membership was found, but Roblox did not return its role. Check the API key's group:read permission.");
 const roleName=role.displayName||role.name||"Unknown role";
 const rank=Number(role.rank||0);
 const getRank=name=>{const x=roles.find(r=>(r.displayName||r.name||"").toLowerCase()===name.toLowerCase());return x?Number(x.rank||0):null;};
 const assistant=getRank("Store Assistant");
 const manager=getRank("Store Manager");
 const hr=getRank("Staffing Department");
 if(assistant===null)throw new Error('Could not find the exact group role "Store Assistant".');
 if(manager===null)throw new Error('Could not find the exact group role "Store Manager".');
 if(hr===null)throw new Error('Could not find the exact group role "Staffing Department".');
 return {id:groupId,name:"Random Supermarket",verified:true,isStaff:rank>=assistant,isManagement:rank>=manager,isHrOrAbove:rank>=hr,roleName,rank};
}
module.exports={crypto,OAUTH,GROUP_ID,required,b64,signed,unsign,cookie,clearCookie,cookies,encrypt,decrypt,redirectUri,roblox,openCloud,getGroupAccess};
