import { modelVideoLimit } from "@/lib/model-videos-limit";
import {
 getVideoBinding,
 findEquivalentProduct,
 productBinding,
 belongsToStore,
 type VideoStore,
 type VideoProductBindings,
 type VideoProductLink
} from "@/lib/video-product-links";

import {
 fetchProductsByType,
 fetchProductByHandle
} from "@/lib/shopify-api";

import { useState, useRef, useEffect } from "react";
import { Play, ShoppingBag, ChevronLeft, ChevronRight } from "lucide-react";
import { useVideosSettings } from "@/hooks/useSiteSettings";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Link } from "react-router-dom";

interface VideoItem extends VideoProductBindings {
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

const VideoCard = ({ video, index }: { video: VideoItem; index: number }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);

  useEffect(() => {
    if (videoRef.current && video.video_url) {
      videoRef.current.play().catch(() => {});
    }
  }, [video.video_url]);

  const handleClick = () => {
    if (video.video_url) {
      setSelectedVideo(video);
    }
  };

  const hasProduct = video.product_handle && video.product_title;

  return (
    <>
      <div
        onClick={handleClick}
        className="avance-look-video-card relative aspect-[9/16] bg-muted rounded-2xl overflow-hidden group cursor-pointer shadow-lg hover:shadow-2xl transition-all duration-500 hover:scale-[1.02]"
      >
        {/* Video */}
        {video.video_url ? (
          <video
            ref={videoRef}
            src={video.video_url}
            className="absolute inset-0 w-full h-full object-cover"
            muted
            loop
            playsInline
            autoPlay
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-muted to-muted-foreground/20 flex items-center justify-center">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-background/20 backdrop-blur-sm flex items-center justify-center mx-auto">
                <Play className="w-8 h-8 text-foreground/60" />
              </div>
              <p className="text-xs text-muted-foreground font-medium">
                {video.title || `Vídeo ${index + 1}`}
              </p>
            </div>
          </div>
        )}

        {/* Bottom product info overlay */}
        {hasProduct && (
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent pt-16 pb-3 px-3">
            <div className="flex items-center gap-2.5">
              {/* Small product thumbnail */}
              {video.product_image && (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden border-2 border-white/30 flex-shrink-0 bg-white/10">
                  <img 
                    src={video.product_image} 
                    alt={video.product_title} 
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              {/* Title & Price */}
              <div className="flex-1 min-w-0">
                <h4 className="text-white text-[11px] sm:text-xs font-bold uppercase truncate leading-tight">
                  {video.product_title}
                </h4>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-white text-sm sm:text-base font-black">
                    {video.product_price}
                  </span>
                </div>
                {video.product_original_price && (
                  <span className="text-red-400 text-[10px] sm:text-xs line-through font-medium">
                    {video.product_original_price}
                  </span>
                )}
              </div>
            </div>

            {/* Buy button */}
            <Link
              to={`/produto/${video.product_handle}`}
              onClick={(e) => e.stopPropagation()}
              className="mt-2 w-full flex items-center justify-center gap-1.5 py-2 bg-white text-black text-[11px] sm:text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-accent hover:text-accent-foreground transition-all duration-300"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Comprar
            </Link>
          </div>
        )}

        {/* Title-only fallback (no product linked) */}
        {!hasProduct && video.title && video.video_url && (
          <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            <p className="text-white text-sm font-medium truncate">
              {video.title}
            </p>
          </div>
        )}

        {/* Play button on hover */}
        {video.video_url && (
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-black/20 pointer-events-none">
            <div className="w-14 h-14 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-xl">
              <Play className="w-6 h-6 text-foreground fill-foreground ml-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Video Modal */}
      <Dialog open={!!selectedVideo} onOpenChange={() => setSelectedVideo(null)}>
        <DialogContent className="max-w-lg p-0 bg-black border-0 overflow-hidden">
          <div className="relative aspect-[9/16] w-full">
            {selectedVideo?.video_url && (
              <video
                src={selectedVideo.video_url}
                controls
                autoPlay
                loop
                className="w-full h-full object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

// VIDEO_STORE_BINDINGS_V1

const ModelVideosSection = ({
  store
}:{
  store:VideoStore;
}) => {

  const { settings, loading } = useVideosSettings();

  const sourceVideos=(settings?.videos ?? [])
    .filter(video => typeof video.video_url === "string" && video.video_url.trim() !== "")
    .slice(0, modelVideoLimit(settings?.video_limit, settings?.videos?.length ?? 0));

  const [resolved,setResolved]=useState<VideoItem[]>([]);
  const [resolvedKey,setResolvedKey]=useState("");

  const resolutionKey=JSON.stringify([
    store,sourceVideos
  ]);

  useEffect(()=>{

    let active=true;

    if(loading)return;

    const originals=sourceVideos as VideoItem[];

    async function resolveVideos(){

      const needsCatalog=originals.some(video=>
        getVideoBinding(video,store)===undefined
      );

      const catalog=needsCatalog
        ?await fetchProductsByType(store,250)
        :[];

      const result=await Promise.all(
        originals.map(async video=>{

          let binding:VideoProductLink|null|undefined=
            getVideoBinding(video,store);

          if(binding===undefined){

            binding=findEquivalentProduct(
              video,catalog,store
            );
          }

          // Confirma o produto e seu preco na Shopify.

          let verified:VideoProductLink|null=null;

          if(binding?.product_handle){

            const product=await fetchProductByHandle(
              binding.product_handle
            );

            if(
              product &&
              belongsToStore(product.title,store)
            ){

              verified=productBinding(product);
            }
          }

          // Nunca reaproveita um link da outra modalidade.

          return {
            ...video,
            product_handle:verified?.product_handle||"",
            product_title:verified?.product_title||"",
            product_price:verified?.product_price||"",
            product_original_price:
              verified?.product_original_price||"",
            product_image:verified?.product_image||""
          };
        })
      );

      if(active){

        setResolved(result);
        setResolvedKey(resolutionKey);
      }
    }

    resolveVideos().catch(()=>{

      if(!active)return;

      setResolved(originals.map(video=>({
        ...video,
        product_handle:"",
        product_title:"",
        product_price:"",
        product_original_price:"",
        product_image:""
      })));

      setResolvedKey(resolutionKey);
    });

    return ()=>{active=false};

  },[loading,resolutionKey]);

  // Exibe os videos durante a consulta, mas sem links
  // de produtos ainda nao verificados.

  const videos=resolvedKey===resolutionKey
    ?resolved
    :sourceVideos.map(video=>({
      ...video,
      product_handle:"",
      product_title:"",
      product_price:"",
      product_original_price:"",
      product_image:""
    }));

  // AVANCE_LOOKS_MOBILE_CAROUSEL_V1
  const carouselRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoNext, setCanGoNext] = useState(false);

  const updateCarousel = () => {
    const element = carouselRef.current;

    if (!element) return;

    const maximum =
      element.scrollWidth - element.clientWidth;

    setProgress(
      maximum > 0
        ? Math.max(0, Math.min(1, element.scrollLeft / maximum))
        : 0
    );

    setCanGoBack(element.scrollLeft > 4);
    setCanGoNext(element.scrollLeft < maximum - 4);
  };

  const moveCarousel = (direction: number) => {
    const element = carouselRef.current;

    if (!element) return;

    const card = element.querySelector<HTMLElement>(
      ".avance-look-video-card"
    );

    const distance = (card?.offsetWidth || 160) + 12;

    element.scrollBy({
      left: direction * distance,
      behavior: window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches ? "auto" : "smooth"
    });
  };

  useEffect(() => {
    const element = carouselRef.current;

    if (!element) return;

    updateCarousel();

    const observer = new ResizeObserver(updateCarousel);
    observer.observe(element);

    return () => observer.disconnect();

  }, [loading, videos.length]);


  if (!loading && videos.length === 0) {
    return null;
  }

  if (loading) {
    return (
      <section className="avance-looks-section py-14 sm:py-20 bg-secondary/30">
        <div className="container px-4 sm:px-6">
          <div className="text-center mb-10">
            <div className="h-4 w-24 bg-muted rounded animate-pulse mx-auto mb-2" />
            <div className="h-8 w-48 bg-muted rounded animate-pulse mx-auto" />
          </div>
          <div className="avance-looks-carousel grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="aspect-[9/16] bg-muted rounded-2xl animate-pulse" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="avance-looks-section py-14 sm:py-20 bg-secondary/30">
      <div className="container px-4 sm:px-6">
        {/* Section Header */}
        <div className="text-center mb-10 sm:mb-14">
          <div className="flex items-center justify-center gap-2 mb-3">
            <div className="w-8 h-[3px] bg-accent rounded-full" />
            <span className="text-[10px] sm:text-xs font-bold tracking-[0.2em] uppercase text-accent">
              Inspire-se
            </span>
            <div className="w-8 h-[3px] bg-accent rounded-full" />
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-foreground">
            Veja Nossos Looks
          </h2>
          <p className="text-sm text-muted-foreground mt-2">
            Assista e inspire-se com nossos looks favoritos
          </p>
        </div>

        {/* Videos Grid / Mobile Carousel */}
        <div
          ref={carouselRef}
          onScroll={updateCarousel}
          className="avance-looks-carousel grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5"
        >
          {videos.map((video, index) => (
            <VideoCard key={video.id || index} video={video as VideoItem} index={index} />
          ))}
        </div>

        <div className="avance-looks-navigation md:hidden">

          <button
            type="button"
            aria-label="Vídeo anterior"
            disabled={!canGoBack}
            onClick={() => moveCarousel(-1)}
            className="avance-looks-arrow"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="avance-looks-progress">
            <div
              className="avance-looks-progress-indicator"
              style={{
                left: `${progress * 65}%`
              }}
            />
          </div>

          <button
            type="button"
            aria-label="Próximo vídeo"
            disabled={!canGoNext}
            onClick={() => moveCarousel(1)}
            className="avance-looks-arrow"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

        </div>

        {videos.length > 1 && (
          <p className="avance-looks-hint md:hidden">
            Deslize para ver mais looks
          </p>
        )}
      </div>
    </section>
  );
};

export default ModelVideosSection;
