import { useState, useEffect } from "react";
import tabelaMedidas from "@/assets/tabela-medidas.jpg";

interface SizeChartTableProps {
  productHandle?: string;
}

const SizeChartTable = ({ productHandle }: SizeChartTableProps) => {
  const [customImage, setCustomImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!productHandle);

  useEffect(() => {
    let active = true;
    setCustomImage(null);
    if (!productHandle) { setLoading(false); return; }
    setLoading(true);
    fetch("/api/public/size-charts/" + encodeURIComponent(productHandle), { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Tabela indisponível");
        return response.json();
      })
      .then(data => { if (active) setCustomImage(data.image_url || null); })
      .catch(() => { if (active) setCustomImage(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [productHandle]);

  if (loading) {
    return (
      <div className="w-full aspect-video bg-muted animate-pulse rounded-lg" />
    );
  }

  const imageSrc = customImage || tabelaMedidas;

  return (
    <div className="w-full">
      <img 
        src={imageSrc} 
        alt="Tabela de Medidas" 
        className="w-full h-auto rounded-lg shadow-sm"
      />
    </div>
  );
};

export default SizeChartTable;
