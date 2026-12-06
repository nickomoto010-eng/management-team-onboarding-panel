const {cookies,decrypt,getGroupAccess,required}=require("../_lib/roblox");
function send(res,status,payload){return res.status(status).json(payload);}
function bodyObject(value){return value&&typeof value==="object"&&!Array.isArray(value)?value:{};}
function clean(value,max=500){return String(value??"").trim().slice(0,max);}
module.exports=async function(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method))return send(res,405,{error:"Method not allowed"});
 try{
  const session=decrypt(cookies(req).mtp_session);
  if(!session||!session.profile?.id)return send(res,401,{error:"Roblox sign-in required."});
  const access=await getGroupAccess(session.profile.id);
  if(!access.verified)return send(res,403,{error:"Verified Random Supermarket group membership is required."});
  const userId=String(session.profile.id);
  const userName=clean(session.profile.displayName||session.profile.username||"Roblox User",64);
  const isPresident=access.isPresidentOrAbove===true;
  const isMr=access.isMr===true;
  const isHr=access.isHr===true||access.isHrOrAbove===true;
  const isManagementMember=isMr||isHr||access.isPresidential===true||isPresident;
  if(req.method==="GET"&&!isPresident&&!isMr&&!isHr&&access.isPresidential!==true&&access.isStaffingAspirantOrAbove!==true)return send(res,403,{error:"Verified management or Staffing Aspirant rank and above is required for the shift workspace."});
  const base=required("SUPABASE_URL").replace(/\/+$/,"");
  const key=required("SUPABASE_SERVICE_ROLE_KEY");
  const headers={apikey:key,Authorization:"Bearer "+key,Accept:"application/json","Content-Type":"application/json"};
  const missingTables=[];
  const request=async(path,options={})=>{
   const response=await fetch(base+"/rest/v1/"+path,{...options,headers:{...headers,...options.headers}});
   const raw=await response.text();let data={};try{data=raw?JSON.parse(raw):{}}catch{}
   if(!response.ok){
    const message=data.message||data.hint||data.details||"Operations database request failed ("+response.status+").";
    if((options.method||"GET")==="GET"&&response.status===404&&/Could not find the table/i.test(message)){
     missingTables.push(path.split("?")[0]);
     return [];
    }
    const error=new Error(message);error.status=response.status;throw error;
   }
   return data;
  };
  const writeLog=async(eventType,department,target,status,details)=>{
   const row={actor_id:userId,actor_name:userName,actor_role:access.roleName,department,event_type:eventType,target,status,details,created_at:new Date().toISOString()};
   return request("management_activity_logs",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(row)});
  };
  if(req.method==="GET"){
   if(isHr&&!isPresident){
    const [hrLoas,shifts,quotas,requests,logs,legacyAudit,hrAudit,hrVotes,applications]=await Promise.all([
     request("management_hr_loa_requests?select=*&requester_id=eq."+encodeURIComponent(userId)+"&order=created_at.desc&limit=150"),
     request("management_shift_logs?select=*&order=shift_date.desc,created_at.desc&limit=200"),
     request("management_quota_records?select=user_id,username,role_name,quota_week,normal_progress,alternative_progress,updated_at&order=updated_at.desc&limit=500"),
     request("management_mr_requests?select=*&order=created_at.desc&limit=150"),
     request("management_activity_logs?select=*&order=created_at.desc&limit=150"),
     request("presidential_audit_logs?select=id,actor_id,actor_name,actor_role,event_type,target,details,created_at&order=created_at.desc&limit=100"),
     request("application_audit_logs?select=*&order=created_at.desc&limit=150"),
     request("application_votes?select=*&order=created_at.desc&limit=200"),
     request("applications?select=id,application_type,roblox_user_id,roblox_username,discord_username,status,created_at&order=created_at.desc&limit=200")
    ]);
    const hrEntries=hrAudit.map(item=>({id:"hr-"+item.id,actor_id:item.actor_user_id,actor_name:item.actor_username,actor_role:item.actor_role,event_type:item.action,target:item.application_id,department:"HR",status:"Recorded",details:JSON.stringify(item.details||{}),created_at:item.created_at}));
    const voteEntries=hrVotes.map(item=>({id:"vote-"+item.id,actor_id:item.reviewer_user_id,actor_name:item.reviewer_username,actor_role:item.reviewer_role,event_type:"Application vote · "+item.vote,target:item.application_id,department:"HR",status:item.vote==="approve"?"Accepted vote":"Rejected vote",details:"HR application review vote recorded.",created_at:item.created_at}));
    const combinedLogs=[...logs,...legacyAudit.map(item=>({...item,department:"Presidential",status:"Recorded"})),...hrEntries,...voteEntries].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)).slice(0,300);
    return send(res,200,{logs:combinedLogs,requests,shifts,quotas,hrLoas,applications,canReviewHrLoa:false,viewerRole:access.roleName,warnings:missingTables});
   }
   if(!isPresident){
    const [requests,shifts]=await Promise.all([
     request("management_mr_requests?select=id,request_type,start_date,end_date,reason,status,review_note,created_at,reviewed_at&requester_id=eq."+encodeURIComponent(userId)+"&order=created_at.desc&limit=30"),
     request("management_shift_logs?select=*&order=shift_date.desc,created_at.desc&limit=200")
    ]);
    return send(res,200,{requests,shifts,viewerRole:access.roleName,warnings:missingTables});
   }
   const [logs,legacyAudit,hrAudit,hrVotes,requests,shifts,applications,quotas,hrLoas]=await Promise.all([
    request("management_activity_logs?select=*&order=created_at.desc&limit=150"),
    request("presidential_audit_logs?select=id,actor_id,actor_name,actor_role,event_type,target,details,created_at&order=created_at.desc&limit=100"),
    request("application_audit_logs?select=*&order=created_at.desc&limit=150"),
    request("application_votes?select=*&order=created_at.desc&limit=200"),
    request("management_mr_requests?select=*&order=created_at.desc&limit=150"),
    request("management_shift_logs?select=*&order=created_at.desc&limit=150"),
    request("applications?select=id,application_type,roblox_user_id,roblox_username,discord_username,status,created_at&order=created_at.desc&limit=200"),
    request("management_quota_records?select=user_id,username,role_name,quota_week,normal_progress,alternative_progress,updated_at&order=updated_at.desc&limit=500"),
    request("management_hr_loa_requests?select=*&order=created_at.desc&limit=150")
   ]);
   const hrEntries=hrAudit.map(item=>({id:"hr-"+item.id,actor_id:item.actor_user_id,actor_name:item.actor_username,actor_role:item.actor_role,event_type:item.action,target:item.application_id,department:"HR",status:"Recorded",details:JSON.stringify(item.details||{}),created_at:item.created_at}));
   const voteEntries=hrVotes.map(item=>({id:"vote-"+item.id,actor_id:item.reviewer_user_id,actor_name:item.reviewer_username,actor_role:item.reviewer_role,event_type:"Application vote · "+item.vote,target:item.application_id,department:"HR",status:item.vote==="approve"?"Accepted vote":"Rejected vote",details:"HR application review vote recorded.",created_at:item.created_at}));
   const combinedLogs=[...logs,...legacyAudit.map(item=>({...item,department:"Presidential",status:"Recorded"})),...hrEntries,...voteEntries].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at)).slice(0,300);
   return send(res,200,{logs:combinedLogs,requests,shifts,applications,quotas,hrLoas,canReviewHrLoa:isPresident,viewerRole:access.roleName,warnings:missingTables});
  }
  const body=bodyObject(req.body),action=clean(body.action,40);
  if(action==="shift_claim"){
   const shiftType=body.shiftType==="Normal Shift"?"Normal Shift":body.shiftType==="Recruitment Shift"?"Recruitment Shift":"";
   if(!shiftType)return send(res,400,{error:"Choose a valid shift type."});
   if(shiftType==="Normal Shift"&&access.isStoreManagerOrAbove!==true)return send(res,403,{error:"Normal Shifts are available to Store Manager rank and above."});
   if(shiftType==="Recruitment Shift"&&access.isStaffingAspirantOrAbove!==true)return send(res,403,{error:"Recruitment Shifts are available to Staffing Aspirant rank and above."});
   const shiftDate=clean(body.shiftDate,10),timeSlot=clean(body.timeSlot,80);
   const offset=Number(body.timezoneOffsetMinutes);const localNow=new Date(Date.now()-(Number.isFinite(offset)?offset:0)*60000);const today=localNow.toISOString().slice(0,10);
   if(!shiftType||shiftDate!==today||!timeSlot)return send(res,400,{error:"Choose Normal Shift or Recruitment Shift, the current date, and a time slot."});
   const recent=await request("management_shift_logs?select=id,shift_date,time_slot,created_at,status&host_id=eq."+encodeURIComponent(userId)+"&order=created_at.desc&limit=30");
   const lastClaim=(recent||[]).find(x=>x.status!=="Hosted");
   if(lastClaim&&Date.now()-new Date(lastClaim.created_at).getTime()<30*60*1000){const elapsed=Date.now()-new Date(lastClaim.created_at).getTime();const remaining=Math.ceil((30*60*1000-elapsed)/60000);return send(res,429,{error:"You can submit another shift claim in about "+remaining+" minute(s). A 30-minute claim cooldown applies."});}
   if((recent||[]).some(x=>x.status==="Claimed"&&x.shift_date===shiftDate&&x.time_slot===timeSlot))return send(res,409,{error:"You already claimed this shift time slot."});
   const row={host_id:userId,host_name:userName,host_role:access.roleName,shift_type:shiftType,shift_date:shiftDate,time_slot:timeSlot,co_host:"",overseer:"",status:"Claimed",details:"Management shift claim submitted for HR oversight.",created_at:new Date().toISOString()};
   const saved=await request("management_shift_logs",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(row)});
   const item=Array.isArray(saved)?saved[0]:saved;
   await writeLog("Management shift claimed","Management",userName,"Pending",shiftType+" · "+shiftDate+" · "+timeSlot);
   return send(res,201,{shift:item});
  }
  if(action==="shift_decision"){
   if(!isHr&&!isPresident&&access.isPresidential!==true)return send(res,403,{error:"Verified HR or Presidential access is required to review shift claims."});
   const id=Number(body.shiftId),status=body.status==="Approved"?"Approved":body.status==="Denied"?"Denied":"";const nextStatus=status==="Approved"?"To be hosted":status;
   const note=clean(body.reviewNote,500);
   if(!Number.isInteger(id)||id<1||!status)return send(res,400,{error:"A valid shift and approval decision are required."});
   const query=new URLSearchParams({id:"eq."+id,status:"eq.Claimed",select:"*"});
   const found=await request("management_shift_logs?"+query.toString());
   if(!Array.isArray(found)||!found.length)return send(res,409,{error:"This shift claim is no longer pending or could not be found. Refresh the shift list."});
   const shift=found[0];
   const details=[clean(shift.details,350),nextStatus+" by "+userName+" ("+access.roleName+")"+(note?" · "+note:"")].filter(Boolean).join(" | ").slice(0,500);
   const updated=await request("management_shift_logs?"+query.toString(),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:nextStatus,details})});
   if(!Array.isArray(updated)||!updated.length)return send(res,409,{error:"This shift claim was already reviewed. Refresh the list."});
   const item=updated[0];
   await writeLog("Shift claim "+(status==="Approved"?"approved":"denied"),"Management",item.host_name,nextStatus,item.shift_type+" · "+item.shift_date+" · "+item.time_slot+" · Reviewed by "+userName);
   return send(res,200,{shift:item});
  }
  if(action==="shift_status"){
   if(!isHr&&!isPresident&&access.isPresidential!==true)return send(res,403,{error:"Verified HR or Presidential access is required to update shift status."});
   const id=Number(body.shiftId),status=["To be hosted","Hosting","Concluded"].includes(body.status)?body.status:"";
   if(!Number.isInteger(id)||id<1||!status)return send(res,400,{error:"Choose a valid shift and status."});
   const query=new URLSearchParams({id:"eq."+id,status:"in.(Approved,To be hosted,Hosting,Concluded)",select:"*"});
   const found=await request("management_shift_logs?"+query.toString());
   if(!Array.isArray(found)||!found.length)return send(res,409,{error:"Only approved shifts can have their hosting status changed. Refresh the list."});
   const previous=found[0];
   const details=[clean(previous.details,350),"Status set to "+status+" by "+userName+" ("+access.roleName+")"].filter(Boolean).join(" | ").slice(0,500);
   const updated=await request("management_shift_logs?"+query.toString(),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status,details})});
   if(!Array.isArray(updated)||!updated.length)return send(res,409,{error:"This shift was updated by someone else. Refresh the list."});
   const item=updated[0];
   await writeLog("Shift status updated","Management",item.host_name,status,item.shift_type+" · "+item.shift_date+" · "+item.time_slot+" · Updated by "+userName);
   return send(res,200,{shift:item});
  }
  if(action==="shift_role_claim"){
   const shiftId=Number(body.shiftId),role=body.role==="co_host"?"co_host":body.role==="overseer"?"overseer":"";
   if(!Number.isInteger(shiftId)||shiftId<1||!role)return send(res,400,{error:"Choose a valid shift and role."});
   const normalizedRole=String(access.roleName||"").trim().toLowerCase();
   const canCoHost=access.isStoreAssistantOrAbove===true;
   const canOversee=access.isStaffingAspirantOrAbove===true;
   if(role==="co_host"&&!canCoHost)return send(res,403,{error:"Store Assistant rank or above is required to claim co-host."});
   if(role==="overseer"&&!canOversee)return send(res,403,{error:"Staffing Aspirant rank or above is required to claim overseer."});
   const lookup=await request("management_shift_logs?select=id,host_id,host_name,shift_type,shift_date,time_slot,co_host,overseer,status&id=eq."+shiftId+"&limit=1");
   const shift=Array.isArray(lookup)?lookup[0]:null;
   if(!shift)return send(res,404,{error:"That shift could not be found."});
   if(String(shift.host_id)===userId)return send(res,403,{error:"The shift host cannot claim their own supporting role."});
   if(role==="co_host"&&!["Approved","To be hosted","Hosting"].includes(shift.status))return send(res,403,{error:"Co-host claims are available only after the shift has been approved."});
   if(shift[role])return send(res,409,{error:"That shift role has already been claimed."});
   const slotStart=String(shift.time_slot||"").match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
   if(!slotStart||!/^\d{4}-\d{2}-\d{2}$/.test(String(shift.shift_date||"")))return send(res,400,{error:"This shift has an invalid date or time slot."});
   let hour=Number(slotStart[1])%12;if(slotStart[3].toUpperCase()==="PM")hour+=12;
   const minute=Number(slotStart[2]),offset=Number(body.timezoneOffsetMinutes);
   const offsetMinutes=Number.isFinite(offset)?Math.max(-840,Math.min(840,offset)):0;
   const [year,month,day]=shift.shift_date.split("-").map(Number);
   const startsAt=Date.UTC(year,month-1,day,hour,minute)+offsetMinutes*60000;
   const now=Date.now();
   if(now>=startsAt)return send(res,403,{error:"Supporting roles can no longer be claimed once the shift starts."});
   const claimQuery=new URLSearchParams({id:"eq."+shiftId,host_id:"neq."+userId,[role]:"eq.",select:"id,host_id,host_name,shift_type,shift_date,time_slot,co_host,overseer"});
   const claimed=await request("management_shift_logs?"+claimQuery.toString(),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({[role]:userName})});
   if(!Array.isArray(claimed)||!claimed.length)return send(res,409,{error:"That shift role was just claimed. Refresh the shift list."});
   const item=claimed[0];
   await writeLog(role==="co_host"?"Shift co-host claimed":"Shift overseer claimed","Management",item.host_name,"Claimed",item.shift_type+" · "+item.shift_date+" · "+item.time_slot+" · "+userName);
   return send(res,200,{shift:item,claimedRole:role});
  }
  if(action==="hr_loa_submit"){
   if(!isHr)return send(res,403,{error:"Only verified HR members can submit an HR leave request."});
   const startDate=clean(body.startDate,10),endDate=clean(body.endDate,10),reason=clean(body.reason,1200);
   if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(startDate)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(endDate)||endDate<startDate)return send(res,400,{error:"Enter valid HR leave start and end dates."});
   if(reason.length<10)return send(res,400,{error:"Please provide at least 10 characters explaining your leave."});
   const row={requester_id:userId,requester_name:userName,requester_role:access.roleName,start_date:startDate,end_date:endDate,reason,status:"Pending",created_at:new Date().toISOString()};
   const saved=await request("management_hr_loa_requests",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(row)});
   const item=Array.isArray(saved)?saved[0]:saved;
   await writeLog("HR leave of absence submitted","HR",userName,"Pending",startDate+" to "+endDate+" · "+reason);
   return send(res,201,{request:item});
  }
  if(action==="hr_loa_decision"){
   if(!isPresident)return send(res,403,{error:"Presidential rank is required to review HR leave requests."});
   const id=Number(body.requestId),status=body.status==="Approved"?"Approved":body.status==="Denied"?"Denied":"";
   const reviewNote=clean(body.reviewNote,800);
   if(!Number.isInteger(id)||id<1||!status)return send(res,400,{error:"A valid HR leave request and decision are required."});
   const query=new URLSearchParams({id:"eq."+id,status:"eq.Pending",select:"*"});
   const updated=await request("management_hr_loa_requests?"+query.toString(),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status,reviewer_id:userId,reviewer_name:userName,reviewer_role:access.roleName,review_note:reviewNote,reviewed_at:new Date().toISOString()})});
   if(!Array.isArray(updated)||!updated.length)return send(res,409,{error:"This HR leave request was already reviewed or could not be found."});
   const item=updated[0];
   await writeLog("HR leave request "+status.toLowerCase(),"HR",item.requester_name,status,item.start_date+" to "+item.end_date+" · Reviewed by "+userName+(reviewNote?" · "+reviewNote:""));
   return send(res,200,{request:item});
  }
  if(action==="mr_request"){
   if(!isMr)return send(res,403,{error:"Only verified MR members can submit these requests."});
   const type=body.requestType==="loa"?"Leave of absence":body.requestType==="quota_exemption"?"Quota exemption":"";
   const reason=clean(body.reason,1200),startDate=clean(body.startDate,10),endDate=clean(body.endDate,10);
   if(!type)return send(res,400,{error:"Choose a valid request type."});
   if(reason.length<10)return send(res,400,{error:"Please provide at least 10 characters explaining your request."});
   if(!/^\d{4}-\d{2}-\d{2}$/.test(startDate)||!/^\d{4}-\d{2}-\d{2}$/.test(endDate)||endDate<startDate)return send(res,400,{error:"Enter a valid start and end date."});
   const row={requester_id:userId,requester_name:userName,requester_role:access.roleName,request_type:type,start_date:startDate,end_date:endDate,reason,status:"Pending",created_at:new Date().toISOString()};
   const saved=await request("management_mr_requests",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(row)});
   const item=Array.isArray(saved)?saved[0]:saved;
   await writeLog("MR request submitted","MR",userName,"Pending",type+" · "+startDate+" to "+endDate+" · "+reason);
   return send(res,201,{request:item});
  }
  if(action==="decision"){
   if(!isPresident)return send(res,403,{error:"President rank and above is required to approve or deny MR requests."});
   const id=Number(body.requestId),status=body.status==="Approved"?"Approved":body.status==="Denied"?"Denied":"";
   const reviewNote=clean(body.reviewNote,800);
   if(!Number.isInteger(id)||id<1||!status)return send(res,400,{error:"A valid request and decision are required."});
   const query=new URLSearchParams({id:"eq."+id,status:"eq.Pending",select:"*"});
   const updated=await request("management_mr_requests?"+query.toString(),{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status,reviewer_id:userId,reviewer_name:userName,reviewer_role:access.roleName,review_note:reviewNote,reviewed_at:new Date().toISOString()})});
   if(!Array.isArray(updated)||!updated.length)return send(res,409,{error:"This request was already reviewed or could not be found."});
   const item=updated[0];
   await writeLog(status==="Approved"?"MR request approved":"MR request denied","Presidential",item.requester_name,status,item.request_type+" · "+(reviewNote||item.reason));
   return send(res,200,{request:item});
  }
  if(action==="audit"){
   if(!isPresident)return send(res,403,{error:"President rank and above is required to create executive audit entries."});
   const eventType=clean(body.eventType,100),target=clean(body.target,100),details=clean(body.details,1500);
   if(!eventType||details.length<5)return send(res,400,{error:"Choose a log type and enter at least 5 characters of details."});
   const saved=await writeLog(eventType,"Presidential",target,"Recorded",details);
   return send(res,201,{log:Array.isArray(saved)?saved[0]:saved});
  }
  return send(res,400,{error:"Unknown operations action."});
 }catch(error){
  console.error("Executive operations API error:",error);
  return send(res,error.status||500,{error:"The management operations service is unavailable.",detail:error.message});
 }
};
