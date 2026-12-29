"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import imageCompression from "browser-image-compression";
import { CheckCircle2, Star, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { validateImageUpload } from "@/lib/admin/upload-validation";
import type { ReviewRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/FormFields";
import { RatingStars } from "@/components/ui/RatingStars";
import { useToast } from "@/components/ui/Toast";

interface ProductReviewsSectionProps {
  productId: string;
  initialReviews: ReviewRow[];
  isSignedIn: boolean;
}

export function ProductReviewsSection({
  productId,
  initialReviews,
  isSignedIn,
}: ProductReviewsSectionProps) {
  const t = useTranslations("reviews");
  const locale = useLocale();
  const isArabic = locale === "ar";
  const { toast } = useToast();

  const [reviews] = useState<ReviewRow[]>(initialReviews);
  const [rating, setRating] = useState(5);
  const [authorName, setAuthorName] = useState("");
  const [petName, setPetName] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const avgRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : 0;

  const distribution = [5, 4, 3, 2, 1].map((star) => {
    const count = reviews.filter((r) => r.rating === star).length;
    const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
    return { star, count, pct };
  });

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (photoUrls.length >= 3) {
      toast(t("maxPhotos"), "warning");
      return;
    }

    setUploading(true);
    try {
      const next = [...photoUrls];
      for (let i = 0; i < files.length && next.length < 3; i++) {
        const file = files[i];
        if (!file) continue;
        const check = validateImageUpload({ name: file.name, type: file.type, size: file.size }, "raw");
        if (!check.ok) {
          toast(check.error, "error");
          continue;
        }
        const compressed = await imageCompression(file, {
          maxWidthOrHeight: 1200,
          maxSizeMB: 1,
          fileType: "image/webp",
          initialQuality: 0.85,
          useWebWorker: true,
        });
        const fd = new FormData();
        fd.append("file", new File([compressed], "review.webp", { type: "image/webp" }));
        fd.append("kind", "review");

        const res = await fetch("/api/account/upload", { method: "POST", body: fd });
        const data = (await res.json()) as { url?: string };
        if (res.ok && data.url) {
          next.push(data.url);
        }
      }
      setPhotoUrls(next);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          rating,
          title,
          body,
          author_name: authorName,
          pet_name: petName.trim() || null,
          pet_photo_urls: photoUrls,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast(data.error ?? t("submitError"), "error");
        return;
      }

      setSubmittedNotice(true);
      setTitle("");
      setBody("");
      setPhotoUrls([]);
      toast(t("submittedToast"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="reviews" className="mt-16 space-y-8 text-start">
      <div className="grid grid-cols-1 gap-8 rounded-[24px] border border-chocolate/10 bg-white p-6 shadow-paw-soft lg:grid-cols-12">
        {/* Rating Summary & Distribution */}
        <div className="space-y-4 lg:col-span-4">
          <h2 className="font-display text-2xl font-bold text-chocolate">{t("sectionTitle")}</h2>
          <div className="flex items-center gap-3">
            <span className="font-display text-4xl font-bold text-chocolate">
              {reviews.length > 0 ? avgRating.toFixed(1) : "—"}
            </span>
            <div>
              <RatingStars rating={avgRating || 5} count={reviews.length} />
              <p className="text-xs text-chocolate-soft">
                {t("basedOnCount", { count: reviews.length })}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            {distribution.map((row) => (
              <div key={row.star} className="flex items-center gap-2 text-xs">
                <span className="w-6 font-bold text-chocolate">{row.star}★</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-peach">
                  <div className="h-full bg-chocolate" style={{ width: `${row.pct}%` }} />
                </div>
                <span className="w-7 text-end text-chocolate-soft">{row.count}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Review Submission Form */}
        <div className="lg:col-span-8">
          {!isSignedIn ? (
            <div className="flex flex-col items-start justify-center gap-3 rounded-[20px] bg-peach/55 p-6">
              <p className="font-display text-lg font-bold text-chocolate">{t("writePromptTitle")}</p>
              <p className="text-sm text-chocolate-soft">{t("writePromptBody")}</p>
              <Link
                href="/account"
                className="inline-flex h-10 items-center rounded-full bg-chocolate px-5 text-xs font-bold text-cream"
              >
                {t("signInToReview")}
              </Link>
            </div>
          ) : submittedNotice ? (
            <div className="rounded-[20px] border border-success/30 bg-success/10 p-6">
              <p className="flex items-center gap-2 font-display text-base font-bold text-chocolate">
                <CheckCircle2 className="h-5 w-5 text-success-text" aria-hidden="true" />
                <span>{t("moderationNoticeTitle")}</span>
              </p>
              <p className="mt-1 text-sm text-chocolate-soft">{t("moderationNoticeBody")}</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-chocolate">{t("yourRating")}</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRating(s)}
                      aria-label={`${s} stars`}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          s <= rating ? "fill-warning text-warning" : "text-chocolate/25"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="rev-author"
                  required
                  label={t("authorLabel")}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                />
                <Input
                  id="rev-pet"
                  label={t("petNameLabel")}
                  value={petName}
                  onChange={(e) => setPetName(e.target.value)}
                />
              </div>

              <Input
                id="rev-title"
                required
                label={t("titleLabel")}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />

              <Textarea
                id="rev-body"
                required
                label={t("bodyLabel")}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-peach px-4 py-2 text-xs font-bold text-chocolate hover:bg-blush/50">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {uploading ? "..." : t("uploadPetPhotos", { count: photoUrls.length })}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => void handlePhotoUpload(e.target.files)}
                  />
                </label>

                <Button type="submit" variant="primary" loading={submitting}>
                  {t("submitButton")}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Approved Reviews List */}
      {reviews.length === 0 ? (
        <p className="text-sm text-chocolate-soft">{t("noReviewsYet")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {reviews.map((rev) => (
            <article
              key={rev.id}
              className="space-y-3 rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <RatingStars rating={rev.rating} />
                {rev.is_verified_purchase && (
                  <Badge variant="success">{t("verifiedPurchase")}</Badge>
                )}
              </div>

              <h3 className="font-display text-base font-bold text-chocolate">{rev.title}</h3>
              <p className="text-sm leading-relaxed text-chocolate-soft">{rev.body}</p>

              {rev.pet_photo_urls && rev.pet_photo_urls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {rev.pet_photo_urls.map((url, idx) => (
                    <div
                      key={idx}
                      className="relative h-18 w-18 overflow-hidden rounded-[12px] border border-chocolate/10"
                    >
                      <Image
                        src={url}
                        alt={
                          rev.pet_name
                            ? isArabic
                              ? `صورة ${rev.pet_name} من تقييم ${rev.author_name}`
                              : `${rev.pet_name} photo reviewed by ${rev.author_name}`
                            : isArabic
                              ? `صورة تقييم من ${rev.author_name}`
                              : `Customer review photo by ${rev.author_name}`
                        }
                        fill
                        sizes="72px"
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              )}

              <p className="text-xs font-semibold text-chocolate-soft">
                {rev.author_name}
                {rev.pet_name ? ` · ${rev.pet_name}` : ""} ·{" "}
                {new Date(rev.created_at).toLocaleDateString()}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
