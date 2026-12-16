"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Name of the astrologer whose site this is — provided once by the root layout. */
export interface BrandInfo { brandName: string; astrologerName: string; /** unlocked feature keys */ features: string[] }
const BrandContext = createContext<BrandInfo>({ brandName: "Prescription Pad", astrologerName: "", features: [] });

export function BrandProvider({ value, children }: { value: BrandInfo; children: ReactNode }) {
  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}
export function useBrand(): BrandInfo { return useContext(BrandContext); }
