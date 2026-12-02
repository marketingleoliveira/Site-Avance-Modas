import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";

const ROOT="/var/lib/avance-sac-uploads";
const EXTENSIONS={
 "image/jpeg":".jpg","image/png":".png","image/webp":".webp",
 "image/gif":".gif","application/pdf":".pdf",
 "video/mp4":".mp4","video/webm":".webm","video/quicktime":".mov"
};
const MIME_SET=new Set(Object.keys(EXTENSIONS));
const MAX_REGULAR=10*1024*1024; // imagens e PDF
const MIN_FREE=512*1024*1024;  // proteger a VPS; videos sem limite fixo no aplicativo

function error(status,message){return Object.assign(new Error(message),{status});}
function signature(buffer){
 if(buffer.length<12)return null;
 if(buffer.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff])))return "image/jpeg";
 if(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "image/png";
 if(buffer.toString("ascii",0,4)==="RIFF"&&buffer.toString("ascii",8,12)==="WEBP")return "image/webp";
 if(buffer.toString("ascii",0,6)==="GIF87a"||buffer.toString("ascii",0,6)==="GIF89a")return "image/gif";
 if(buffer.toString("ascii",0,5)==="%PDF-")return "application/pdf";
 if(buffer.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))return "video/webm";
 if(buffer.toString("ascii",4,8)==="ftyp"){
  const brand=buffer.toString("ascii",8,12);
  if(["qt  "].includes(brand))return "video/quicktime";
  return "video/mp4";
 }
 return null;
}
async function detectFile(filepath){
 const handle=await fsp.open(filepath,"r");
 try{
  const buf=Buffer.alloc(32);
  const {bytesRead}=await handle.read(buf,0,buf.length,0);
  return signature(buf.subarray(0,bytesRead));
 }finally{await handle.close();}
}
async function freeSpace(){
 await fsp.mkdir(ROOT,{recursive:true,mode:0o700});
 const s=await fsp.statfs(ROOT);
 return s.bavail*s.bsize;
}
const createUpload=(maxBytes)=>multer({
 storage:multer.diskStorage({
  destination(req,file,cb){fs.mkdir(ROOT,{recursive:true,mode:0o700},err=>cb(err,ROOT));},
  filename(req,file,cb){
   if(!MIME_SET.has(file.mimetype))return cb(error(415,"tipo_nao_permitido"));
   cb(null,crypto.randomUUID()+EXTENSIONS[file.mimetype]);
  }
 }),
 limits:{files:1,fields:3,fieldSize:512,parts:4,fileSize:maxBytes},
 fileFilter(req,file,cb){
  if(!MIME_SET.has(file.mimetype))return cb(error(415,"tipo_nao_permitido"));
  cb(null,true);
 }
}).single("file");

function acceptFile(req,res,next){
 freeSpace().then(free=>{
  if(free<MIN_FREE)return next(error(507,"armazenamento_insuficiente"));
  const maxBytes=Math.max(1024,Math.floor(free-MIN_FREE));
  createUpload(maxBytes)(req,res,err=>err?next(err):next());
 }).catch(next);
}
async function validateUpload(file){
 if(!file||!file.path)throw error(400,"arquivo_ausente");
 const found=await detectFile(file.path);
 if(found!==file.mimetype)throw error(415,"arquivo_invalido");
 if(!found.startsWith("video/")&&file.size>MAX_REGULAR)throw error(413,"imagem_ou_pdf_acima_10mb");
 const available=await freeSpace();
 if(available<MIN_FREE)throw error(507,"armazenamento_insuficiente");
 if(file.size===0)throw error(400,"arquivo_vazio");
 return {mimeType:found,storedName:path.basename(file.path),
         originalName:String(file.originalname||"arquivo").slice(0,160)};
}
function safePath(storedName){
 if(!/^[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf|mp4|webm|mov)$/.test(storedName))throw error(404,"anexo_nao_encontrado");
 return path.join(ROOT,storedName);
}
function streamAttachment(res,row){
 const p=safePath(row.stored_name);
 res.set("Cache-Control","private,no-store").set("X-Content-Type-Options","nosniff");
 res.type(row.mime_type);
 if(row.mime_type==="application/pdf")res.set("Content-Disposition","attachment; filename=\"documento.pdf\"");
 else res.set("Content-Disposition","inline");
 res.sendFile(p,e=>{if(e&&!res.headersSent)res.status(404).end()});
}
export {acceptFile,validateUpload,safePath,streamAttachment,error,ROOT};
