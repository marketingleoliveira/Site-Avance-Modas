
import { useEffect, useState } from "react";
import {
  getSiteSetting,
  invalidateSettingsCache,
  type ContactSettings
} from "@/lib/site-settings";

// AVANCE_PUBLIC_CONTACT_V1

let pending: Promise<ContactSettings|null> | null = null;

function loadContact(){

  if(!pending){

    pending=getSiteSetting<ContactSettings>(
      "contact_settings"
    ).finally(()=>{
      pending=null;
    });

  }

  return pending;
}

export function usePublicContact(){

  const [settings,setSettings] =
    useState<ContactSettings|null>(null);

  useEffect(()=>{

    let active=true;

    async function refresh(){

      try{

        const value=await loadContact();

        if(!active)return;

        if(!value){
          setSettings(null);
          return;
        }

        const number=String(
          value.whatsapp_number || ""
        ).replace(/\D/g,"");

        const email=String(
          value.email || ""
        ).trim();

        setSettings({
          ...value,
          whatsapp_number:
            /^[1-9]\d{9,14}$/.test(number)
              ?number:"",
          email:
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
              ?email:""
        });

      }catch{
        // Manter os contatos de fallback.
      }

    }

    function reload(){

      invalidateSettingsCache("contact_settings");
      void refresh();

    }

    void refresh();

    window.addEventListener("focus",reload);

    return ()=>{

      active=false;
      window.removeEventListener("focus",reload);

    };

  },[]);

  return settings;
}

export function formatContactPhone(value:string){

  const digits=value.replace(/\D/g,"");

  if(digits.startsWith("55")){

    const number=digits.slice(2);

    if(number.length===11)
      return number.replace(
        /^(\d{2})(\d{5})(\d{4})$/,
        "($1) $2-$3"
      );

    if(number.length===10)
      return number.replace(
        /^(\d{2})(\d{4})(\d{4})$/,
        "($1) $2-$3"
      );

  }

  return "+"+digits;

}
