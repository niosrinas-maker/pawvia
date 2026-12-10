"use client";

import { useState } from "react";
import { Heart, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AppLocale } from "@/lib/config";
import { DEMO_PRODUCTS } from "@/lib/demo-data";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select, Textarea } from "@/components/ui/FormFields";
import { Modal } from "@/components/ui/Overlay";
import { PawviaWordmark } from "@/components/ui/PawviaWordmark";
import { Price } from "@/components/ui/Price";
import { ProductCard } from "@/components/ui/ProductCard";
import { RatingStars } from "@/components/ui/RatingStars";
import { Skeleton } from "@/components/ui/Skeleton";
import { Slider } from "@/components/ui/Slider";
import { Swatch } from "@/components/ui/Swatch";
import { SegmentedControl } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { TrustBar } from "@/components/ui/TrustBar";

export function StyleguideClient({ locale }: { locale: AppLocale | string }) {
  const t = useTranslations("styleguide");
  const tCommon = useTranslations("common");
  const tProduct = useTranslations("product");
  const { toast } = useToast();

  const [selectedChip, setSelectedChip] = useState("clothing");
  const [selectedSwatch, setSelectedSwatch] = useState("#F299A9");
  const [activeTab, setActiveTab] = useState("overview");
  const [intensity, setIntensity] = useState(65);
  const [modalOpen, setModalOpen] = useState(false);

  const sampleProduct = DEMO_PRODUCTS[0]!;

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-[24px] bg-white p-6 shadow-paw-card sm:p-8 text-start">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PawviaWordmark size="lg" />
          <Badge variant="bestseller">{locale.toUpperCase()}</Badge>
        </div>
        <h1 className="mt-4 font-display text-3xl font-bold text-chocolate">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-chocolate-soft sm:text-base">{t("subtitle")}</p>
      </div>

      {/* Tokens & Typography */}
      <section className="rounded-[24px] bg-white p-6 shadow-paw-soft text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("tokensTitle")}</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { name: "--cream", hex: "#FFF9F3", text: "text-chocolate" },
            { name: "--blush", hex: "#F299A9", text: "text-chocolate" },
            { name: "--blush-deep", hex: "#D9566E", text: "text-white" },
            { name: "--chocolate", hex: "#4A271B", text: "text-cream" },
            { name: "--chocolate-soft", hex: "#7A5547", text: "text-cream" },
            { name: "--peach", hex: "#FDE8E4", text: "text-chocolate" },
            { name: "--success", hex: "#5E9E6E", text: "text-white" },
          ].map((token) => (
            <div
              key={token.name}
              className={`flex h-24 flex-col justify-between rounded-[18px] border border-chocolate/10 p-3 ${token.text}`}
              style={{ backgroundColor: token.hex }}
            >
              <span className="text-xs font-bold">{token.name}</span>
              <span className="font-mono text-[11px]">{token.hex}</span>
            </div>
          ))}
        </div>
        <p className="mt-5 font-script text-xl text-blush-deep">{tCommon("tagline")}</p>
      </section>

      {/* Buttons & Chips */}
      <section className="rounded-[24px] bg-white p-6 shadow-paw-soft text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("buttonsTitle")}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary CTA</Button>
          <Button variant="secondary">Secondary CTA</Button>
          <Button variant="ghost">Ghost Action</Button>
          <Button variant="icon" aria-label="Favorite">
            <Heart className="h-4 w-4 text-blush-deep" aria-hidden="true" />
          </Button>
          <Button variant="primary" loading>
            Loading
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {["clothing", "collars_leashes", "toys"].map((item) => (
            <Chip
              key={item}
              selected={selectedChip === item}
              onClick={() => setSelectedChip(item)}
            >
              {item}
            </Chip>
          ))}
        </div>
      </section>

      {/* Badges, Swatches & Ratings */}
      <section className="rounded-[24px] bg-white p-6 shadow-paw-soft text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("badgesTitle")}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <Badge variant="sale">{tProduct("sale")}</Badge>
          <Badge variant="new">{tProduct("new")}</Badge>
          <Badge variant="bestseller">{tProduct("bestSeller")}</Badge>
          <Badge variant="low_stock">{tProduct("lowStock")}</Badge>
          <Badge variant="success">Verified</Badge>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2">
            {[
              { hex: "#F299A9", name: "Blush" },
              { hex: "#4A271B", name: "Chocolate" },
              { hex: "#2C282B", name: "Charcoal" },
            ].map((swatch) => (
              <Swatch
                key={swatch.hex}
                colorHex={swatch.hex}
                label={swatch.name}
                selected={selectedSwatch === swatch.hex}
                onClick={() => setSelectedSwatch(swatch.hex)}
              />
            ))}
          </div>
          <RatingStars rating={4.8} count={34} />
          <Price priceKwd={7.5} salePriceKwd={5.75} locale={locale} size="lg" />
        </div>
      </section>

      {/* Inputs & Slider */}
      <section className="rounded-[24px] bg-white p-6 shadow-paw-soft text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("inputsTitle")}</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            id="sg-pet-name"
            label={t("inputLabel")}
            placeholder={t("inputPlaceholder")}
          />
          <Select id="sg-gov" label={t("selectLabel")}>
            <option value="hawalli">Hawalli</option>
            <option value="asimah">Al Asimah (Capital)</option>
            <option value="farwaniya">Farwaniya</option>
          </Select>
          <Textarea
            id="sg-notes"
            label={t("textareaLabel")}
            placeholder={t("textareaPlaceholder")}
          />
          <div className="flex flex-col justify-center">
            <Slider
              id="sg-intensity"
              label={t("sliderLabel")}
              valueDisplay={`${intensity}%`}
              min={0}
              max={100}
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
            />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          </div>
        </div>
      </section>

      {/* Feedback & Tabs */}
      <section className="rounded-[24px] bg-white p-6 shadow-paw-soft text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("feedbackTitle")}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <SegmentedControl
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { id: "overview", label: t("tab1") },
              { id: "fit", label: t("tab2") },
              { id: "delivery", label: t("tab3") },
            ]}
          />
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            {t("openModal")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => toast(t("toastSample"), "success")}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("triggerToast")}</span>
          </Button>
        </div>
      </section>

      {/* ProductCard & EmptyState */}
      <section className="space-y-6 text-start">
        <h2 className="font-display text-xl font-bold text-chocolate">{t("cardsTitle")}</h2>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <ProductCard product={sampleProduct} locale={locale} />
          <div className="md:col-span-2">
            <EmptyState
              title={tCommon("emptyTitle")}
              description={tCommon("emptyBody")}
              action={<Button variant="primary">{tCommon("shopNow")}</Button>}
            />
          </div>
        </div>
      </section>

      <TrustBar locale={locale} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("modalTitle")}
        closeLabel={tCommon("close")}
      >
        <p className="text-sm leading-relaxed text-chocolate-soft text-start">{t("modalBody")}</p>
      </Modal>
    </main>
  );
}
