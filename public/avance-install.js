(()=>{
'use strict';
if ('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{}),{once:true});
let deferredPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredPrompt=event;const btn=document.getElementById('avance-app-install');if(btn)btn.dataset.available='true';});
window.addEventListener('appinstalled',()=>{deferredPrompt=null;const btn=document.getElementById('avance-app-install');if(btn){btn.textContent='Aplicativo instalado';btn.disabled=true;}});
const style=document.createElement('style');style.textContent=`
#avance-app-install-section{margin:24px auto 0;max-width:1130px;padding:19px 20px;background:rgba(255,255,255,.075);border:1px solid rgba(255,255,255,.2);border-radius:14px;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:17px;flex-wrap:wrap;font-family:inherit}
#avance-app-install-section .avance-app-title{font-weight:700;font-size:15px;line-height:1.4}
#avance-app-install-section .avance-app-desc{font-size:12px;opacity:.83;line-height:1.6;margin:4px 0 0}
#avance-app-install{border:1px solid rgba(255,255,255,.3);border-radius:11px;background:#fff;color:#151515;display:inline-flex;gap:11px;align-items:center;justify-content:center;padding:11px 17px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;min-height:51px;transition:transform .2s,background .2s}
#avance-app-install:hover{background:#f1f1f1;transform:translateY(-2px)}#avance-app-install svg{flex-shrink:0}
#avance-install-dialog{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:2147483000;display:grid;place-items:center;padding:18px}
#avance-install-dialog .avance-modal{background:white;color:#161616;width:min(440px,100%);border-radius:17px;padding:27px 24px;box-shadow:0 18px 60px rgba(0,0,0,.3);font-family:system-ui,sans-serif}
#avance-install-dialog h2{font-size:21px;line-height:1.3;font-weight:700;margin:0 0 15px}#avance-install-dialog p,#avance-install-dialog li{font-size:14px;line-height:1.65;color:#434343}#avance-install-dialog ol{padding-left:20px;margin:12px 0 20px}#avance-install-dialog button{background:#161616;color:white;border:0;border-radius:10px;padding:12px 20px;cursor:pointer;font-weight:600}
@media(max-width:580px){#avance-app-install-section{margin:18px 12px 0;padding:16px}#avance-app-install{width:100%}}
`;document.head.appendChild(style);
const playIcon=`<svg xmlns="http://www.w3.org/2000/svg" width="25" height="28" viewBox="0 0 26 30" aria-hidden="true"><path fill="#34A853" d="M1 1v28l13-14z"/><path fill="#4285F4" d="M1 1l15 12-3 2z"/><path fill="#FBBC04" d="M1 29l15-12-3-2z"/><path fill="#EA4335" d="M16 13l8 5c2 1 2 2 0 3l-8 5-3-11z" transform="translate(0 -6)"/></svg>`;
function dialog(){let existing=document.getElementById('avance-install-dialog');if(existing)return;const isiOS=/iPhone|iPad|iPod/.test(navigator.userAgent);const android=/Android/.test(navigator.userAgent);const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const el=document.createElement('div');el.id='avance-install-dialog';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Como instalar a Avance Modas');el.innerHTML='<div class="avance-modal"><h2>Instalar Avance Modas</h2><p id="avance-install-instruction"></p><ol id="avance-install-steps"></ol><button type="button" id="avance-install-close">Entendi</button></div>';
document.body.appendChild(el);let intro,steps;
if(standalone){intro='O aplicativo Avance Modas já está aberto no modo instalado.';steps=[];}
else if(isiOS){intro='No iPhone, a instalação é feita pelo Safari:';steps=['Abra este site no Safari.','Toque em Compartilhar (quadrado com seta para cima).','Escolha Adicionar à Tela de Início e confirme.'];}
else if(android){intro='No Android, a instalação pode ser feita pelo menu do Chrome:';steps=['Abra o site no Google Chrome.','Toque no menu ⋮ do navegador.','Escolha Instalar app ou Adicionar à tela inicial e confirme.'];}
else {intro='Para instalar o app, abra o site em um navegador compatível no celular:';steps=['No Android, use Chrome e selecione Instalar app no menu.','No iPhone, use Safari e selecione Compartilhar → Adicionar à Tela de Início.'];}
el.querySelector('#avance-install-instruction').textContent=intro;const list=el.querySelector('#avance-install-steps');steps.forEach(t=>{const li=document.createElement('li');li.textContent=t;list.appendChild(li)});
const close=()=>el.remove();el.querySelector('#avance-install-close').addEventListener('click',close);el.addEventListener('click',e=>{if(e.target===el)close()});el.addEventListener('keydown',e=>{if(e.key==='Escape')close()});el.querySelector('#avance-install-close').focus();}
async function install(){if(deferredPrompt){const event=deferredPrompt;deferredPrompt=null;try{await event.prompt();const outcome=await event.userChoice;if(outcome.outcome==='accepted')return;}catch{} }dialog();}
function renderFooter(){const footer=document.querySelector('footer');if(!footer||footer.querySelector('#avance-app-install-section'))return;const el=document.createElement('section');el.id='avance-app-install-section';el.setAttribute('aria-label','Instale o aplicativo Avance Modas');el.innerHTML='<div><div class="avance-app-title">Avance Modas no seu celular</div><p class="avance-app-desc">Instale nossa loja como aplicativo para acessar produtos, pedidos e atendimento com praticidade.</p></div><button type="button" id="avance-app-install" aria-label="Instalar aplicativo Avance Modas">'+playIcon+'<span>Instalar aplicativo</span></button>';footer.appendChild(el);el.querySelector('button').addEventListener('click',install);}
renderFooter();let pending=false;new MutationObserver(()=>{if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;renderFooter()})}}).observe(document.getElementById('root')||document.body,{childList:true,subtree:true});
})();