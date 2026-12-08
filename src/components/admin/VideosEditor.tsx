import { MODEL_VIDEO_LIMITS, modelVideoLimit } from "@/lib/model-videos-limit";
import {
 getVideoBinding,
 productBinding,
 belongsToStore,
 findEquivalentProduct,
 type VideoStore,
 type VideoProductBindings
} from "@/lib/video-product-links";

import { useState, useEffect, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { uploadSiteImage } from "@/lib/site-settings";
import { fetchProductsByType, ShopifyProduct } from "@/lib/shopify-api";
import { toast } from "sonner";
import { Plus, Trash2, Play, Video, Image as ImageIcon, Search, X, ShoppingBag } from "lucide-react";

export interface VideoItem extends VideoProductBindings {
  id: string;
  video_url: string;
  thumbnail_url: string;
  title: string;
  product_handle?: string;
  product_title?: string;
  product_price?: string;
  product_original_price?: string;
  product_image?: string;
}

export interface VideosSettings {
  videos: VideoItem[];
  video_limit?: number;
}

interface VideosEditorProps {
  settings: VideosSettings | null;
  onChange: (settings: VideosSettings) => void;
}

const createEmptyVideo = (): VideoItem => ({
  id: `video-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  video_url: "",
  thumbnail_url: "",
  title: "",
  product_handle: "",
  product_title: "",
  product_price: "",
  product_original_price: "",
  product_image: "",
});

const uploadVideo = async (file: File, path: string): Promise<string | null> => {
  if (!/\.(mp4|webm)$/i.test(file.name)) {
    throw new Error("Envie um vídeo MP4 ou WebM.");
  }
  if (file.size > 50 * 1024 * 1024) {
    throw new Error("O vídeo deve ter no máximo 50 MB.");
  }
  const body = new FormData();
  body.append("file", file);
  body.append("path", path);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 600000);

  try {
    const response = await fetch("/api/admin/site-videos", {
      method: "POST",
      credentials: "same-origin",
      body,
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Erro no envio: HTTP ${response.status}`);
    }
    if (!data.url) throw new Error("O servidor não retornou o endereço do vídeo.");
    return data.url;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("O envio demorou demais. Tente novamente.");
    }
    if (error instanceof TypeError) {
      throw new Error("Falha de conexão com o servidor durante o envio.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
};

const formatPrice = (amount: string, currencyCode: string = 'BRL') => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: currencyCode
  }).format(parseFloat(amount));
};

const VideosEditor = ({ settings, onChange }: VideosEditorProps) => {
  const [uploadingThumbnail, setUploadingThumbnail] = useState<number | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState<number | null>(null);
  // VIDEO_ADMIN_BINDINGS_V1

  const [searchingProduct,setSearchingProduct]=useState<{
    index:number;
    store:VideoStore;
  }|null>(null);

  const [catalogStore,setCatalogStore]=useState<VideoStore|null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [shopifyProducts, setShopifyProducts] = useState<ShopifyProduct[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  const videos = settings?.videos || [];
  const limitSelectId = useId();
  const limit = modelVideoLimit(settings?.video_limit, videos.length);

  const changeLimit = (value: number) => {
    if (!MODEL_VIDEO_LIMITS.some(option => option === value) || value < videos.length) return;
    onChange({ ...settings, video_limit: value, videos });
  };

  useEffect(()=>{

    if(!searchingProduct)return;

    let active=true;

    const store=searchingProduct.store;

    setLoadingProducts(true);
    setCatalogStore(null);
    setShopifyProducts([]);

    fetchProductsByType(store,250)
      .then(products=>{

        if(!active)return;

        setShopifyProducts(products);
        setCatalogStore(store);

      })
      .catch(()=>{

        if(active)toast.error(
          "Não foi possível consultar o catálogo."
        );

      })
      .finally(()=>{

        if(active)setLoadingProducts(false);

      });

    return ()=>{active=false};

  },[searchingProduct?.store]);

  const filteredProducts=shopifyProducts.filter(p=>
    searchingProduct &&
    catalogStore===searchingProduct.store &&
    belongsToStore(
      p.node.title,searchingProduct.store
    ) &&
    p.node.title.toLowerCase()
      .includes(productSearch.toLowerCase())
  );

  const updateVideos = (newVideos: VideoItem[]) => {
    onChange({ ...settings, videos: newVideos });
  };

  const addVideo = () => {
    if (videos.length >= limit) {
      toast.error(`Máximo de ${limit} vídeos permitidos`);
      return;
    }
    updateVideos([...videos, createEmptyVideo()]);
  };

  const removeVideo = (index: number) => {
    const newVideos = videos.filter((_, i) => i !== index);
    updateVideos(newVideos);
  };

  const updateVideo = (index: number, field: keyof VideoItem, value: string) => {
    const newVideos = [...videos];
    newVideos[index] = { ...newVideos[index], [field]: value };
    updateVideos(newVideos);
  };

  const selectProduct=(
    index:number,
    store:VideoStore,
    product:ShopifyProduct
  )=>{

    if(!belongsToStore(product.node.title,store)){

      toast.error(
        "Produto incompatível com esta modalidade."
      );

      return;
    }

    const binding=productBinding(product.node);

    const newVideos=[...videos];

    newVideos[index]={
      ...newVideos[index],

      ...(store==="ATACADO"
        ?{product_atacado:binding}
        :{
          ...binding,
          product_varejo:binding
        })
    };

    updateVideos(newVideos);

    setSearchingProduct(null);
    setProductSearch("");

    toast.success("Produto vinculado ao "+store+"!");
  };

  const clearProduct=(
    index:number,
    store:VideoStore
  )=>{

    const newVideos=[...videos];

    newVideos[index]={
      ...newVideos[index],

      ...(store==="ATACADO"
        ?{product_atacado:null}
        :{
          product_varejo:null,
          product_handle:"",
          product_title:"",
          product_price:"",
          product_original_price:"",
          product_image:""
        })
    };

    updateVideos(newVideos);
  };

  const automaticProduct=async(
    index:number,
    store:VideoStore
  )=>{

    const original=videos[index];

    const products=await fetchProductsByType(
      store,250
    );

    const binding=findEquivalentProduct(
      original,products,store
    );

    if(!binding){

      toast.error(
        "Nenhum equivalente único encontrado. "+
        "Selecione o produto manualmente."
      );

      return;
    }

    const product=products.find(p=>
      p.node.handle===binding.product_handle
    );

    if(product)selectProduct(index,store,product);
  };

  const handleThumbnailUpload = async (file: File, index: number) => {
    setUploadingThumbnail(index);
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `videos/thumbnail-${Date.now()}.${ext}`;
      const url = await uploadSiteImage(file, path);

      if (url) {
        updateVideo(index, 'thumbnail_url', url);
        toast.success("Thumbnail enviada!");
      } else {
        toast.error("Erro ao enviar thumbnail");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao enviar thumbnail");
    } finally {
      setUploadingThumbnail(null);
    }
  };

  const handleVideoUpload = async (file: File, index: number) => {
    if (!/\.(mp4|webm)$/i.test(file.name)) {
      toast.error("Arquivo inválido. Envie um vídeo.");
      return;
    }

    setUploadingVideo(index);
    try {
      const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
      const path = `videos/video-${Date.now()}.${ext}`;
      const url = await uploadVideo(file, path);

      if (url) {
        updateVideo(index, 'video_url', url);
        toast.success("Vídeo enviado com sucesso!");
      } else {
        toast.error("Erro ao enviar vídeo");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao enviar vídeo");
    } finally {
      setUploadingVideo(null);
    }
  };

  const moveVideo = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= videos.length) return;
    const newVideos = [...videos];
    const [removed] = newVideos.splice(fromIndex, 1);
    newVideos.splice(toIndex, 0, removed);
    updateVideos(newVideos);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Vídeos das Modelos</h3>
          <p className="text-sm text-muted-foreground">
            Adicione vídeos em formato de stories (9:16) e vincule produtos.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Label htmlFor={limitSelectId} className="text-sm">Limite de vídeos</Label>
            <select
              id={limitSelectId}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={limit}
              onChange={event => changeLimit(Number(event.target.value))}
            >
              {MODEL_VIDEO_LIMITS.map(option => (
                <option key={option} value={option} disabled={option < videos.length}>{option}</option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">{videos.length} de {limit} espaços usados</span>
          </div>
        </div>
        <Button
          onClick={addVideo}
          variant="outline"
          size="sm"
          disabled={videos.length >= limit}
        >
          <Plus className="w-4 h-4 mr-2" />
          Adicionar Vídeo
        </Button>
      </div>

      {/* Videos Grid */}
      {videos.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Play className="w-12 h-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground text-center">
              Nenhum vídeo adicionado ainda.
              <br />
              Clique em "Adicionar Vídeo" para começar.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {videos.map((video, index) => (
            <Card key={video.id} className="overflow-hidden">
              <CardContent className="p-4 space-y-4">
                <div className="flex gap-4">
                  {/* Thumbnail Preview */}
                  <div className="relative aspect-[9/16] w-32 flex-shrink-0 bg-muted rounded-lg overflow-hidden group">
                    {video.thumbnail_url ? (
                      <img
                        src={video.thumbnail_url}
                        alt={video.title || `Vídeo ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                    ) : video.video_url ? (
                      <video
                        src={video.video_url}
                        className="w-full h-full object-cover"
                        muted
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Play className="w-8 h-8 text-muted-foreground" />
                      </div>
                    )}

                    {video.video_url && (
                      <div className="absolute top-2 right-2 px-2 py-1 bg-green-500/80 rounded text-white text-[10px] font-medium flex items-center gap-1">
                        <Video className="w-3 h-3" />
                        OK
                      </div>
                    )}

                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <button
                        onClick={() => removeVideo(index)}
                        className="p-2 rounded-full bg-red-500/80 hover:bg-red-500 transition-colors"
                      >
                        <Trash2 className="w-5 h-5 text-white" />
                      </button>
                    </div>

                    {(uploadingThumbnail === index || uploadingVideo === index) && (
                      <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
                        <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span className="text-white text-xs">
                          {uploadingVideo === index ? "Enviando..." : "Enviando..."}
                        </span>
                      </div>
                    )}

                    <div className="absolute top-2 left-2 px-2 py-1 bg-black/60 rounded text-white text-xs font-medium">
                      #{index + 1}
                    </div>
                  </div>

                  {/* Fields */}
                  <div className="flex-1 space-y-3">
                    {/* Title */}
                    <div className="space-y-1">
                      <Label className="text-xs">Título do Vídeo</Label>
                      <Input
                        value={video.title}
                        onChange={(e) => updateVideo(index, 'title', e.target.value)}
                        placeholder="Ex: Look Fitness"
                        className="h-8 text-sm"
                      />
                    </div>

                    {/* Upload Buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="cursor-pointer">
                        <div className={`flex items-center justify-center gap-1 px-2 py-2 rounded-md text-xs font-medium transition-colors ${
                          video.video_url 
                            ? 'bg-green-100 text-green-700 hover:bg-green-200' 
                            : 'bg-primary text-primary-foreground hover:bg-primary/90'
                        }`}>
                          <Video className="w-3 h-3" />
                          {video.video_url ? 'Alterar' : 'Vídeo'}
                        </div>
                        <input
                          type="file"
                          accept=".mp4,.webm,video/mp4,video/webm"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleVideoUpload(file, index);
                          }}
                          disabled={uploadingVideo === index}
                        />
                      </label>

                      <label className="cursor-pointer">
                        <div className={`flex items-center justify-center gap-1 px-2 py-2 rounded-md text-xs font-medium transition-colors ${
                          video.thumbnail_url 
                            ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' 
                            : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
                        }`}>
                          <ImageIcon className="w-3 h-3" />
                          Capa
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleThumbnailUpload(file, index);
                          }}
                          disabled={uploadingThumbnail === index}
                        />
                      </label>
                    </div>

                    {/* Video URL */}
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Ou cole URL do vídeo</Label>
                      <Input
                        value={video.video_url}
                        onChange={(e) => updateVideo(index, 'video_url', e.target.value)}
                        placeholder="https://..."
                        className="h-8 text-xs"
                      />
                    </div>

                    {/* Move Buttons */}
                    <div className="flex gap-2">
                      {index > 0 && (
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => moveVideo(index, index - 1)}>
                          ← Mover
                        </Button>
                      )}
                      {index < videos.length - 1 && (
                        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => moveVideo(index, index + 1)}>
                          Mover →
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* VIDEO_ADMIN_BINDINGS_V1 */}

                {(["VAREJO","ATACADO"] as const)
                  .map(store=>{

                    const binding=getVideoBinding(
                      video,store
                    );

                    const searching=
                      searchingProduct?.index===index&&
                      searchingProduct.store===store;

                    return (

                      <div
                        key={store}
                        className="rounded-lg border p-3 space-y-3"
                      >

                        <Label className="flex items-center gap-2 font-semibold text-xs">

                          <ShoppingBag className="w-4 h-4"/>

                          Produto vinculado — {store}

                        </Label>

                        {binding?.product_handle?

                          <div className="flex items-center gap-3 rounded-md bg-muted/40 p-2">

                            {binding.product_image&&
                              <img
                                src={binding.product_image}
                                alt=""
                                className="w-12 h-12 rounded object-cover"
                              />
                            }

                            <div className="flex-1 min-w-0">

                              <p className="text-xs font-semibold break-words">

                                {binding.product_title}

                              </p>

                              <p className="text-sm font-bold">

                                {binding.product_price}

                              </p>

                              <p className="text-xs text-green-700">

                                Vinculado ao {store.toLowerCase()}

                              </p>

                            </div>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={()=>clearProduct(index,store)}
                            >

                              <X className="h-4 w-4"/>

                            </Button>

                          </div>

                        :searching?

                          <div className="space-y-2">

                            <div className="flex gap-2">

                              <Input
                                value={productSearch}
                                onChange={e=>
                                  setProductSearch(e.target.value)
                                }
                                placeholder={
                                  "Buscar produto do "+store.toLowerCase()
                                }
                                autoFocus
                                className="text-xs"
                              />

                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={()=>{

                                  setSearchingProduct(null);
                                  setProductSearch("");

                                }}
                              >

                                <X className="w-4 h-4"/>

                              </Button>

                            </div>

                            <div className="max-h-56 overflow-y-auto rounded-md border divide-y">

                              {loadingProducts?

                                <p className="p-4 text-xs text-muted-foreground">

                                  Consultando catálogo...

                                </p>

                              :filteredProducts.length===0?

                                <p className="p-4 text-xs text-muted-foreground">

                                  Nenhum produto encontrado.

                                </p>

                              :filteredProducts.map(product=>(

                                <button
                                  type="button"
                                  key={product.node.id}
                                  onClick={()=>
                                    selectProduct(index,store,product)
                                  }
                                  className="flex w-full items-center gap-2 p-2 text-left hover:bg-muted"
                                >

                                  <img
                                    src={
                                      product.node.images.edges[0]?.node.url||
                                      "/placeholder.svg"
                                    }
                                    alt=""
                                    className="w-10 h-10 rounded object-cover"
                                  />

                                  <div className="flex-1 min-w-0">

                                    <p className="text-xs font-medium break-words">

                                      {product.node.title}

                                    </p>

                                    <p className="text-xs text-muted-foreground">

                                      {productBinding(product.node).product_price}

                                    </p>

                                  </div>

                                </button>

                              ))}

                            </div>

                          </div>

                        :<>

                          <p className="text-xs text-muted-foreground">

                            {binding===undefined
                              ?"O site tentará localizar um produto equivalente."
                              :"Nenhum produto vinculado."}

                          </p>

                          <div className="flex flex-wrap gap-2">

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1 text-xs"
                              onClick={()=>{

                                setProductSearch("");
                                setSearchingProduct({
                                  index,store
                                });

                              }}
                            >

                              <Search className="w-4 h-4 mr-1"/>

                              Vincular produto

                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1 text-xs"
                              onClick={()=>
                                automaticProduct(index,store)
                              }
                            >

                              Localizar equivalente

                            </Button>

                          </div>

                        </>}

                      </div>

                    );
                  })}

              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Help Text */}
      <div className="p-4 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg">
        <p className="text-sm text-blue-800 dark:text-blue-300">
          <strong>Dicas:</strong>
        </p>
        <ul className="text-xs text-blue-700 dark:text-blue-400 mt-1 space-y-1 list-disc list-inside">
          <li>Vídeos em formato vertical (9:16) ficam melhores</li>
          <li>Vincule um produto para exibir informações e botão de compra no vídeo</li>
          <li>No site, o vídeo toca automaticamente em loop</li>
        </ul>
      </div>
    </div>
  );
};

export default VideosEditor;
