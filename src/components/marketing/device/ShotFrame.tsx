import Image from "next/image";
import { IphoneBezel, MacbookBezel } from "@/components/marketing/device/Bezels";
import { shot } from "@/components/marketing/shots";
import type { ShotId } from "@/components/marketing/shotsManifest";

/**
 * A real screenshot in its device: a MacBook for a desktop shot, an iPhone for a mobile one. The saved file is served as it is (`unoptimized`:
 * it was sized when it was captured, and the image optimizer would only add a second copy) with its real width and height, so the page reserves
 * its space. Lazy unless `priority` (the hero's two pictures). Server markup.
 */
export function ShotFrame({ id, priority = false, sizes, className }: { id: ShotId; priority?: boolean; sizes?: string; className?: string }) {
  const s = shot(id);
  const picture = (
    <Image src={s.src} alt={s.alt} width={s.width} height={s.height} sizes={sizes} priority={priority} unoptimized className="block h-auto w-full" />
  );
  return s.device === "macbook" ? <MacbookBezel className={className}>{picture}</MacbookBezel> : <IphoneBezel className={className}>{picture}</IphoneBezel>;
}
