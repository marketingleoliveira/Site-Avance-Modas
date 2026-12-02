import { useState, useRef, useEffect } from "react";
import { Forward, Link2, Check } from "lucide-react";
import { toast } from "sonner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover";

interface Props {
  handle: string;
}

export default function ProductShare({ handle }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // AVANCE_SHARE_HOVER_V2
  const closeTimer = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const openOnHover = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    cancelClose();
    setOpen(true);
  };

  const closeOnLeave = (event: React.PointerEvent) => {
    if (event.pointerType !== "mouse") return;

    cancelClose();

    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current);
      }
    };
  }, []);


  const productUrl =
    `https://avancemodas.com.br/produto/${encodeURIComponent(handle)}`;

  const whatsappUrl =
    `https://wa.me/?text=${encodeURIComponent(productUrl)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(productUrl);

      setCopied(true);
      toast.success("Link copiado!");

      window.setTimeout(() => setCopied(false), 2000);

    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>

      <PopoverTrigger asChild>
        <button
          type="button"
          onPointerEnter={openOnHover}
          onPointerLeave={closeOnLeave}
          onClick={event => {
            if (
              event.detail !== 0 &&
              window.matchMedia("(hover: hover) and (pointer: fine)").matches
            ) {
              event.preventDefault();
              cancelClose();
              setOpen(true);
            }
          }}
          aria-label="Compartilhar produto"
          title="Compartilhar produto"
          className="flex items-center justify-center w-9 h-9 text-foreground hover:opacity-60 transition-opacity"
        >
          <Forward
            className="w-6 h-6"
            strokeWidth={1.5}
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={2}
        onPointerEnter={openOnHover}
        onPointerLeave={closeOnLeave}
        onOpenAutoFocus={event => event.preventDefault()}

        className="w-auto p-1.5 border-0 shadow-none bg-background"
      >

        <div className="flex items-center gap-2">

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Compartilhar pelo WhatsApp"
            title="Compartilhar pelo WhatsApp"
            className="w-8 h-8 rounded-full bg-[#25D366] text-white flex items-center justify-center hover:opacity-80 transition-opacity"
          >

            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-5 h-5"
              aria-hidden="true"
            >
              <path d="M12.04 2a9.83 9.83 0 0 0-8.53 14.72L2 22l5.44-1.43A9.96 9.96 0 1 0 12.04 2Zm0 18.12a8.1 8.1 0 0 1-4.13-1.13l-.3-.18-3.23.85.86-3.14-.2-.32a8.14 8.14 0 1 1 7 3.92Zm4.47-6.09c-.25-.12-1.47-.72-1.7-.81-.23-.08-.4-.12-.57.13-.16.25-.64.81-.79.98-.14.16-.29.18-.54.06a6.78 6.78 0 0 1-2-1.24 7.48 7.48 0 0 1-1.38-1.72c-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.13-.56-1.35-.76-1.85-.2-.48-.41-.42-.57-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.87.86-.87 2.08s.9 2.41 1.02 2.58c.13.16 1.76 2.68 4.26 3.76.59.26 1.06.41 1.42.53.6.19 1.14.16 1.57.1.48-.07 1.47-.61 1.68-1.19.21-.58.21-1.08.14-1.19-.06-.1-.22-.16-.47-.29Z"/>
            </svg>

          </a>

          <button
            type="button"
            onClick={copyLink}
            aria-label="Copiar link do produto"
            title="Copiar link do produto"
            className="w-8 h-8 rounded-full bg-secondary text-foreground flex items-center justify-center hover:opacity-80 transition-opacity"
          >
            {copied
              ? <Check className="w-4 h-4" />
              : <Link2 className="w-5 h-5" />
            }
          </button>

        </div>
      </PopoverContent>
    </Popover>
  );
}
