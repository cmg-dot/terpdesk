import type { ReactNode } from "react";
import { IphoneBezel, MacbookBezel } from "@/components/marketing/device/Bezels";

/** The real-device frame around a screenshot: a MacBook for a desktop shot, an iPhone for a mobile one (Bezels.tsx). Server markup. */
export type DeviceKind = "macbook" | "iphone";

export function DeviceFrame({ kind, children, className = "" }: { kind: DeviceKind; children: ReactNode; className?: string }) {
  return kind === "macbook" ? <MacbookBezel className={className}>{children}</MacbookBezel> : <IphoneBezel className={className}>{children}</IphoneBezel>;
}
