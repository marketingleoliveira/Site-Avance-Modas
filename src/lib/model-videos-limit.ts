export const MODEL_VIDEO_LIMITS = [4, 5, 6, 7, 8] as const;
export const MAX_MODEL_VIDEOS = 8;

export function modelVideoLimit(value: unknown, occupied = 0): number {
  const configured = typeof value === "number" && Number.isInteger(value) ? value : 4;
  return Math.min(MAX_MODEL_VIDEOS, Math.max(4, configured, occupied));
}
