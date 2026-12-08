import type { VideoProductBindings } from "./video-product-links";
import { adminUsersApi } from "@/lib/admin-users-api";
type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface HeroSlide {
  id: string;
  image_url: string;
  title: string;
  subtitle: string;
  promo_text: string;
  promo_subtitle: string;
  button_text: string;
  button_link: string;
  button_enabled?: boolean;
}

export interface HeroSettings {
  image_url?: string;
  title?: string;
  subtitle?: string;
  promo_text?: string;
  promo_subtitle?: string;
  button_text?: string;
  button_link?: string;
  slides?: HeroSlide[];
  autoplay?: boolean;
  autoplay_interval?: number;
  [key: string]: string | boolean | number | HeroSlide[] | undefined;
}

export interface StoreSelectorSettings {
  atacado_image: string;
  varejo_image: string;
  background_image: string;
  header_banner_image?: string;
  header_banner_enabled?: boolean;
  homepage_enabled?: boolean;
  [key: string]: string | boolean | undefined;
}

export interface FeatureItem {
  icon: string;
  title: string;
  description: string;
}

export interface FeaturesSettings {
  items: FeatureItem[];
  [key: string]: FeatureItem[] | string;
}

export interface ContactSettings {
  whatsapp_number: string;
  email: string;
  address: string;
  instagram: string;
  [key: string]: string;
}

export interface LayoutSettings {
  features_gap: string;
  features_columns_mobile: string;
  features_columns_desktop: string;
  products_gap: string;
  products_columns_mobile: string;
  products_columns_desktop: string;
  [key: string]: string;
}

export interface ProductSection {
  id: string;
  title: string;
  subtitle: string;
  tag_filter: string;
  limit: number;
  order: number;
}

export interface ProductSectionsSettings {
  sections: ProductSection[];
}

export interface InstagramSettings {
  username: string;
  curator_feed_id: string;
  show_section: boolean;
  button_text: string;
  subtitle_text: string;
}

export interface AtacadoSettings {
  minimum_order: number;
  show_minimum_order_notice: boolean;
  minimum_order_message: string;
}

export interface VideoItem extends VideoProductBindings {
  id: string;
  video_url: string;
  thumbnail_url: string;
  title: string;
}

export interface VideosSettings {
  videos: VideoItem[];
  video_limit?: number;
}

export interface PromoBannerSettings {
  enabled: boolean;
  tag: string;
  title: string;
  description: string;
  button_text: string;
  button_link: string;
}

export interface AnnouncementSettings {
  enabled: boolean;
  messages: string[];
  interval: number;
}

export interface CountdownBannerSettings {
  enabled: boolean;
  promo_text: string;
  button_text: string;
  button_link: string;
  end_time: string;
}

// Cache for settings to reduce DB calls
const settingsCache = new Map<string, { data: unknown; timestamp: number }>();
const CACHE_TTL = 30000; // 30 seconds


export async function getSiteSetting<T>(key: string): Promise<T | null> {
  const administrative = /^\/admin(?:\/|$)/.test(window.location.pathname);
  const cacheKey = `public:${key}`;

  if (!administrative) {
    const cached = settingsCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data as T;
    }
  }

  try {
    const endpoint = administrative
      ? `/api/admin/site-settings/${encodeURIComponent(key)}`
      : key === "shopify_config"
        ? "/api/public/shopify-config"
        : `/api/public/site-settings/${encodeURIComponent(key)}`;

    const response = await fetch(endpoint, {
      credentials: "same-origin",
      cache: "no-store"
    });

    if (response.status === 404) return null;

    if (!response.ok) {
      throw new Error(`Falha ao carregar configuracao: HTTP ${response.status}`);
    }

    const payload = await response.json();
    const result = (
      !administrative && key === "shopify_config"
        ? payload
        : payload.setting_value ?? null
    ) as T | null;

    if (!administrative && result !== null) {
      settingsCache.set(cacheKey, {
        data: result,
        timestamp: Date.now()
      });
    }

    return result;
  } catch (error) {
    console.error("Erro ao carregar configuracao do MariaDB:", key);
    if (administrative) throw error;
    return null;
  }
}

export async function updateSiteSetting<T>(
  key: string,
  value: T
): Promise<boolean> {
  try {
    const response = await fetch(
      `/api/admin/site-settings/${encodeURIComponent(key)}`,
      {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setting_value: value })
      }
    );

    if (!response.ok) {
      console.error(
        "Erro ao salvar configuracao no MariaDB:",
        key,
        response.status
      );
      return false;
    }

    const result = await response.json();
    if (result.ok !== true) return false;

    settingsCache.clear();
    return true;
  } catch {
    console.error("Falha de conexao ao salvar configuracao:", key);
    return false;
  }
}

export function invalidateSettingsCache(key?: string) {
  if (key) {
    settingsCache.delete(key);
    settingsCache.delete(`public:${key}`);
  } else {
    settingsCache.clear();
  }
}

async function getUploadErrorMessage(error: unknown): Promise<string> {
  if (!error || typeof error !== 'object') {
    return 'Falha no upload';
  }

  const possibleContext = 'context' in error ? error.context : undefined;
  if (possibleContext instanceof Response) {
    try {
      const payload = await possibleContext.clone().json() as { error?: string };
      if (payload.error) return payload.error;
    } catch {
      // Keep the default error message below.
    }
  }

  return error instanceof Error ? error.message : 'Falha no upload';
}


export async function uploadSiteImage(
  file: File,
  path: string,
  isHero: boolean = false
): Promise<string | null> {
  const allowed = new Set([
    "image/jpeg", "image/png", "image/webp", "image/gif"
  ]);

  if (!allowed.has(file.type)) {
    throw new Error("Envie uma imagem JPG, PNG, WebP ou GIF.");
  }

  if (file.size > 10 * 1024 * 1024) {
    throw new Error("A imagem deve ter no máximo 10 MB.");
  }

  if (isHero) {
    await new Promise<void>((resolve, reject) => {
      const image = new Image();
      const objectUrl = URL.createObjectURL(file);

      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve();
      };

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Não foi possível abrir a imagem selecionada."));
      };

      image.src = objectUrl;
    });
  }

  const body = new FormData();
  body.append("file", file);
  body.append("path", path);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch("/api/admin/site-images", {
      method: "POST",
      credentials: "same-origin",
      body,
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `Falha no upload: HTTP ${response.status}`);
    }

    if (!data.url) {
      throw new Error("O servidor não retornou o endereço da imagem.");
    }

    return data.url;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("O envio demorou demais. Tente novamente.");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

// Admin user management
export async function createAdminUser(
  email: string,
  password: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await adminUsersApi.create(email, password);

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error
        ? error.message
        : "Erro ao criar administrador"
    };
  }
}

export async function listAdminUsers(): Promise<{
  id: string;
  email: string;
  created_at: string;
}[]> {
  return adminUsersApi.list();
}
