/**
 * Types partagés entre le serveur et le navigateur.
 * Rien ici ne doit importer de code serveur.
 */

export const SPECIES = ["cat", "dog", "rabbit", "other"] as const;
export type Species = (typeof SPECIES)[number];

export const LIMITS = {
  maxAnimals: 3,
  maxPhotosPerAnimal: 6,
  maxPhotoBytes: 15 * 1024 * 1024,
  maxCustomPromptLength: 600,
  acceptedMime: ["image/jpeg", "image/png", "image/webp"],
} as const;

export type OrderStatus =
  | "draft"
  | "preview_pending"
  | "preview_failed"
  | "preview_ready"
  | "video_pending"
  | "video_failed"
  | "video_ready";

export type JobStatus = "queued" | "processing" | "completed" | "failed";
export type JobKind = "preview_image" | "video";
export type PaymentMethod = "apple_pay" | "google_pay" | "card";

export interface TemplateText {
  title: string;
  tagline: string;
  description: string;
}

/** Une aventure telle qu'elle est exposée au site public. */
export interface TemplateView {
  id: string;
  slug: string;
  category: string;
  featured: boolean;
  custom: boolean;
  idealForGroups: boolean;
  title: string;
  tagline: string;
  description: string;
  posterUrl: string | null;
  videoUrl: string | null;
  species: Species[];
  minAnimals: number;
  maxAnimals: number;
}

export interface CategoryView {
  id: string;
  label: string;
}

export interface CatalogView {
  categories: CategoryView[];
  templates: TemplateView[];
}

export interface PricingView {
  currency: string;
  videoCents: number;
  upgrade4kCents: number;
  /** Vrai tant que les prix ne sont pas définitifs : l'interface l'indique clairement. */
  isTestPricing: boolean;
}

export interface PhotoView {
  id: string;
  url: string;
}

export interface AnimalView {
  id: string;
  name: string;
  species: Species;
  photos: PhotoView[];
}

export interface JobView {
  status: JobStatus;
  progress: number;
  attempt: number;
  /** Vrai quand le résultat vient du fournisseur de simulation (jamais une vraie génération). */
  simulated: boolean;
  url: string | null;
  errorCode: string | null;
}

export interface OrderView {
  ref: string;
  status: OrderStatus;
  createdAt: string;
  email: string | null;
  animals: AnimalView[];
  template: TemplateView | null;
  customPrompt: string | null;
  preview: JobView | null;
  video: JobView | null;
  pricing: PricingView;
  options: { watermark: boolean; upgrade4k: boolean };
  paid: boolean;
  /** Le client peut encore relancer lui-même une génération en échec (plafond d'essais non atteint). */
  canRetry: boolean;
  /** Ce que le client peut supprimer lui-même : toute la création, ses photos seulement, ou rien pour l'instant. */
  erasable: "order" | "photos" | null;
  /** Les photos ont déjà été supprimées à la demande du client. */
  photosDeleted: boolean;
  /** Durée de conservation d'une création non payée, en jours. */
  retentionDays: number;
  /** Lien public de partage : ne montre que le film, jamais les photos ni la commande. */
  shareUrl: string | null;
  /** Mode de fonctionnement des services externes, pour afficher les bandeaux « simulation ». */
  modes: { generation: string; payment: string; email: string; simulated: boolean };
}
