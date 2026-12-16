"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { CouponInput } from "@/lib/pricing";

export interface CartItem {
  productId: string;
  variantId: string | null;
  slug: string;
  nameEn: string;
  nameAr: string;
  unitPriceKwd: number;
  imageUrl: string;
  size: string | null;
  colorName: string | null;
  quantity: number;
  maxStock?: number;
  bundleWith?: string[];
  bundleDiscountPercent?: number;
  purchaseType?: "one_time" | "subscription";
  intervalWeeks?: 2 | 4 | 6;
  isSubscribable?: boolean;
  subscriptionDiscountPercent?: number | null;
  expressEligible?: boolean;
  rewardPointsOverride?: number | null;
  dimensionLabel?: string | null;
}

export interface ActivePetSummary {
  name: string;
  species: "dog" | "cat" | "bird" | "small_pet";
  recommendedSize: "XS" | "S" | "M" | "L" | "XL" | null;
}

interface ShopState {
  cart: CartItem[];
  wishlistIds: string[];
  appliedCoupon: CouponInput | null;
  activePet: ActivePetSummary | null;
  cartDrawerOpen: boolean;
  pdpStickyBarVisible: boolean;
  portalInView: boolean;
  deliveryPreference: "standard" | "express";
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  setPdpStickyBarVisible: (visible: boolean) => void;
  setPortalInView: (visible: boolean) => void;
  setDeliveryPreference: (pref: "standard" | "express") => void;
  addToCart: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  updateQuantity: (
    productId: string,
    variantId: string | null,
    qty: number,
    purchaseType?: "one_time" | "subscription",
    intervalWeeks?: 2 | 4 | 6,
  ) => void;
  updateCartItemPurchase: (
    productId: string,
    variantId: string | null,
    oldPurchaseType: "one_time" | "subscription",
    oldIntervalWeeks: 2 | 4 | 6 | undefined,
    purchaseType: "one_time" | "subscription",
    intervalWeeks?: 2 | 4 | 6,
  ) => void;
  syncVariantStock: (availability: Record<string, number>) => void;
  removeFromCart: (
    productId: string,
    variantId: string | null,
    purchaseType?: "one_time" | "subscription",
    intervalWeeks?: 2 | 4 | 6,
  ) => void;
  toggleWishlist: (productId: string) => boolean;
  setAppliedCoupon: (coupon: CouponInput | null) => void;
  setActivePet: (pet: ActivePetSummary | null) => void;
  clearCart: () => void;
}

export const useShopStore = create<ShopState>()(
  persist(
    (set, get) => ({
      cart: [],
      wishlistIds: [],
      appliedCoupon: null,
      activePet: null,
      cartDrawerOpen: false,
      pdpStickyBarVisible: false,
      portalInView: false,
      deliveryPreference: "standard",
      openCartDrawer: () => set({ cartDrawerOpen: true }),
      closeCartDrawer: () => set({ cartDrawerOpen: false }),
      setPdpStickyBarVisible: (visible) => set({ pdpStickyBarVisible: visible }),
      setPortalInView: (visible) => set({ portalInView: visible }),
      setDeliveryPreference: (pref) => set({ deliveryPreference: pref }),
      addToCart: (item, qty = 1) =>
        set((state) => {
          const pt = item.purchaseType ?? "one_time";
          const iw = pt === "subscription" ? item.intervalWeeks : undefined;
          const existingIndex = state.cart.findIndex(
            (entry) =>
              entry.productId === item.productId &&
              entry.variantId === item.variantId &&
              (entry.purchaseType ?? "one_time") === pt &&
              ((entry.purchaseType ?? "one_time") === "subscription" ? entry.intervalWeeks : undefined) === iw,
          );
          if (existingIndex >= 0) {
            const next = [...state.cart];
            const current = next[existingIndex];
            if (current) {
              const limit = item.maxStock ?? current.maxStock ?? 50;
              next[existingIndex] = {
                ...current,
                ...item,
                purchaseType: pt,
                intervalWeeks: iw,
                quantity: Math.min(limit, current.quantity + qty),
              };
            }
            return { cart: next };
          }
          const limit = item.maxStock ?? 50;
          return {
            cart: [
              ...state.cart,
              {
                ...item,
                purchaseType: pt,
                intervalWeeks: iw,
                quantity: Math.min(limit, Math.max(1, qty)),
              },
            ],
          };
        }),
      updateQuantity: (productId, variantId, qty, purchaseType, intervalWeeks) =>
        set((state) => {
          const matchesLine = (entry: CartItem) => {
            if (entry.productId !== productId || entry.variantId !== variantId) return false;
            if (!purchaseType) return true;
            const entryPt = entry.purchaseType ?? "one_time";
            const entryIw = entryPt === "subscription" ? entry.intervalWeeks : undefined;
            const targetIw = purchaseType === "subscription" ? intervalWeeks : undefined;
            return entryPt === purchaseType && entryIw === targetIw;
          };
          if (qty <= 0) {
            return {
              cart: state.cart.filter((entry) => !matchesLine(entry)),
            };
          }
          return {
            cart: state.cart.map((entry) => {
              if (!matchesLine(entry)) return entry;
              const limit = entry.maxStock ?? 50;
              return { ...entry, quantity: Math.min(limit, qty) };
            }),
          };
        }),
      updateCartItemPurchase: (
        productId,
        variantId,
        oldPurchaseType,
        oldIntervalWeeks,
        purchaseType,
        intervalWeeks,
      ) =>
        set((state) => {
          const nextIw = purchaseType === "subscription" ? intervalWeeks : undefined;
          const oldIw = oldPurchaseType === "subscription" ? oldIntervalWeeks : undefined;
          const sourceIdx = state.cart.findIndex(
            (e) =>
              e.productId === productId &&
              e.variantId === variantId &&
              (e.purchaseType ?? "one_time") === oldPurchaseType &&
              ((e.purchaseType ?? "one_time") === "subscription" ? e.intervalWeeks : undefined) === oldIw,
          );
          if (sourceIdx < 0) return state;
          const source = state.cart[sourceIdx]!;
          const targetIdx = state.cart.findIndex(
            (e, idx) =>
              idx !== sourceIdx &&
              e.productId === productId &&
              e.variantId === variantId &&
              (e.purchaseType ?? "one_time") === purchaseType &&
              ((e.purchaseType ?? "one_time") === "subscription" ? e.intervalWeeks : undefined) === nextIw,
          );
          if (targetIdx >= 0) {
            const next = state.cart.filter((_, idx) => idx !== sourceIdx);
            const mergedIdx = targetIdx > sourceIdx ? targetIdx - 1 : targetIdx;
            const target = next[mergedIdx]!;
            const limit = target.maxStock ?? 50;
            next[mergedIdx] = {
              ...target,
              quantity: Math.min(limit, target.quantity + source.quantity),
            };
            return { cart: next };
          }
          return {
            cart: state.cart.map((e, idx) =>
              idx === sourceIdx ? { ...e, purchaseType, intervalWeeks: nextIw } : e,
            ),
          };
        }),
      syncVariantStock: (availability) =>
        set((state) => ({
          cart: state.cart.map((entry) => {
            if (!entry.variantId) return entry;
            const liveMax = availability[entry.variantId];
            if (typeof liveMax !== "number") return entry;
            return { ...entry, maxStock: liveMax };
          }),
        })),
      removeFromCart: (productId, variantId, purchaseType, intervalWeeks) =>
        set((state) => ({
          cart: state.cart.filter((entry) => {
            if (entry.productId !== productId || entry.variantId !== variantId) return true;
            if (!purchaseType) return false;
            const entryPt = entry.purchaseType ?? "one_time";
            const entryIw = entryPt === "subscription" ? entry.intervalWeeks : undefined;
            const targetIw = purchaseType === "subscription" ? intervalWeeks : undefined;
            return !(entryPt === purchaseType && entryIw === targetIw);
          }),
        })),
      toggleWishlist: (productId) => {
        const exists = get().wishlistIds.includes(productId);
        set((state) => ({
          wishlistIds: exists
            ? state.wishlistIds.filter((id) => id !== productId)
            : [...state.wishlistIds, productId],
        }));
        return !exists;
      },
      setAppliedCoupon: (coupon) => set({ appliedCoupon: coupon }),
      setActivePet: (pet) => set({ activePet: pet }),
      clearCart: () => set({ cart: [], appliedCoupon: null, deliveryPreference: "standard" }),
    }),
    {
      name: "pawvia-shop-storage",
      partialize: (state) => ({
        cart: state.cart,
        wishlistIds: state.wishlistIds,
        appliedCoupon: state.appliedCoupon,
        activePet: state.activePet,
        deliveryPreference: state.deliveryPreference,
      }),
    },
  ),
);
