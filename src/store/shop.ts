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
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
  setPdpStickyBarVisible: (visible: boolean) => void;
  setPortalInView: (visible: boolean) => void;
  addToCart: (item: Omit<CartItem, "quantity">, qty?: number) => void;
  updateQuantity: (productId: string, variantId: string | null, qty: number) => void;
  syncVariantStock: (availability: Record<string, number>) => void;
  removeFromCart: (productId: string, variantId: string | null) => void;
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
      openCartDrawer: () => set({ cartDrawerOpen: true }),
      closeCartDrawer: () => set({ cartDrawerOpen: false }),
      setPdpStickyBarVisible: (visible) => set({ pdpStickyBarVisible: visible }),
      setPortalInView: (visible) => set({ portalInView: visible }),
      addToCart: (item, qty = 1) =>
        set((state) => {
          const existingIndex = state.cart.findIndex(
            (entry) =>
              entry.productId === item.productId && entry.variantId === item.variantId,
          );
          if (existingIndex >= 0) {
            const next = [...state.cart];
            const current = next[existingIndex];
            if (current) {
              const limit = item.maxStock ?? current.maxStock ?? 50;
              next[existingIndex] = {
                ...current,
                ...item,
                quantity: Math.min(limit, current.quantity + qty),
              };
            }
            return { cart: next };
          }
          const limit = item.maxStock ?? 50;
          return {
            cart: [...state.cart, { ...item, quantity: Math.min(limit, Math.max(1, qty)) }],
          };
        }),
      updateQuantity: (productId, variantId, qty) =>
        set((state) => {
          if (qty <= 0) {
            return {
              cart: state.cart.filter(
                (entry) => !(entry.productId === productId && entry.variantId === variantId),
              ),
            };
          }
          return {
            cart: state.cart.map((entry) => {
              if (entry.productId !== productId || entry.variantId !== variantId) return entry;
              const limit = entry.maxStock ?? 50;
              return { ...entry, quantity: Math.min(limit, qty) };
            }),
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
      removeFromCart: (productId, variantId) =>
        set((state) => ({
          cart: state.cart.filter(
            (entry) => !(entry.productId === productId && entry.variantId === variantId),
          ),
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
      clearCart: () => set({ cart: [], appliedCoupon: null }),
    }),
    {
      name: "pawvia-shop-storage",
      partialize: (state) => ({
        cart: state.cart,
        wishlistIds: state.wishlistIds,
        appliedCoupon: state.appliedCoupon,
        activePet: state.activePet,
      }),
    },
  ),
);
