import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {acceptFile,validateUpload,streamAttachment,safePath} from "./sac-upload.js";
import { Router } from "express";

// SAC exclusivo da loja Avance; autenticacao de visitante por cookie secreto.
const router = Router();
const PRIVATE_DIR = "/var/lib/avance-sac-uploads";
const COOKIE = "avance_sac_chat";
const VALID_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = new Set(["reclamacao","sugestao","elogio","duvida"]);
const statuses = new Set(["open","in_progress","closed"]);
const now = () => Date.now();
const accessHash = token => crypto.createHash("sha256").update(token).digest("hex");
const limits = new Map();
function throttle(req,kind,max,window=15*60*1000){
  const key = kind + ":" + String(req.ip||req.socket.remoteAddress||"unknown");
  const old=limits.get(key),current=now();
  if (limits.size>12000) for(const [k,v] of limits) if(v.until<current) limits.delete(k);
  const v=!old||old.until<current?{count:0,until:current+window}:old;
  v.count++; limits.set(key,v);
  return v.count<=max;
}
function httpError(status,code){const e=new Error(code);e.status=status;return e;}
const handle=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const trim=(v,max)=>typeof v==="string"?v.trim().slice(0,max+1):"";
const sqlTime=o=>o?.created_at;
function cookieValue(req){
  const p=(req.headers.cookie||"").split(";").map(t=>t.trim()).filter(x=>x.startsWith(COOKIE+"="));
  if(p.length!==1)return null;
  const t=p[0].slice(COOKIE.length+1);
  return /^[a-f0-9]{64}$/.test(t)?t:null;
}
function setCookie(res,token){res.setHeader("Set-Cookie",`${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/sac; Max-Age=2592000`);}
function forbidCrossOrigin(req,res,next){
  res.set("Cache-Control","no-store");
  res.set("X-Content-Type-Options","nosniff");
  if(req.method!=="GET" && req.method!=="HEAD"){
    const origin=req.get("origin");
    if(!["https://avancemodas.com.br","https://www.avancemodas.com.br"].includes(origin)){
      return res.status(403).json({error:"origem_nao_permitida"});
    }
  }
  next();
}
function createSacChatRouter({db,requireAdmin,requireCustomer}){
 if(!db?.execute || typeof requireAdmin!=="function")throw Error("sac_config_invalid");
 const chat=Router();
 chat.use(forbidCrossOrigin);
 chat.use(async(req,res,next)=>{
   try{
     const user=await requireCustomer(req);
     if(!user)return res.status(401).json({error:"conta_necessaria"});
     req.customer=user;
     next();
   }catch(e){next(e);}
 });
 async function getTicket(req){
   const [rows]=await db.execute(
     "SELECT id,name,email,subject,ticket_type,status,created_at FROM sac_chat_tickets WHERE email=? ORDER BY updated_at DESC,created_at DESC LIMIT 1",
     [req.customer.email.toLowerCase()]
   );
   if(rows.length!==1)throw httpError(404,"sem_atendimento");
   return rows[0];
 }
 chat.post("/start",handle(async(req,res)=>{
   if(!throttle(req,"create",5,3600000))throw httpError(429,"muitas_solicitacoes");
   const name=trim(req.customer.name,100),email=req.customer.email.toLowerCase();
   const whatsapp=null,order=null;
   const subject="Atendimento Avance Modas",type="duvida";
   const message=trim(req.body?.message,2000);
   if(name.length<2||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
     message.length<1||message.length>2000)throw httpError(400,"dados_invalidos");
   // Um chat por vez para evitar chamados duplicados ao recarregar ou trocar de dispositivo.
   const [existing]=await db.execute(
     "SELECT id,name,email,subject,ticket_type,status FROM sac_chat_tickets WHERE email=? AND status IN ('open','in_progress') ORDER BY updated_at DESC LIMIT 1",[email]
   );
   if(existing.length){
      return res.json({ok:true,ticket:existing[0],existing:true});
   }
   const id=crypto.randomUUID(),msgId=crypto.randomUUID(),token=crypto.randomBytes(32).toString("hex");
   const conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     await conn.execute("INSERT INTO sac_chat_tickets(id,access_hash,name,email,whatsapp,order_number,subject,ticket_type,status) VALUES (?,?,?,?,?,?,?,?,'open')",
       [id,accessHash(token),name,email,whatsapp||null,order||null,subject,type]);
     await conn.execute("INSERT INTO sac_chat_messages(id,ticket_id,sender,content) VALUES (?,?,'customer',?)",[msgId,id,message]);
     await conn.commit();
   }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release()}
   setCookie(res,token);
   res.status(201).json({ok:true,ticket:{id,name,email,subject,ticket_type:type,status:"open"},message:"Conversa iniciada"});
 }));
 chat.get("/session",handle(async(req,res)=>{const ticket=await getTicket(req);res.json({ticket});}));
 chat.get("/messages",handle(async(req,res)=>{
   const ticket=await getTicket(req);
   const [rows]=await db.execute("SELECT id,sender,content,created_at,edited_at,reply_to_id,reply_to_sender,reply_to_content FROM sac_chat_messages WHERE ticket_id=? ORDER BY created_at ASC,id ASC LIMIT 500",[ticket.id]);
   const [files]=await db.execute("SELECT id,message_id,original_name,mime_type FROM sac_chat_attachments WHERE ticket_id=? ORDER BY created_at ASC LIMIT 100",[ticket.id]);
   res.json({ticket,messages:rows,attachments:files});
 }));
 // AVANCE_CUSTOMER_CHAT_TOOLS_V1
 async function resolveSacReply(conn,ticketId,replyId){
  if(replyId==null)return null;
  if(typeof replyId!=="string"||!VALID_ID.test(replyId))throw httpError(400,"Referência inválida");
  const [[original]]=await conn.execute("SELECT id,sender,content FROM sac_chat_messages WHERE ticket_id=? AND id=? LIMIT 1",[ticketId,replyId]);
  if(!original)throw httpError(404,"Mensagem original não encontrada");
  return original;
 }
 chat.post("/messages",handle(async(req,res)=>{
   if(!throttle(req,"message",90,15*60*1000))throw httpError(429,"muitas_mensagens");
   const ticket=await getTicket(req);
   if(ticket.status==="closed")throw httpError(409,"atendimento_encerrado");
   const content=trim(req.body?.content,2000);
   if(!content||content.length>2000)throw httpError(400,"mensagem_invalida");
   const id=crypto.randomUUID(),conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     const reply=await resolveSacReply(conn,ticket.id,req.body?.reply_to_id);
     await conn.execute("INSERT INTO sac_chat_messages(id,ticket_id,sender,content,reply_to_id,reply_to_sender,reply_to_content) VALUES (?,?,'customer',?,?,?,?)",[id,ticket.id,content,reply?.id||null,reply?.sender||null,reply?Array.from(reply.content).slice(0,240).join(""):null]);
     await conn.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
     await conn.execute("UPDATE sac_chat_tickets SET updated_at=NOW(3) WHERE id=?",[ticket.id]);
     await conn.commit();
   }catch(e){await conn.rollback().catch(()=>{});throw e}
   finally{conn.release();}
   res.status(201).json({id,created:true});
 }));
 async function persistFile(req,res,{ticket,sender}){
   if(!throttle(req,"file",30,3600000))throw httpError(429,"muitos_anexos");
   if(ticket.status==="closed")throw httpError(409,"atendimento_encerrado");
   const file=req.file;
   const verified=await validateUpload(file);
   const id=crypto.randomUUID(),messageId=crypto.randomUUID();
   const content="📎 "+verified.originalName;
   const conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     const reply=await resolveSacReply(conn,ticket.id,req.body?.reply_to_id);
     await conn.execute("INSERT INTO sac_chat_messages(id,ticket_id,sender,content,reply_to_id,reply_to_sender,reply_to_content) VALUES (?,?,?,?,?,?,?)",
       [messageId,ticket.id,sender,content,reply?.id||null,reply?.sender||null,reply?Array.from(reply.content).slice(0,240).join(""):null]);
     await conn.execute(`INSERT INTO sac_chat_attachments
      (id,ticket_id,message_id,original_name,stored_name,mime_type,file_size)
      VALUES (?,?,?,?,?,?,?)`,
      [id,ticket.id,messageId,verified.originalName,verified.storedName,verified.mimeType,file.size]);
     await conn.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
     if(sender==="admin"){
       await conn.execute(`INSERT INTO sac_chat_reminders(id,ticket_id,message_id,due_at)
         VALUES (?,?,?,DATE_ADD(NOW(3),INTERVAL 2 HOUR))`,
         [crypto.randomUUID(),ticket.id,messageId]);
       await conn.execute("UPDATE sac_chat_tickets SET status='in_progress',updated_at=NOW(3) WHERE id=?",[ticket.id]);
     }else{
       await conn.execute("UPDATE sac_chat_tickets SET updated_at=NOW(3) WHERE id=?",[ticket.id]);
     }
     await conn.commit();
     res.status(201).json({id,messageId,original_name:verified.originalName,mime_type:verified.mimeType});
   }catch(e){await conn.rollback().catch(()=>{});throw e}
   finally{conn.release();}
 }
 async function attachment(req,res,ticketId){
   if(!VALID_ID.test(String(req.params.fileId)))throw httpError(400,"anexo_invalido");
   const [rows]=await db.execute("SELECT stored_name,mime_type FROM sac_chat_attachments WHERE id=? AND ticket_id=? LIMIT 1",
    [req.params.fileId,ticketId]);
   if(rows.length!==1)throw httpError(404,"anexo_nao_encontrado");
   streamAttachment(res,rows[0]);
 }
 chat.post("/attachments",acceptFile,handle(async(req,res)=>{
   try{
     const ticket=await getTicket(req);
     await persistFile(req,res,{ticket,sender:"customer"});
   }catch(e){if(req.file?.path)await fs.unlink(req.file.path).catch(()=>{});throw e}
 }));
 chat.get("/attachments/:fileId",handle(async(req,res)=>{const t=await getTicket(req);await attachment(req,res,t.id)}));
 chat.post("/close",handle(async(req,res)=>{
   const ticket=await getTicket(req);
   if(ticket.status==="closed")return res.json({closed:true});
   const conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     await conn.execute("UPDATE sac_chat_tickets SET status='closed',updated_at=NOW(3) WHERE id=? AND status<>'closed'",[ticket.id]);
     await conn.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
     await conn.commit();
   }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release()}
   res.json({closed:true});
 }));
 chat.post("/logout",handle(async(req,res)=>{
   res.setHeader("Set-Cookie",`${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/sac; Max-Age=0`);
   res.json({ok:true});
 }));
 const admin=Router();
 admin.use(requireAdmin);
 admin.use((req,res,next)=>{res.set("Cache-Control","no-store");next()});
 // Somente novas mensagens recebidas de clientes; nunca notifica mensagens da propria equipe.
 admin.get("/alerts",handle(async(req,res)=>{
   const [rows]=await db.execute(`SELECT m.id,m.ticket_id,t.name,t.subject,m.created_at
     FROM sac_chat_messages m
     INNER JOIN sac_chat_tickets t ON t.id=m.ticket_id
     WHERE m.sender='customer' AND m.created_at >= DATE_SUB(NOW(3),INTERVAL 48 HOUR)
     ORDER BY m.created_at DESC,m.id DESC LIMIT 100`);
   res.json({alerts:rows});
 }));
 admin.get("/tickets",handle(async(req,res)=>{
   const [rows]=await db.execute(`SELECT t.id,t.name,t.email,t.whatsapp,t.order_number,t.subject,t.ticket_type,t.status,t.created_at,t.updated_at,
     (SELECT COUNT(*) FROM sac_chat_messages m WHERE m.ticket_id=t.id AND m.sender='customer') AS customer_messages
     FROM sac_chat_tickets t ORDER BY t.updated_at DESC LIMIT 250`);
   res.json({tickets:rows});
 }));
 async function adminTicket(req){
   if(!VALID_ID.test(req.params.id))throw httpError(400,"id_invalido");
   const [rows]=await db.execute("SELECT id,name,email,whatsapp,order_number,subject,ticket_type,status,created_at,updated_at FROM sac_chat_tickets WHERE id=? LIMIT 1",[req.params.id]);
   if(rows.length!==1)throw httpError(404,"atendimento_nao_encontrado");
   return rows[0];
 }
 admin.get("/tickets/:id",handle(async(req,res)=>{
   const ticket=await adminTicket(req);
   const [messages]=await db.execute("SELECT id,sender,content,created_at,edited_at,reply_to_id,reply_to_sender,reply_to_content FROM sac_chat_messages WHERE ticket_id=? ORDER BY created_at,id LIMIT 500",[ticket.id]);
   const [attachments]=await db.execute("SELECT id,message_id,original_name,mime_type FROM sac_chat_attachments WHERE ticket_id=?",[ticket.id]);
   res.json({ticket,messages,attachments});
 }));
 admin.post("/tickets/:id/messages",handle(async(req,res)=>{
   if(!throttle(req,"admin-message",250,3600000))throw httpError(429,"muitas_mensagens");
   const ticket=await adminTicket(req);
   const content=trim(req.body?.content,2000);
   if(!content||content.length>2000)throw httpError(400,"mensagem_invalida");
   if(ticket.status==="closed")throw httpError(409,"atendimento_encerrado");
   const id=crypto.randomUUID(),conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     // AVANCE_CHAT_REPLY_V1
     let reply=null;
     if(req.body?.reply_to_id!=null){
      if(typeof req.body.reply_to_id!=="string"||!VALID_ID.test(req.body.reply_to_id))throw httpError(400,"Referência inválida");
      const [[original]]=await conn.execute("SELECT id,sender,content FROM sac_chat_messages WHERE ticket_id=? AND id=? LIMIT 1",[ticket.id,req.body.reply_to_id]);
      if(!original)throw httpError(404,"Mensagem original não encontrada");
      reply=original;
     }
     await conn.execute("INSERT INTO sac_chat_messages(id,ticket_id,sender,content,reply_to_id,reply_to_sender,reply_to_content) VALUES (?,?,'admin',?,?,?,?)",[id,ticket.id,content,reply?.id||null,reply?.sender||null,reply?Array.from(reply.content).slice(0,240).join(""):null]);
     await conn.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
     await conn.execute(`INSERT INTO sac_chat_reminders(id,ticket_id,message_id,due_at)
       VALUES (?,?,?,DATE_ADD(NOW(3),INTERVAL 2 HOUR))`,
       [crypto.randomUUID(),ticket.id,id]);
     await conn.execute("UPDATE sac_chat_tickets SET status='in_progress',updated_at=NOW(3) WHERE id=?",[ticket.id]);
     await conn.commit();
   }catch(e){await conn.rollback().catch(()=>{});throw e}
   finally{conn.release();}
   res.status(201).json({id});
 }));
 // AVANCE_MESSAGE_EDIT_V1
 admin.patch("/tickets/:id/messages/:messageId",forbidCrossOrigin,handle(async(req,res)=>{
   const ticket=await adminTicket(req);
   if(!VALID_ID.test(req.params.messageId))throw httpError(400,"id_invalido");
   const content=trim(req.body?.content,2000), previous=req.body?.previous;
   if(!content||content.length>2000||typeof previous!=="string"||content.startsWith("[[sticker:"))throw httpError(400,"Mensagem invalida");
   const conn=await db.getConnection();
   try{
     await conn.beginTransaction();
     const [[m]]=await conn.execute("SELECT id,content FROM sac_chat_messages WHERE ticket_id=? AND id=? AND sender='admin' FOR UPDATE",[ticket.id,req.params.messageId]);
     if(!m)throw httpError(404,"Mensagem nao encontrada");
     const [attachments]=await conn.execute("SELECT id FROM sac_chat_attachments WHERE message_id=? LIMIT 1",[m.id]);
     if(attachments.length||m.content.startsWith("[[sticker:"))throw httpError(400,"Somente mensagens de texto podem ser editadas");
     if(m.content!==previous)throw httpError(409,"Mensagem alterada. Atualize e tente novamente.");
     if(m.content!==content){
       await conn.execute("INSERT INTO sac_chat_message_edits(message_id,old_content,new_content,editor) VALUES (?,?,?,?)",[m.id,m.content,content,req.admin.email]);
       await conn.execute("UPDATE sac_chat_messages SET content=?,edited_at=NOW(3) WHERE id=?",[content,m.id]);
     }
     await conn.commit();
     res.json({ok:true});
   }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release()}
 }));

 admin.patch("/tickets/:id/status",handle(async(req,res)=>{
   const ticket=await adminTicket(req);
   if(!statuses.has(req.body?.status))throw httpError(400,"status_invalido");
   await db.execute("UPDATE sac_chat_tickets SET status=?,updated_at=NOW(3) WHERE id=?",[req.body.status,ticket.id]);
   if(req.body.status==="closed")
     await db.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
   res.json({status:req.body.status});
 }));
 admin.post("/tickets/:id/attachments",acceptFile,handle(async(req,res)=>{
   try{
     const ticket=await adminTicket(req);
     await persistFile(req,res,{ticket,sender:"admin"});
   }catch(e){if(req.file?.path)await fs.unlink(req.file.path).catch(()=>{});throw e}
 }));
 admin.post("/tickets/:id/close",handle(async(req,res)=>{
   const ticket=await adminTicket(req);
   await db.execute("UPDATE sac_chat_tickets SET status='closed',updated_at=NOW(3) WHERE id=?",[ticket.id]);
   await db.execute("UPDATE sac_chat_reminders SET status='cancelled' WHERE ticket_id=? AND status='pending'",[ticket.id]);
   res.json({closed:true});
 }));
 admin.get("/tickets/:id/attachments/:fileId",handle(async(req,res)=>{const t=await adminTicket(req);await attachment(req,res,t.id)}));
 return {chat,admin};
}
export {createSacChatRouter};
