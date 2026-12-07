import data from "../../../public/marketing/shots/shots.json";
import { SHOTS } from "@/components/marketing/shotsManifest";
import type { ShotId } from "@/components/marketing/shotsManifest";

/**
 * The screenshots as the page uses them: the saved file, its real pixel size (so the page reserves its space and nothing shifts) and the
 * hand-written alt text from the manifest. The files and shots.json are written by `npm run shots` (scripts/marketing-shots.mts).
 */

export interface Shot {
  id: ShotId;
  src: string;
  width: number;
  height: number;
  alt: string;
  device: "macbook" | "iphone";
}

interface Saved { id: string; file: string; width: number; height: number }
const saved = (data as { shots: Saved[] }).shots;

export function shot(id: ShotId): Shot {
  const spec = SHOTS.find((s) => s.id === id);
  const file = saved.find((s) => s.id === id);
  if (!spec || !file) throw new Error(`No screenshot "${id}": run npm run shots.`);
  return { id, src: `/marketing/shots/${file.file}`, width: file.width, height: file.height, alt: spec.alt, device: spec.device };
}

export const SHOT_LIST = (): Shot[] => SHOTS.map((s) => shot(s.id));
