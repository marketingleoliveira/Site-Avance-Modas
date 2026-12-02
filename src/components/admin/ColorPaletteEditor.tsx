
import { useEffect, useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Save,
  Palette,
  RotateCcw,
  RefreshCw,
  Image as ImageIcon
} from "lucide-react";
import { toast } from "sonner";

import {
  fetchProductsByType,
  ShopifyProduct
} from "@/lib/shopify-api";

import {
  getSiteSetting,
  updateSiteSetting
} from "@/lib/site-settings";

import {
  PALETTE_KEY,
  ProductColorPalette,
  emptyPalette,
  colorKey,
  validHex,
  getOriginalColor,
  resolveProductColor
} from "@/lib/product-color-palette";

function getColors(product:ShopifyProduct) {

  return product.node.options.find(
    option => /^(cor|color|colour)$/i.test(option.name)
  )?.values || [];

}

export default function ColorPaletteEditor(){

  const [products,setProducts] =
    useState<ShopifyProduct[]>([]);

  const [palette,setPalette] =
    useState<ProductColorPalette>(emptyPalette);

  const [scope,setScope] = useState("global");

  const [store,setStore] =
    useState<"all"|"VAREJO"|"ATACADO">("all");

  const [search,setSearch] = useState("");
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [dirty,setDirty] = useState(false);
  const [error,setError] = useState("");
  const [selectedColor,setSelectedColor] = useState("");
  const [reference,setReference] = useState("");

  async function load(){

    setLoading(true);
    setError("");

    try{

      const [current,retail,wholesale] =
        await Promise.all([
          getSiteSetting<ProductColorPalette>(PALETTE_KEY),
          fetchProductsByType("VAREJO",250),
          fetchProductsByType("ATACADO",250)
        ]);

      if(!retail.length || !wholesale.length)
        throw Error("Não foi possível carregar os catálogos.");

      const all = [...retail,...wholesale];

      const unique = Array.from(
        new Map(all.map(p=>[p.node.handle,p])).values()
      );

      setProducts(unique);

      setPalette({
        global:current?.global || {},
        products:current?.products || {}
      });

      setDirty(false);

    }catch(e){

      setError(
        e instanceof Error
          ? e.message
          : "Erro ao carregar configurações."
      );

    }finally{
      setLoading(false);
    }

  }

  useEffect(()=>{void load()},[]);

  const filteredProducts = useMemo(
    ()=>products.filter(p=>
      store==="all" ||
      p.node.title.toUpperCase().includes(store)
    ),
    [products,store]
  );

  const availableColors = useMemo(()=>{

    const source = scope==="global"
      ? products
      : products.filter(p=>p.node.handle===scope);

    const entries = new Map<string,string>();

    source.forEach(product=>{
      getColors(product).forEach(color=>{
        entries.set(colorKey(color),color);
      });
    });

    return Array.from(entries.values())
      .sort((a,b)=>a.localeCompare(b,"pt-BR"));

  },[products,scope]);

  const displayedColors = availableColors.filter(
    color=>colorKey(color).includes(colorKey(search))
  );

  const getCustom = (color:string) =>
    scope==="global"
      ? palette.global[colorKey(color)]
      : palette.products[scope]?.[colorKey(color)];

  function changeColor(color:string,hex:string){

    setDirty(true);

    const key=colorKey(color);

    setPalette(previous=>{

      if(scope==="global"){

        return {
          ...previous,
          global:{
            ...previous.global,
            [key]:hex
          }
        };

      }

      return {
        ...previous,
        products:{
          ...previous.products,
          [scope]:{
            ...previous.products[scope],
            [key]:hex
          }
        }
      };

    });

  }

  function restoreColor(color:string){

    const key=colorKey(color);

    setDirty(true);

    setPalette(previous=>{

      if(scope==="global"){

        const global={...previous.global};
        delete global[key];

        return {...previous,global};

      }

      const custom={...previous.products[scope]};
      delete custom[key];

      return {
        ...previous,
        products:{
          ...previous.products,
          [scope]:custom
        }
      };

    });

  }

  async function save(){

    if(saving||loading||error||!dirty)return;

    const values=[
      ...Object.values(palette.global),
      ...Object.values(palette.products)
        .flatMap(value=>Object.values(value))
    ];

    if(values.some(value=>!validHex(value))){

      toast.error("Confira os códigos HEX antes de salvar.");
      return;

    }

    setSaving(true);

    try{

      const ok=await updateSiteSetting(
        PALETTE_KEY,palette
      );

      if(!ok)throw Error("Não foi possível salvar.");

      setDirty(false);
      toast.success("Paleta de cores salva!");

    }catch(e){

      toast.error(
        e instanceof Error?e.message:"Erro ao salvar."
      );

    }finally{
      setSaving(false);
    }

  }

  function loadReference(file?:File){

    if(!file)return;

    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){
      toast.error("Selecione uma imagem JPG, PNG ou WEBP.");
      return;
    }

    if(file.size>10*1024*1024){
      toast.error("Imagem de até 10 MB.");
      return;
    }

    const reader=new FileReader();

    reader.onload=()=>{
      setReference(String(reader.result));
    };

    reader.readAsDataURL(file);

  }

  function sampleReference(
    event:React.MouseEvent<HTMLImageElement>
  ){

    if(!selectedColor){
      toast.error("Selecione primeiro a cor que deseja editar.");
      return;
    }

    const image=event.currentTarget;
    const rect=image.getBoundingClientRect();

    const x=Math.min(
      image.naturalWidth-1,
      Math.max(0,Math.floor(
        (event.clientX-rect.left)/rect.width
        *image.naturalWidth
      ))
    );

    const y=Math.min(
      image.naturalHeight-1,
      Math.max(0,Math.floor(
        (event.clientY-rect.top)/rect.height
        *image.naturalHeight
      ))
    );

    const canvas=document.createElement("canvas");

    canvas.width=1;
    canvas.height=1;

    const ctx=canvas.getContext("2d");

    if(!ctx)return;

    ctx.drawImage(image,x,y,1,1,0,0,1,1);

    const pixel=ctx.getImageData(0,0,1,1).data;

    const hex="#"+Array.from(pixel.slice(0,3))
      .map(v=>v.toString(16).padStart(2,"0"))
      .join("");

    changeColor(selectedColor,hex);

    toast.success("Tonalidade capturada: "+hex);

  }

  return (

    <Card>

      <CardHeader>

        <CardTitle className="flex items-center gap-2">
          <Palette className="w-5 h-5"/>
          Paleta de Cores
        </CardTitle>

        <CardDescription>
          Personalize as tonalidades sem alterar
          as variantes ou fotografias da Shopify.
        </CardDescription>

      </CardHeader>

      <CardContent className="space-y-5">

        <div className="flex flex-wrap gap-2">

          {(["all","VAREJO","ATACADO"] as const).map(type=>(

            <Button
              key={type}
              size="sm"
              variant={store===type?"default":"outline"}
              onClick={()=>{
                setStore(type);
                setScope("global");
                setSelectedColor("");
              }}
            >
              {type==="all"?"TODOS":type}
            </Button>

          ))}

        </div>

        {loading&&(
          <p className="text-sm text-muted-foreground">
            Carregando produtos e configurações...
          </p>
        )}

        {error&&(
          <div className="border rounded p-4 space-y-3">
            <p className="text-destructive text-sm">
              {error}
            </p>
            <Button onClick={load} variant="outline">
              Tentar novamente
            </Button>
          </div>
        )}

        {!loading&&!error&&<>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">

            <div className="space-y-2 min-w-0">

              <label className="text-xs font-semibold">
                Aplicar tonalidades em
              </label>

              <select
                value={scope}
                onChange={e=>{
                  setScope(e.target.value);
                  setSelectedColor("");
                }}
                className="w-full h-10 border rounded bg-background px-3 text-sm"
              >

                <option value="global">
                  Paleta global — todos os produtos
                </option>

                {filteredProducts.map(product=>(
                  <option
                    key={product.node.handle}
                    value={product.node.handle}
                  >
                    {product.node.title}
                  </option>
                ))}

              </select>

            </div>

            <div className="space-y-2">

              <label className="text-xs font-semibold">
                Buscar cor
              </label>

              <Input
                value={search}
                onChange={e=>setSearch(e.target.value)}
                placeholder="Ex.: Vinho, Pink, Verde Água..."
              />

            </div>

          </div>

          <p className="text-xs text-muted-foreground">
            {scope==="global"
              ?"Alterações globais valem para produtos sem personalização individual."
              :"Personalização exclusiva do produto selecionado."}
          </p>

          <div className="border rounded-md overflow-x-auto">

            {displayedColors.map(color=>{

              const original=getOriginalColor(color).bg;
              const custom=getCustom(color);

              const current=resolveProductColor(
                palette,
                color,
                scope==="global"?undefined:scope
              )?.bg || original;

              const value=custom ?? current;

              return (

                <div
                  key={colorKey(color)}
                  className="flex flex-wrap items-center gap-3 p-3 border-b last:border-b-0"
                >

                  <div
                    className="w-7 h-7 rounded-full border shrink-0"
                    style={{backgroundColor:original}}
                    title={"Original: "+original}
                  />

                  <div className="flex-1 min-w-[100px]">

                    <p className="text-xs font-semibold">
                      {color}
                    </p>

                    <p className="text-[10px] text-muted-foreground">
                      {custom?"Personalizada":"Cor herdada"}
                    </p>

                  </div>

                  <input
                    type="color"
                    value={validHex(value)?value:original}
                    aria-label={"Tonalidade de "+color}
                    onChange={e=>
                      changeColor(color,e.target.value)
                    }
                    className="w-9 h-9 cursor-pointer border rounded"
                  />

                  <Input
                    value={value}
                    onChange={e=>
                      changeColor(color,e.target.value)
                    }
                    className="w-[105px] h-9 font-mono text-xs"
                    maxLength={7}
                  />

                  <Button
                    size="icon"
                    variant="outline"
                    disabled={!custom}
                    title="Restaurar cor original ou global"
                    onClick={()=>restoreColor(color)}
                  >
                    <RotateCcw className="w-3.5 h-3.5"/>
                  </Button>

                  <Button
                    size="icon"
                    variant={selectedColor===color
                      ?"default":"outline"}
                    title="Capturar cor de uma imagem"
                    onClick={()=>setSelectedColor(color)}
                  >
                    <ImageIcon className="w-3.5 h-3.5"/>
                  </Button>

                </div>

              );

            })}

            {!displayedColors.length&&(
              <p className="p-4 text-sm text-muted-foreground">
                Nenhuma cor encontrada.
              </p>
            )}

          </div>

          <div className="border rounded-md p-4 space-y-3">

            <h3 className="font-semibold text-sm">
              Fotografia de referência
            </h3>

            <p className="text-xs text-muted-foreground">
              Selecione uma cor pelo ícone de imagem,
              carregue uma foto do tecido e clique
              sobre a tonalidade desejada.
              A fotografia não será enviada ao servidor.
            </p>

            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={e=>
                loadReference(e.target.files?.[0])
              }
            />

            {selectedColor&&(
              <p className="text-xs font-semibold">
                Cor selecionada: {selectedColor}
              </p>
            )}

            {reference&&(
              <img
                src={reference}
                alt="Referência da tonalidade"
                onClick={sampleReference}
                className="max-w-full max-h-[360px] w-auto h-auto cursor-crosshair rounded"
              />
            )}

          </div>

          <div className="border rounded p-4 space-y-3">

            <h3 className="text-sm font-semibold">
              Pré-visualização
            </h3>

            <div className="flex flex-wrap gap-2">

              {availableColors.map(color=>(
                <div
                  key={colorKey(color)}
                  title={color}
                  className="w-7 h-7 rounded-full border"
                  style={{
                    backgroundColor:resolveProductColor(
                      palette,
                      color,
                      scope==="global"?undefined:scope
                    )?.bg
                  }}
                />
              ))}

            </div>

          </div>

          <div className="flex flex-wrap gap-3">

            <Button
              variant="outline"
              disabled={saving||dirty}
              onClick={load}
            >
              <RefreshCw className="w-4 h-4 mr-2"/>
              Atualizar produtos
            </Button>

            <Button
              disabled={saving||!dirty}
              onClick={save}
            >
              <Save className="w-4 h-4 mr-2"/>
              {saving?"Salvando...":"Salvar paleta"}
            </Button>

          </div>

          {dirty&&(
            <p className="text-xs text-amber-700">
              Existem alterações ainda não salvas.
            </p>
          )}

        </>}

      </CardContent>

    </Card>

  );

}
