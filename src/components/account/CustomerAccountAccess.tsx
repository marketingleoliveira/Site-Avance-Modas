import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {Loader2,UserRound,Mail,ShieldCheck} from "lucide-react";

export type Customer={id:string;name:string;email:string};
type Mode="login"|"register"|"verify"|"forgot"|"reset";
const errors:Record<string,string>={
 credenciais_invalidas:"E-mail ou senha incorretos.",
 email_ja_cadastrado:"Este e-mail já possui conta. Entre com sua senha.",
 codigo_invalido_ou_expirado:"Código inválido ou expirado. Solicite um novo código.",
 cadastro_invalido:"Preencha nome, e-mail e uma senha com pelo menos 10 caracteres, letras e números.",
 envio_de_email_indisponivel:"Não foi possível enviar o código. Tente novamente.",
 muitas_tentativas:"Muitas tentativas. Tente novamente mais tarde.",
 email_invalido:"Digite um e-mail válido.",
 redefinicao_invalida:"A senha deve ter 10 a 128 caracteres, incluindo letras e números.",
 link_invalido_ou_expirado:"Este link já foi utilizado ou expirou. Solicite outro."
};
async function request(url:string,body:object){
 const response=await fetch("/api/customer/"+url,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(errors[data.error]||"Não foi possível concluir. Verifique os dados.");
 return data;
}
export default function CustomerAccountAccess({onAuthenticated}:{onAuthenticated:(customer:Customer)=>void}){
 const [mode,setMode]=useState<Mode>(()=>new URLSearchParams(window.location.search).has("recuperar")?"reset":"login");
 const [resetToken,setResetToken]=useState(()=>new URLSearchParams(window.location.search).get("recuperar")||"");
 const [confirmPassword,setConfirmPassword]=useState("");
 useEffect(()=>{
  const onPop=()=>{const token=new URLSearchParams(window.location.search).get("recuperar")||"";setResetToken(token);setMode(token?"reset":"login")};
  window.addEventListener("popstate",onPop);
  return()=>window.removeEventListener("popstate",onPop);
 },[]);
 const [name,setName]=useState("");
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [code,setCode]=useState("");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const setStep=(m:Mode)=>{
  if(resetToken){window.history.replaceState(null,"","/meu-perfil");setResetToken("")}
  setMode(m);setError("");setNotice("");setCode("");setPassword("");setConfirmPassword("");
 };
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();setBusy(true);setError("");
  try{
   if(mode==="forgot"){
    await request("forgot-password",{email});
    setNotice("Se este e-mail estiver cadastrado, enviaremos um link para redefinir sua senha. Confira também a caixa de spam.");
   }else if(mode==="reset"){
    if(password!==confirmPassword)throw Error("As senhas não coincidem.");
    await request("reset-password",{token:resetToken,newPassword:password});
    setStep("login");setNotice("Senha redefinida com sucesso. Entre com sua nova senha.");
   }else if(mode==="register"){await request("register",{name,email,password});setPassword("");setMode("verify");setNotice("Enviamos um código de 6 dígitos para "+email+". Ele expira em 10 minutos.");}
   else if(mode==="verify"){const data=await request("verify",{email,code});onAuthenticated(data.user);}
   else{const data=await request("login",{email,password});onAuthenticated(data.user);}
  }catch(e){setError(e instanceof Error?e.message:"Erro ao acessar a conta")}
  finally{setBusy(false)}
 };
 return <div className="mx-auto max-w-2xl border rounded-lg bg-card shadow-sm p-6 md:p-8">
  <div className="flex items-center gap-2 mb-3"><UserRound className="h-5 w-5"/><h2 className="text-xl font-semibold">Minha conta Avance Modas</h2></div>
  <p className="text-sm leading-relaxed text-muted-foreground">
   Para <strong>iniciar um chamado no SAC ou solicitar trocas e devoluções</strong>, você precisa de uma conta na Avance Modas.
   <strong> Para comprar na loja, não é necessário ter cadastro.</strong>
  </p>
  {mode!=="reset"&&<div className="grid grid-cols-2 gap-2 my-6">
   <Button type="button" variant={mode==="login"?"default":"outline"} onClick={()=>setStep("login")}>Entrar</Button>
   <Button type="button" variant={mode==="register"||mode==="verify"?"default":"outline"} onClick={()=>setStep("register")}>Criar conta</Button>
  </div>}
  {mode==="reset"&&<p className="my-5 text-sm text-muted-foreground">Escolha uma nova senha para recuperar seu acesso.</p>}
  {mode==="forgot"&&<p className="my-5 text-sm text-muted-foreground">Informe seu e-mail cadastrado. Enviaremos as instruções de recuperação.</p>}
  <form className="space-y-4" onSubmit={submit}>
   {mode==="register"&&<div><Label htmlFor="customer-name">Nome completo</Label><Input id="customer-name" value={name} required minLength={2} maxLength={100} autoComplete="name" onChange={e=>setName(e.target.value)} placeholder="Seu nome"/></div>}
   {mode!=="reset"&&<div><Label htmlFor="customer-email">E-mail</Label><Input id="customer-email" type="email" required autoComplete="email" maxLength={254} readOnly={mode==="verify"} value={email} onChange={e=>setEmail(e.target.value)} placeholder="voce@exemplo.com"/></div>}
   {!["verify","forgot"].includes(mode)&&<div><Label htmlFor="customer-password">{mode==="reset"?"Nova senha":"Senha"}</Label><Input id="customer-password" type="password" required minLength={mode==="register"||mode==="reset"?10:1} maxLength={128} autoComplete={mode==="register"||mode==="reset"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==="register"||mode==="reset"?"Mínimo 10 caracteres, letras e números":"Sua senha"}/>{mode==="register"&&<p className="mt-2 text-xs text-muted-foreground">A senha precisa ter pelo menos 10 caracteres, letras e números.</p>}</div>}
   {mode==="reset"&&<div><Label htmlFor="customer-confirm-password">Confirme a nova senha</Label><Input id="customer-confirm-password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></div>}
   {mode==="verify"&&<div><Label htmlFor="customer-code">Código recebido por e-mail</Label><Input id="customer-code" required type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000"/></div>}
   {notice&&<div className="rounded-md bg-blue-50 p-3 text-sm text-blue-900"><Mail className="inline h-4 w-4 mr-2"/>{notice}</div>}
   {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
   {mode==="login"&&<button type="button" className="text-sm underline text-muted-foreground hover:text-foreground" onClick={()=>setStep("forgot")}>Esqueci minha senha</button>}
   <Button className="w-full h-12 gap-2" type="submit" disabled={busy||mode==="reset"&&!resetToken}>{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<ShieldCheck className="h-4 w-4"/>}{mode==="register"?"Criar conta e receber código":mode==="verify"?"Confirmar código e acessar":mode==="forgot"?"Enviar link de recuperação":mode==="reset"?"Redefinir senha":"Entrar na minha conta"}</Button>
   {(mode==="forgot"||mode==="reset")&&<button type="button" className="text-sm underline text-muted-foreground" onClick={()=>setStep("login")}>Voltar para entrar</button>}
   {mode==="verify"&&<button type="button" className="text-sm underline text-muted-foreground" onClick={()=>setStep("register")}>Não recebeu? Solicitar outro código</button>}
  </form>
 </div>;
}
