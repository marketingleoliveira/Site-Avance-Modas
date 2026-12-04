import { publicWholesaleTracking } from "./wholesale-tracking.js";
import { publicStockReview } from "./wholesale-stock.js";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { Router } from "express";

const COOKIE="avance_customer_session";
const SECRET=fs.readFileSync("/var/www/Site-Avance-Modas/backend/.admin-session-secret","utf8").trim();
const emailSettings=Object.fromEntries(fs.readFileSync("/etc/troque-avance/email.env","utf8").split(/\r?\n/).filter(x=>x.includes("=")).map(x=>[x.slice(0,x.indexOf("=")).trim(),x.slice(x.indexOf("=")+1).trim()]));
const bridgeSecret=fs.readFileSync("/etc/site-avance-modas/customer-bridge.key","utf8").trim();
const attempts=new Map();
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normEmail=s=>typeof s==="string"?s.trim().toLowerCase():"";
const hash=s=>crypto.createHmac("sha256",SECRET).update(s).digest("hex");
const error=(status,code)=>Object.assign(new Error(code),{status});
const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const clean=(value,max)=>typeof value==="string"?value.trim().slice(0,max+1):"";
function throttle(req,kind,email,limit=8){
 const now=Date.now();
 const ip=String(req.ip||req.socket.remoteAddress||"unknown");
 const key=kind+":"+ip+":"+hash(email||"none");
 const rec=attempts.get(key);
 if(attempts.size>8000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);
 const val=!rec||rec.until<=now?{count:0,until:now+15*60*1000}:rec;
 val.count++;attempts.set(key,val);
 if(val.count>limit)throw error(429,"muitas_tentativas");
}
function cookieValue(req){
 const pieces=(req.headers.cookie||"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+"="));
 if(pieces.length!==1)return null;
 const token=pieces[0].slice(COOKIE.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
}
function sessionCookie(token,maxAge=60*60*24*30){
 return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Domain=avancemodas.com.br; Path=/; Max-Age=${maxAge}`;
}
async function customerFromCookie(db,req){
 const token=cookieValue(req);
 if(!token)return null;
 const [rows]=await db.execute(`SELECT s.id AS session_id,a.id,a.email,a.name
 FROM customer_account_sessions s
 JOIN customer_accounts a ON a.id=s.account_id
 WHERE s.token_hash=? AND s.revoked_at IS NULL
 AND s.expires_at>NOW(3) AND a.verified_at IS NOT NULL LIMIT 1`,[hash(token)]);
 return rows[0]||null;
}
async function createAccountSession(db,res,account){
 const token=crypto.randomBytes(32).toString("hex"),id=crypto.randomUUID();
 await db.execute("INSERT INTO customer_account_sessions(id,account_id,token_hash,expires_at) VALUES (?,?,?,DATE_ADD(NOW(3),INTERVAL 30 DAY))",
 [id,account.id,hash(token)]);
 res.setHeader("Set-Cookie",sessionCookie(token));
 return {id:account.id,name:account.name,email:account.email};
}
async function sendVerification(email,code){
 if(!emailSettings.RESEND_API_KEY||!emailSettings.OTP_FROM_EMAIL)throw error(503,"envio_de_email_indisponivel");
 const response=await fetch("https://api.resend.com/emails",{
  method:"POST",
  headers:{"Authorization":"Bearer "+emailSettings.RESEND_API_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({
   from:emailSettings.OTP_FROM_EMAIL,to:[email],
   subject:"Confirme sua conta Avance Modas",
   text:`Seu código de confirmação para criar sua conta Avance Modas é: ${code}\n\nO código expira em 10 minutos.\n\nVocê não precisa de conta para comprar na Avance Modas. O cadastro é utilizado para SAC, trocas e devoluções.\n\nSe você não solicitou o cadastro, ignore esta mensagem.`
  }),
  signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw error(503,"envio_de_email_indisponivel");
}
async function sendPasswordReset(email,token){
 if(!emailSettings.RESEND_API_KEY||!emailSettings.OTP_FROM_EMAIL)throw error(503,"envio_de_email_indisponivel");
 const link="https://avancemodas.com.br/meu-perfil?recuperar="+encodeURIComponent(token);
 const response=await fetch("https://api.resend.com/emails",{
  method:"POST",
  headers:{"Authorization":"Bearer "+emailSettings.RESEND_API_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({
   from:emailSettings.OTP_FROM_EMAIL,to:[email],
   subject:"Redefina sua senha · Avance Modas",
   text:`Recebemos uma solicitação para redefinir sua senha da Avance Modas.\n\nAcesse o link abaixo para escolher uma nova senha:\n${link}\n\nO link expira em 15 minutos e pode ser utilizado somente uma vez.\n\nSe você não solicitou esta alteração, ignore este e-mail. Sua senha permanecerá a mesma.`
  }),
  signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw error(503,"envio_de_email_indisponivel");
}
function createCustomerAccountRouter({db}){
 const router=Router();
 router.use((req,res,next)=>{
  res.set("Cache-Control","no-store");
  if(["POST","PATCH","PUT","DELETE"].includes(req.method)&&
     !["https://avancemodas.com.br","https://www.avancemodas.com.br","https://troque.avancemodas.com.br"].includes(req.get("origin")))
    return res.status(403).json({error:"origem_nao_permitida"});
  next();
 });
 router.post("/register",asyncRoute(async(req,res)=>{
  const name=clean(req.body?.name,100),email=normEmail(req.body?.email),password=req.body?.password;
  throttle(req,"signup",email,5);
  if(name.length<2||name.length>100||!EMAIL.test(email)||email.length>254||typeof password!=="string"||
     password.length<10||password.length>128||!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))
   throw error(400,"cadastro_invalido");
  const [existing]=await db.execute("SELECT id FROM customer_accounts WHERE email=? LIMIT 1",[email]);
  if(existing.length)throw error(409,"email_ja_cadastrado");
  const code=String(crypto.randomInt(1000000)).padStart(6,"0");
  const challengeId=crypto.randomUUID();
  const pwd=await bcrypt.hash(password,12);
  await db.execute(`INSERT INTO customer_account_challenges(id,email,name,password_hash,code_hash,attempts,expires_at)
   VALUES(?,?,?,?,?,0,DATE_ADD(NOW(3),INTERVAL 10 MINUTE))`,[challengeId,email,name,pwd,hash(challengeId+":"+email+":"+code)]);
  try{await sendVerification(email,code)}
  catch(e){
   await db.execute("DELETE FROM customer_account_challenges WHERE id=?",[challengeId]).catch(()=>{});
   throw e;
  }
  res.status(202).json({accepted:true,message:"Codigo enviado para o email. Validade de 10 minutos."});
 }));
 router.post("/verify",asyncRoute(async(req,res)=>{
  const email=normEmail(req.body?.email),code=req.body?.code;
  throttle(req,"verify",email,12);
  if(!EMAIL.test(email)||typeof code!=="string"||!/^\d{6}$/.test(code))throw error(400,"codigo_invalido");
  const conn=await db.getConnection();
  let account;
  try{
   await conn.beginTransaction();
   const [rows]=await conn.execute(`SELECT id,name,email,password_hash,code_hash,attempts,
      expires_at FROM customer_account_challenges WHERE email=? ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE`,[email]);
   const ch=rows[0];
   if(!ch||Number(ch.attempts)>=5||new Date(ch.expires_at).getTime()<=Date.now())throw error(400,"codigo_invalido_ou_expirado");
   const valid=crypto.timingSafeEqual(Buffer.from(ch.code_hash,"hex"),Buffer.from(hash(ch.id+":"+email+":"+code),"hex"));
   if(!valid){await conn.execute("UPDATE customer_account_challenges SET attempts=attempts+1 WHERE id=?",[ch.id]);await conn.commit();throw error(400,"codigo_invalido_ou_expirado");}
   account={id:crypto.randomUUID(),name:ch.name,email};
   await conn.execute("INSERT INTO customer_accounts(id,name,email,password_hash,verified_at) VALUES (?,?,?,?,NOW(3))",[account.id,account.name,email,ch.password_hash]);
   await conn.execute("DELETE FROM customer_account_challenges WHERE email=?",[email]);
   await conn.commit();
  }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release()}
  const result=await createAccountSession(db,res,account);
  res.status(201).json({authenticated:true,user:result});
 }));
 router.post("/forgot-password",asyncRoute(async(req,res)=>{
  const email=normEmail(req.body?.email);
  throttle(req,"forgot-password",email,5);
  if(!EMAIL.test(email)||email.length>254)throw error(400,"email_invalido");
  const [accounts]=await db.execute("SELECT id FROM customer_accounts WHERE email=? AND verified_at IS NOT NULL LIMIT 1",[email]);
  if(accounts.length){
   const accountId=accounts[0].id;
   const [recent]=await db.execute("SELECT id FROM customer_password_resets WHERE account_id=? AND created_at>DATE_SUB(NOW(3),INTERVAL 60 SECOND) LIMIT 1",[accountId]);
   if(!recent.length){
    const token=crypto.randomBytes(32).toString("hex");
    const id=crypto.randomUUID();
    await db.execute("INSERT INTO customer_password_resets(id,account_id,token_hash,expires_at) VALUES(?,?,?,DATE_ADD(NOW(3),INTERVAL 15 MINUTE))",[id,accountId,hash(token)]);
    try{await sendPasswordReset(email,token)}
    catch(e){
     await db.execute("DELETE FROM customer_password_resets WHERE id=?",[id]).catch(()=>{});
     // Não revelar existência da conta ou o motivo da falha ao solicitante.
    }
   }
  }
  res.status(202).json({accepted:true,message:"Se o e-mail estiver cadastrado, você receberá as instruções para redefinir sua senha."});
 }));
 router.post("/reset-password",asyncRoute(async(req,res)=>{
  const token=req.body?.token, password=req.body?.newPassword;
  throttle(req,"reset-password",typeof token==="string"?token.slice(0,64):"",10);
  if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token)||
     typeof password!=="string"||password.length<10||password.length>128||
     !/[A-Za-z]/.test(password)||!/[0-9]/.test(password))
    throw error(400,"redefinicao_invalida");
  const tokenHash=hash(token);
  const conn=await db.getConnection();
  try{
   await conn.beginTransaction();
   const [rows]=await conn.execute("SELECT id,account_id,expires_at,used_at FROM customer_password_resets WHERE token_hash=? FOR UPDATE",[tokenHash]);
   const reset=rows[0];
   if(!reset||reset.used_at||new Date(reset.expires_at).getTime()<=Date.now())throw error(400,"link_invalido_ou_expirado");
   const hashed=await bcrypt.hash(password,12);
   await conn.execute("UPDATE customer_accounts SET password_hash=? WHERE id=?",[hashed,reset.account_id]);
   await conn.execute("UPDATE customer_account_sessions SET revoked_at=NOW(3) WHERE account_id=? AND revoked_at IS NULL",[reset.account_id]);
   await conn.execute("UPDATE customer_password_resets SET used_at=NOW(3) WHERE account_id=? AND used_at IS NULL",[reset.account_id]);
   await conn.commit();
  }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release()}
  res.json({changed:true});
 }));
 router.post("/login",asyncRoute(async(req,res)=>{
  const email=normEmail(req.body?.email),password=req.body?.password;
  throttle(req,"login",email,10);
  if(!EMAIL.test(email)||typeof password!=="string"||password.length>256)throw error(401,"credenciais_invalidas");
  const [rows]=await db.execute("SELECT id,name,email,password_hash FROM customer_accounts WHERE email=? AND verified_at IS NOT NULL LIMIT 1",[email]);
  const ok=rows.length&&await bcrypt.compare(password,rows[0].password_hash);
  if(!ok)throw error(401,"credenciais_invalidas");
  const result=await createAccountSession(db,res,rows[0]);
  res.json({authenticated:true,user:result});
 }));


 // AVANCE_MODERATED_AVATAR_V2

 let avatarBusy=false;

 const avatarPath=id=>{
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(String(id)))
   throw error(400,"Conta inválida.");

  return "/var/www/Site-Avance-Modas/backend/customer-avatars/"
   +id+".jpg";
 };

 function analyzeAvatar(buffer){

  return new Promise((resolve,reject)=>{

   const child=spawn(
    "/opt/avance-avatar-moderation/venv/bin/python",
    ["/opt/avance-avatar-moderation/moderate.py"],
    {
     stdio:["pipe","pipe","ignore"],
     env:{
      ...process.env,
      HF_HUB_OFFLINE:"1",
      TRANSFORMERS_OFFLINE:"1",
      OMP_NUM_THREADS:"2",
      MKL_NUM_THREADS:"2"
     }
    }
   );

   let output="";
   let expired=false;

   const timer=setTimeout(()=>{
    expired=true;
    child.kill("SIGKILL");
   },24000);

   child.stdout.on("data",chunk=>{
    output+=chunk.toString();

    if(output.length>150000)
     child.kill("SIGKILL");
   });

   child.stdin.on("error",()=>{});

   child.once("error",()=>{
    clearTimeout(timer);
    reject(Error("moderation_unavailable"));
   });

   child.once("close",code=>{
    clearTimeout(timer);

    if(code!==0||expired){
     reject(Error("moderation_unavailable"));
     return;
    }

    try{
     resolve(JSON.parse(output));
    }catch{
     reject(Error("moderation_unavailable"));
    }
   });

   child.stdin.end(buffer);

  });
 }

 router.get("/avatar",asyncRoute(async(req,res)=>{

  const user=await customerFromCookie(db,req);

  if(!user)throw error(401,"login_necessario");

  const file=avatarPath(user.id);

  if(!fs.existsSync(file))
   return res.status(404).json({error:"sem_foto"});

  res.set({
   "Cache-Control":"private, no-store",
   "X-Content-Type-Options":"nosniff",
   "Content-Type":"image/jpeg"
  });

  res.sendFile(file);

 }));

 router.post("/avatar",asyncRoute(async(req,res)=>{

  const user=await customerFromCookie(db,req);

  if(!user)throw error(401,"login_necessario");

  throttle(req,"avatar",user.email,10);

  const raw=req.body?.image;

  if(typeof raw!=="string"||
     raw.length>110000||
     !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(raw))
   throw error(400,"Imagem inválida.");

  const buffer=Buffer.from(raw.split(",")[1],"base64");

  if(buffer.length<100||buffer.length>80000)
   throw error(400,"Imagem inválida.");

  if(avatarBusy)
   return res.status(503).json({
    error:"Outra imagem está sendo analisada. Tente novamente."
   });

  avatarBusy=true;

  try{

   let result;

   try{
    result=await analyzeAvatar(buffer);
   }catch{
    return res.status(503).json({
     error:"Análise temporariamente indisponível."
    });
   }

   if(result.allowed!==true){

    if(result.reason==="unavailable")
     return res.status(503).json({
      error:"Não foi possível analisar a imagem agora."
     });

    if(result.reason==="no_face")
     throw error(422,
      "Utilize uma fotografia com o rosto visível.");

    throw error(422,
     "Imagem não permitida. Escolha uma fotografia pessoal apropriada.");
   }

   if(typeof result.image!=="string"||
      result.image.length>140000)
    throw error(500,"moderation_invalid_output");

   const clean=Buffer.from(result.image,"base64");

   if(clean.length<100||clean.length>100000||
      clean[0]!==255||clean[1]!==216)
    throw error(500,"moderation_invalid_image");

   const file=avatarPath(user.id);
   const temp=file+"."+crypto.randomUUID()+".tmp";

   try{

    await fs.promises.writeFile(temp,clean,{
     mode:0o600,
     flag:"wx"
    });

    await fs.promises.rename(temp,file);

   }finally{
    await fs.promises.unlink(temp).catch(()=>{});
   }

   res.json({ok:true});

  }finally{
   avatarBusy=false;
  }

 }));

 router.delete("/avatar",asyncRoute(async(req,res)=>{

  const user=await customerFromCookie(db,req);

  if(!user)throw error(401,"login_necessario");

  if(avatarBusy)
   return res.status(503).json({
    error:"Uma foto está sendo analisada. Tente novamente."
   });

  await fs.promises.unlink(avatarPath(user.id))
   .catch(e=>{
    if(e.code!=="ENOENT")throw e;
   });

  res.json({ok:true});

 }));

 router.get("/session",asyncRoute(async(req,res)=>{
  const user=await customerFromCookie(db,req);
  if(!user)throw error(401,"login_necessario");
  res.json({authenticated:true,user:{id:user.id,name:user.name,email:user.email}});
 }));
 router.post("/change-password",asyncRoute(async(req,res)=>{
  const user=await customerFromCookie(db,req);
  if(!user)throw error(401,"login_necessario");
  throttle(req,"password",user.email,8);
  const previous=req.body?.currentPassword,nextPassword=req.body?.newPassword;
  if(typeof previous!=="string"||typeof nextPassword!=="string"||
     nextPassword.length<10||nextPassword.length>128||
     !/[A-Za-z]/.test(nextPassword)||!/[0-9]/.test(nextPassword)||
     previous===nextPassword)throw error(400,"senha_invalida");
  const [rows]=await db.execute("SELECT password_hash FROM customer_accounts WHERE id=? LIMIT 1",[user.id]);
  if(!rows.length||!await bcrypt.compare(previous,rows[0].password_hash))
    throw error(401,"senha_atual_incorreta");
  const passwordHash=await bcrypt.hash(nextPassword,12);
  const conn=await db.getConnection();
  try{
    await conn.beginTransaction();
    await conn.execute("UPDATE customer_accounts SET password_hash=? WHERE id=?",[passwordHash,user.id]);
    await conn.execute("UPDATE customer_account_sessions SET revoked_at=NOW(3) WHERE account_id=? AND id<>? AND revoked_at IS NULL",[user.id,user.session_id]);
    await conn.commit();
  }catch(e){await conn.rollback().catch(()=>{});throw e}finally{conn.release();}
  res.json({changed:true});
 }));
 router.get("/activity",asyncRoute(async(req,res)=>{
  const user=await customerFromCookie(db,req);
  if(!user)throw error(401,"login_necessario");
  const [tickets]=await db.execute(`SELECT t.id,t.subject,t.status,t.updated_at,
    (SELECT id FROM sac_chat_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS last_message_id,
    (SELECT sender FROM sac_chat_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS last_sender,
    (SELECT created_at FROM sac_chat_messages WHERE ticket_id=t.id ORDER BY created_at DESC,id DESC LIMIT 1) AS last_message_at
    FROM sac_chat_tickets t WHERE t.email=? ORDER BY t.updated_at DESC LIMIT 15`,[user.email]);
  let returns=[],orders=[],orderServiceAvailable=true;
  try{
    const headers={cookie:req.headers.cookie||""};
    const [returnsResponse,ordersResponse]=await Promise.all([
      fetch("http://127.0.0.1:8130/api/buyer/requests",{headers,signal:AbortSignal.timeout(4500)}),
      fetch("http://127.0.0.1:8130/api/buyer/orders",{headers,signal:AbortSignal.timeout(8000)})
    ]);
    if(returnsResponse.ok){
      const obj=await returnsResponse.json();
      returns=Array.isArray(obj.requests)?obj.requests.slice(0,30):[];
    }else orderServiceAvailable=false;
    if(ordersResponse.ok){
      const obj=await ordersResponse.json();
      orders=(Array.isArray(obj.orders)?obj.orders:[]).slice(0,40).map(o=>({
        id:o.id,number:o.number,deliveredAt:o.deliveredAt,
        eligible:o.eligibility?.eligible===true,isDemo:o.isDemo===true,
        trackingLinks:(Array.isArray(o.trackingLinks)?o.trackingLinks:[]).slice(0,20).filter(t=>{
          try{const u=new URL(t.url);return ["https:","http:"].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password}catch{return false}
        }).map(t=>({url:t.url,company:String(t.company||"").slice(0,100),number:String(t.number||"").slice(0,100)}))
      }));
    }else orderServiceAvailable=false;
    // Associacao de demonstracao configurada privadamente.
    if((process.env.DEMO_CUSTOMER_EMAIL || '').trim().toLowerCase() !== '' && user.email.toLowerCase() === (process.env.DEMO_CUSTOMER_EMAIL || '').trim().toLowerCase()){
      const demoNumbers = (process.env.DEMO_ORDER_NUMBERS || '').split(',').map(v => v.trim()).filter(v => /^[0-9]+$/.test(v)).slice(0,20);
      const demonstration=await Promise.allSettled(demoNumbers.map(async number=>{
        const response=await fetch("http://127.0.0.1:8130/api/buyer/demo-tracking/"+number,{
          headers,signal:AbortSignal.timeout(7000)
        });
        if(!response.ok)return null;
        const {order:o}=await response.json();
        if(o?.id!=="demo-tracking-"+number||o.number!=="#"+number||!Array.isArray(o.trackingLinks))return null;
        const links=o.trackingLinks.filter(t=>{
          try{const u=new URL(t.url);return ["https:","http:"].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password}catch{return false}
        }).slice(0,20).map(t=>({url:t.url,company:String(t.company||"").slice(0,100),number:String(t.number||"").slice(0,100)}));
        return {id:o.id,number:o.number,deliveredAt:null,eligible:false,isDemo:true,trackingLinks:links};
      }));
      for(const result of demonstration){
        if(result.status==="fulfilled"&&result.value)orders.unshift(result.value);
        else if(result.status==="rejected")console.warn("[DEMO_TRACKING] indisponivel:",result.reason?.message);
      }
    }
  }catch(e){orderServiceAvailable=false;}
  let wholesaleOrders=[];
  let wholesaleServiceAvailable=true;

  try {
    const [rows]=await db.execute(`
      SELECT
        w.id,w.order_number,w.status,w.total_amount,
        w.shipping_cost,w.currency_code,
        w.payment_method,w.created_at,w.updated_at,
        w.cart_items,
        r.cart_signature AS stock_signature,
        r.quantities_json AS stock_quantities,
        r.public_note AS stock_note,
        r.revision AS stock_revision,
        r.published_at AS stock_published_at,
        t.carrier AS tracking_carrier,
        t.tracking_code,
        t.tracking_url,
        t.updated_at AS tracking_updated_at
      FROM wholesale_orders w
      LEFT JOIN wholesale_stock_reviews r
        ON r.order_id=w.id
      LEFT JOIN wholesale_tracking t
        ON t.order_id=w.id
      WHERE LOWER(TRIM(w.customer_email))=LOWER(TRIM(?))
      ORDER BY w.created_at DESC
      LIMIT 100
    `,[user.email]);


    // CUSTOMER_WHOLESALE_ITEMS_V1

    function customerOrderItems(value) {

      let items=value;

      if(Buffer.isBuffer(items)){
        items=items.toString("utf8");
      }

      if(typeof items==="string"){
        try{
          items=JSON.parse(items);
        }catch{
          return null;
        }
      }

      if(!Array.isArray(items))return null;

      const text=(v,max)=>
        typeof v==="string"?v.slice(0,max):"";

      return items.map((item,sourceIndex)=>{

        if(!item||typeof item!=="object")return null;

        const quantity=Number(item.quantity);

        if(!Number.isSafeInteger(quantity)||
           quantity<=0)return null;

        const price=
          item.price===null||
          item.price===undefined||
          item.price===""
            ?NaN:Number(item.price);

        let imageUrl=null;

        try{

          const url=new URL(item.imageUrl);

          if(
            url.protocol==="https:"&&
            !url.username&&!url.password&&
            (
              url.hostname==="cdn.shopify.com"||
              url.hostname==="avancemodas.com.br"||
              url.hostname==="www.avancemodas.com.br"
            )
          ){
            imageUrl=url.href;
          }

        }catch{}

        return {
          sourceIndex,
          title:text(item.title,300)||"Produto",
          variantTitle:text(item.variantTitle,200),
          sku:text(item.sku,100),
          quantity,
          price:Number.isFinite(price)&&price>=0
            ?price:null,
          imageUrl,
          selectedOptions:Array.isArray(
            item.selectedOptions
          )
            ?item.selectedOptions
              .filter(v=>v&&typeof v==="object")
              .slice(0,10)
              .map(v=>({
                name:text(v.name,80),
                value:text(v.value,100)
              }))
            :[]
        };

      }).filter(Boolean);
    }

    wholesaleOrders=rows.map(o=>({
      id:String(o.id),
      number:o.order_number,
      status:o.status,
      total:Number(o.total_amount),
      shipping:Number(o.shipping_cost||0),
      currency:o.currency_code||"BRL",
      paymentMethod:o.payment_method,
      createdAt:o.created_at,
      updatedAt:o.updated_at,
      items:customerOrderItems(o.cart_items),
      stockReview:publicStockReview(o),
      tracking:publicWholesaleTracking(o)
    }));
  } catch(e) {
    wholesaleServiceAvailable=false;
    console.error("[CUSTOMER_WHOLESALE] Consulta indisponivel");
  }

  res.setHeader("Cache-Control","private, no-store");
  res.json({
    tickets,returns,orders,orderServiceAvailable,
    wholesaleOrders,wholesaleServiceAvailable
  });
 }));
 router.post("/logout",asyncRoute(async(req,res)=>{
  const token=cookieValue(req);
  if(token)await db.execute("UPDATE customer_account_sessions SET revoked_at=NOW(3) WHERE token_hash=?",[hash(token)]);
  res.setHeader("Set-Cookie",sessionCookie("",0));
  res.json({ok:true});
 }));
 return router;
}
function createInternalAccountRouter({db}){
 const router=Router();
 router.get("/customer-session",asyncRoute(async(req,res)=>{
   const address=req.socket.remoteAddress||"";
   if(!["127.0.0.1","::1","::ffff:127.0.0.1"].includes(address)||
      typeof req.get("x-bridge-secret")!=="string"||req.get("x-bridge-secret")!==bridgeSecret)
     throw error(403,"forbidden");
   const user=await customerFromCookie(db,req);
   if(!user)return res.status(401).json({authenticated:false});
   res.json({authenticated:true,user:{id:user.id,sessionId:user.session_id,email:user.email,name:user.name}});
 }));
 return router;
}
export {createCustomerAccountRouter,createInternalAccountRouter,customerFromCookie};
