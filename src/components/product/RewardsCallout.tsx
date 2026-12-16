"use client";

import { Award } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { calculateLineRewardPoints } from "@/lib/pricing";
import type { ProductWithVariants, RewardsSettings } from "@/types/db";

interface RewardsCalloutProps {
  product: Pick<ProductWithVariants, "reward_points">;
  activeUnitPriceKwd: number;
  quantity: number;
  rewardsSettings: RewardsSettings;
  isSignedIn: boolean;
  rewardBalancePoints?: number;
}

export function RewardsCallout({
  product,
  activeUnitPriceKwd,
  quantity,
  rewardsSettings,
  isSignedIn,
  rewardBalancePoints = 0,
}: RewardsCalloutProps) {
  const t = useTranslations("pdp");

  if (!rewardsSettings.enabled) {
    return null;
  }

  const points = calculateLineRewardPoints({
    unitPriceKwd: activeUnitPriceKwd,
    quantity,
    rewardPointsOverride: product.reward_points,
    pointsPerKwd: rewardsSettings.points_per_kwd,
  });

  if (points <= 0) {
    return null;
  }

  return (
    <div
      data-testid="rewards-callout"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-gold/45 bg-peach/45 px-3.5 py-2.5 text-xs text-start"
    >
      <div className="flex items-center gap-2 font-bold text-espresso">
        <Award className="h-4 w-4 shrink-0 text-blush-deep" aria-hidden="true" />
        <span>
          {isSignedIn
            ? t("rewardsSignedIn", { points })
            : t("rewardsGuest", { points })}
        </span>
      </div>

      {isSignedIn ? (
        <span className="font-semibold text-chocolate-soft">
          {t("rewardsBalanceLine", { balance: rewardBalancePoints })}
        </span>
      ) : (
        <Link href="/account" className="font-bold text-blush-deep hover:underline">
          {t("rewardsGuest", { points }).split(" ")[0]}
        </Link>
      )}
    </div>
  );
}
