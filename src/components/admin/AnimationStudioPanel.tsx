"use client";

import { useState } from "react";
import { AlertCircle, RotateCcw, Smartphone } from "lucide-react";
import { DEFAULT_ANIMATION_CONFIG } from "@/lib/admin/schemas";
import { cn } from "@/lib/cn";
import type {
  AnimationPreset,
  AnimationSpeed,
  ProductAnimationConfig,
  ProductWithVariants,
  StageTheme,
} from "@/types/db";
import { ProductShowcase } from "@/components/product/ProductShowcase";
import { Button } from "@/components/ui/Button";
import { CroppedImage, isPlaceholderImageEntry } from "@/components/ui/CroppedImage";
import { ProductPlaceholder } from "@/components/ui/ProductPlaceholder";
import { Slider } from "@/components/ui/Slider";
import { SegmentedControl } from "@/components/ui/Tabs";

interface AnimationStudioPanelProps {
  product: ProductWithVariants;
  config: ProductAnimationConfig;
  onChange: (next: ProductAnimationConfig) => void;
}

const PRESET_CARDS: Array<{
  id: AnimationPreset;
  title: string;
  description: string;
  miniAnimClass: string;
}> = [
  {
    id: "levitation",
    title: "3D Floating Levitation",
    description: "Gentle hover + dynamic contact shadow",
    miniAnimClass: "animate-bounce",
  },
  {
    id: "turntable",
    title: "360° Multi-Angle Spin",
    description: "Cycles through uploaded angles on spin",
    miniAnimClass: "hover:rotate-6",
  },
  {
    id: "tilt_parallax",
    title: "3D Tilt & Parallax Pop",
    description: "Pointer/touch tilt with depth sheen",
    miniAnimClass: "hover:-rotate-3",
  },
  {
    id: "flip_reveal",
    title: "3D Showcase Flip Reveal",
    description: "Flips between studio & pet-wearing view",
    miniAnimClass: "hover:scale-105",
  },
  {
    id: "sparkle_aura",
    title: "Pawvia Sparkle & Paw Aura",
    description: "Floating blush/peach festive particles",
    miniAnimClass: "animate-pulse",
  },
  {
    id: "glb_viewer",
    title: "Custom GLB/GLTF 3D Viewer",
    description: "Full orbit controls for uploaded 3D models",
    miniAnimClass: "",
  },
];

const STAGE_CARDS: Array<{ id: StageTheme; label: string; swatchClass: string }> = [
  {
    id: "warm_cream",
    label: "Warm Cream Studio",
    swatchClass: "bg-[radial-gradient(circle,#FDE8E4_0%,#FFF9F3_80%)]",
  },
  {
    id: "soft_pink",
    label: "Soft Pink Boutique",
    swatchClass: "bg-gradient-to-br from-[#FDE8E4] to-[#F299A9]",
  },
  {
    id: "minimal_white",
    label: "Clean Minimal White",
    swatchClass: "bg-gradient-to-b from-white to-[#ECEEEF]",
  },
];

export function AnimationStudioPanel({
  product,
  config,
  onChange,
}: AnimationStudioPanelProps) {
  const [phoneFrame, setPhoneFrame] = useState(false);

  const hasModel3d = Boolean(product.model_3d_url);
  const angleCount = [
    product.images.front,
    product.images.side,
    product.images.back,
    product.images.main,
  ].filter((e) => e && !isPlaceholderImageEntry(e)).length;
  const hasLifestyle = Boolean(product.images.lifestyle && product.images.lifestyle.length > 0);

  const warningMessage = (() => {
    if (config.preset === "turntable" && angleCount < 2) {
      return "Turntable works best with 2+ angles (Front, Side, Back). Upload extra angles or use Crop above.";
    }
    if (config.preset === "flip_reveal" && !hasLifestyle && !product.images.back) {
      return "Flip Reveal pairs Studio Front with a Lifestyle or Back photo. Upload one above for the back face.";
    }
    if (config.preset === "glb_viewer" && !hasModel3d) {
      return "Upload a .glb or .gltf model in Section 5 to enable the Custom 3D Viewer.";
    }
    return null;
  })();

  const hasThumb = !isPlaceholderImageEntry(product.images.main);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Left: Controls & Preset Gallery */}
      <div className="space-y-6 lg:col-span-6">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-chocolate">Animation Preset</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange(DEFAULT_ANIMATION_CONFIG)}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset to default</span>
            </Button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PRESET_CARDS.map((card) => {
              const disabled = card.id === "glb_viewer" && !hasModel3d;
              const selected = config.preset === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange({ ...config, preset: card.id })}
                  className={cn(
                    "flex items-center gap-3 rounded-[18px] border p-3 text-start transition-all cursor-pointer",
                    selected
                      ? "border-chocolate bg-peach/70 shadow-paw-soft"
                      : "border-chocolate/12 bg-white hover:bg-cream",
                    disabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[12px] bg-peach/60">
                    {hasThumb ? (
                      <CroppedImage
                        entry={product.images.main}
                        alt={card.title}
                        imgClassName={card.miniAnimClass}
                      />
                    ) : (
                      <ProductPlaceholder category={product.category} compact />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-xs font-bold text-chocolate">{card.title}</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-chocolate-soft">
                      {disabled ? "Upload a .glb/.gltf model first" : card.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed & AutoPlay */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-chocolate/10 bg-cream/65 p-4">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-chocolate-soft">
              Animation Speed
            </p>
            <SegmentedControl
              value={config.speed}
              onChange={(val) => onChange({ ...config, speed: val as AnimationSpeed })}
              options={[
                { id: "slow", label: "Slow" },
                { id: "medium", label: "Medium" },
                { id: "fast", label: "Fast" },
              ]}
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-chocolate shadow-xs">
            <input
              type="checkbox"
              checked={config.autoPlay}
              onChange={(e) => onChange({ ...config, autoPlay: e.target.checked })}
              className="h-4 w-4 accent-chocolate"
            />
            <span>Auto-Play</span>
          </label>
        </div>

        {/* Background Stage Swatches */}
        <div>
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-chocolate-soft">
            Background Stage Style
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            {STAGE_CARDS.map((stage) => {
              const active = config.stage === stage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onChange({ ...config, stage: stage.id })}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-[16px] border p-2.5 text-center transition-all cursor-pointer",
                    active
                      ? "border-chocolate bg-peach/50 shadow-paw-soft"
                      : "border-chocolate/12 bg-white hover:bg-cream",
                  )}
                >
                  <span
                    className={cn(
                      "h-8 w-full rounded-[10px] border border-chocolate/10",
                      stage.swatchClass,
                    )}
                  />
                  <span className="text-[11px] font-bold text-chocolate">{stage.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Intensity Slider */}
        <Slider
          id="studio-intensity"
          label="Effect Intensity"
          valueDisplay={`${config.intensity}%`}
          min={0}
          max={100}
          step={5}
          value={config.intensity}
          onChange={(e) => onChange({ ...config, intensity: Number(e.target.value) })}
        />

        {/* Contextual Asset Warning */}
        {warningMessage && (
          <div className="flex items-start gap-2.5 rounded-[16px] border border-warning/50 bg-warning/15 p-3.5 text-xs font-semibold text-chocolate">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>{warningMessage}</span>
          </div>
        )}
      </div>

      {/* Right: Large Live Real-Time Preview */}
      <div className="space-y-3 lg:col-span-6">
        <div className="flex items-center justify-between gap-2">
          <p className="font-display text-sm font-bold text-chocolate">
            Live Storefront Preview
          </p>
          <button
            type="button"
            onClick={() => setPhoneFrame((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
              phoneFrame
                ? "border-chocolate bg-chocolate text-cream"
                : "border-chocolate/15 bg-white text-chocolate hover:bg-peach",
            )}
          >
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{phoneFrame ? "Phone Frame: On" : "Preview in Phone Frame"}</span>
          </button>
        </div>

        <div className="flex items-center justify-center rounded-[24px] border border-chocolate/10 bg-[#F3F1EE] p-4 sm:p-6">
          <div className={cn("w-full transition-all", phoneFrame ? "max-w-[360px]" : "max-w-[460px]")}>
            <ProductShowcase
              product={{ ...product, animation_config: config }}
              config={config}
              mode="interactive_3d"
              locale="en"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
