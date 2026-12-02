import {db} from "../src/database.js";
import fs from "node:fs";
function emailConfig(){
 const values={};
 for(const raw of fs.readFileSync("/etc/troque-avance/email.env","utf8").split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith("#")||!line.includes("="))continue;
  const index=line.indexOf("=");
  values[line.slice(0,index).trim()]=line.slice(index+1).trim().replace(/^["']|["']$/g,"");
 }
 return values;
}
const CONFIG=emailConfig();
async function sendReminder({id,email}){
 if(!CONFIG.RESEND_API_KEY||!CONFIG.OTP_FROM_EMAIL)throw Error("email_not_configured");
 const result=await fetch("https://api.resend.com/emails",{
   method:"POST",
   headers:{
     "Authorization":"Bearer "+CONFIG.RESEND_API_KEY,
     "Content-Type":"application/json",
     "Idempotency-Key":"avance-sac-reminder-"+id
   },
   body:JSON.stringify({
     from:CONFIG.OTP_FROM_EMAIL,
     to:[email],
     subject:"Você tem uma resposta aguardando no SAC da Avance Modas",
     text:"Olá! Nossa equipe respondeu ao seu atendimento há cerca de 2 horas e ainda não recebeu uma nova mensagem sua.\n\nAcesse seu atendimento: https://avancemodas.com.br/sac\n\nEntre na sua conta Avance Modas e continue a conversa.\n\nEste e-mail é um lembrete automático; o conteúdo da conversa permanece protegido no SAC."
   }),
   signal:AbortSignal.timeout(20000)
 });
 if(!result.ok)throw Error("email_http_"+result.status);
}
async function main(){
 // A linha é assumida por apenas um processo. Em caso de falha após envio,
 // a chave de idempotência do provedor reduz duplicatas.
 const [due]=await db.execute(`SELECT id FROM sac_chat_reminders
   WHERE status='pending' AND due_at<=NOW(3) AND attempts<3
   ORDER BY due_at LIMIT 30`);
 let sent=0,cancelled=0,failed=0;
 for(const item of due){
  try{
   const [claim]=await db.execute(`UPDATE sac_chat_reminders SET status='sending',attempts=attempts+1
     WHERE id=? AND status='pending' AND due_at<=NOW(3) AND attempts<3`,[item.id]);
   if(claim.affectedRows!==1)continue;
   const [rows]=await db.execute(`SELECT r.id,r.message_id,t.email,t.status,
     (SELECT sender FROM sac_chat_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS latest_sender,
     (SELECT id FROM sac_chat_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS latest_message_id
     FROM sac_chat_reminders r
     JOIN sac_chat_tickets t ON t.id=r.ticket_id
     WHERE r.id=? LIMIT 1`,[item.id]);
   const v=rows[0];
   if(!v||v.status==="closed"||v.latest_sender!=="admin"||v.latest_message_id!==v.message_id){
     await db.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE id=? AND status='sending'",[item.id]);
     cancelled++;continue;
   }
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)){
     await db.execute("UPDATE sac_chat_reminders SET status='cancelled',last_error='invalid_email' WHERE id=?",[item.id]);
     cancelled++;continue;
   }
   await sendReminder({id:item.id,email:v.email});
   await db.execute("UPDATE sac_chat_reminders SET status='sent',sent_at=NOW(3),last_error=NULL WHERE id=? AND status='sending'",[item.id]);
   sent++;
  }catch(e){
   const msg=String(e?.message||"unknown").slice(0,150);
   await db.execute(`UPDATE sac_chat_reminders SET status=IF(attempts>=3,'failed','pending'),
    due_at=DATE_ADD(NOW(3),INTERVAL 10 MINUTE),last_error=? WHERE id=? AND status='sending'`,[msg,item.id]).catch(()=>{});
   failed++;
   console.error("[SAC_REMINDER] Could not deliver",item.id,msg);
  }
 }
 console.log(JSON.stringify({checked:due.length,sent,cancelled,retries:failed}));
}
try{await main()}catch(e){console.error("[SAC_REMINDER]",e?.message);process.exitCode=1}
finally{await db.end()}
