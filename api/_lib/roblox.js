const crypto = require("node:crypto");
const OAUTH = "https://apis.roblox.com/oauth/v1";
const GROUP_ID = "188626462";
function required(name){const v=process.env[name];if(!v)throw new Error(name+" is not configured in Vercel.");return v;}
function b64(v){return Buffer.from(v).toString("base64url");}
function secret(){return required("SESSION_SECRET");}
function sign(value){return crypto.createHmac("sha256",secret()).update(value).digest("base64url");}
function signed(value){const body=b64(JSON.stringify(value));return body+"."+sign(body);}
function unsign(value){if(!value)return null;const [body,mac]=value.split(".");if(!body||!mac)return null;const expected=Buffer.from(sign(body));const actual=Buffer.from(mac);if(expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual))return null;try{return JSON.parse(Buffer.from(body,"base64url").toString());}catch{return null;}}
function cookie(res,name,value,maxAge){res.setHeader("Set-Cookie",name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+maxAge);}
function clearCookie(res,name){res.setHeader("Set-Cookie",name+"=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");}
function cookies(req){return Object.fromEntries((req.headers.cookie||"").split(";").map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf("=");return [x.slice(0,i),x.slice(i+1)]}));}
function encrypt(value){const key=crypto.createHash("sha256").update(secret()).digest();const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv("aes-256-gcm",key,iv);const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return [iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),data.toString("base64url")].join(".");}
function decrypt(value){try{const [iv,tag,data]=value.split(".");const key=crypto.createHash("sha256").update(secret()).digest();const decipher=crypto.createDecipheriv("aes-256-gcm",key,Buffer.from(iv,"base64url"));decipher.setAuthTag(Buffer.from(tag,"base64url"));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,"base64url")),decipher.final()]).toString());}catch{return null;}}
function redirectUri(){return required("ROBLOX_REDIRECT_URI");}
async function roblox(path,options={}){const r=await fetch(OAUTH+path,options);const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error_description||data.message||"Roblox request failed ("+r.status+")");return data;}
module.exports={crypto,OAUTH,GROUP_ID,required,b64,signed,unsign,cookie,clearCookie,cookies,encrypt,decrypt,redirectUri,roblox};
