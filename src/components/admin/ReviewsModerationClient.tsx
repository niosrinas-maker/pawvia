"use client";

import Image from "next/image";
import { useState } from "react";
import { Check, Trash2, X } from "lucide-react";
import type { ReviewRow, ReviewStatus } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function ReviewsModerationClient({
  initialReviews,
}: {
  initialReviews: ReviewRow[];
}) {
  const { toast } = useToast();
  const [reviews, setReviews] = useState(initialReviews);
  const [filter, setFilter] = useState<ReviewStatus | "all">("pending");

  const filtered = reviews.filter((r) => (filter === "all" ? true : r.status === filter));

  const handleModerate = async (id: string, status: ReviewStatus) => {
    try {
      const res = await fetch("/api/admin/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) {
        toast("Failed to update review", "error");
        return;
      }
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      toast(`Review marked ${status}`);
    } catch {
      toast("Network error moderating review", "error");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/reviews?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast("Failed to delete review", "error");
        return;
      }
      setReviews((prev) => prev.filter((r) => r.id !== id));
      toast("Review deleted");
    } catch {
      toast("Network error deleting review", "error");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-chocolate">Reviews Moderation</h1>
          <p className="text-sm text-chocolate-soft">
            Approve or reject customer reviews and pet photos before they appear on PDPs.
          </p>
        </div>

        <div className="flex gap-2">
          {(["pending", "approved", "rejected", "all"] as const).map((tab) => (
            <Button
              key={tab}
              variant={filter === tab ? "primary" : "ghost"}
              size="sm"
              onClick={() => setFilter(tab)}
            >
              {tab.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-8 text-center text-sm text-chocolate-soft shadow-paw-soft">
          No reviews in this queue.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((rev) => (
            <div
              key={rev.id}
              className="space-y-3 rounded-[22px] border border-chocolate/10 bg-white p-5 shadow-paw-soft"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-bold text-chocolate">
                    {rev.title}
                  </span>
                  <Badge variant={rev.status === "approved" ? "success" : "neutral"}>
                    {rev.status}
                  </Badge>
                  {rev.is_verified_purchase && <Badge variant="bestseller">Verified Buyer</Badge>}
                  <span className="text-xs font-bold text-warning">{rev.rating}★</span>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleModerate(rev.id, "approved")}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleModerate(rev.id, "rejected")}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </Button>
                  <button
                    type="button"
                    aria-label="Delete review"
                    onClick={() => void handleDelete(rev.id)}
                    className="rounded-full p-2 text-danger hover:bg-danger/10 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-chocolate-soft">{rev.body}</p>
              <p className="text-xs text-chocolate-soft">
                By {rev.author_name} {rev.pet_name ? `(Pet: ${rev.pet_name})` : ""}
              </p>

              {rev.pet_photo_urls && rev.pet_photo_urls.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {rev.pet_photo_urls.map((url, idx) => (
                    <div key={idx} className="relative h-20 w-20 overflow-hidden rounded-[12px]">
                      <Image
                        src={url}
                        alt="Pet review"
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
