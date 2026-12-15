"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { STORE_CONFIG } from "@/lib/config";

type IntroEventName = "intro_shown" | "intro_skipped" | "intro_completed";

function emitIntroEvent(name: IntroEventName) {
  if (typeof window === "undefined") return;
  const win = window as Window & {
    va?: (action: string, payload?: { name: string }) => void;
    __pawviaIntroEvents?: string[];
  };
  try {
    win.__pawviaIntroEvents = win.__pawviaIntroEvents ?? [];
    win.__pawviaIntroEvents.push(name);
    if (typeof win.va === "function") {
      win.va("event", { name });
    }
  } catch {
    // Ignore telemetry failures
  }
}

export function IntroController({
  skipLabel,
  children,
}: {
  skipLabel: string;
  children: ReactNode;
}) {
  const [done, setDone] = useState(false);
  const [active, setActive] = useState(false);
  const [skipping, setSkipping] = useState(false);

  const finishIntro = useCallback((reason: "completed" | "skipped") => {
    try {
      sessionStorage.setItem("pawvia:intro", "1");
    } catch {
      // Storage disabled
    }
    const root = document.documentElement;
    delete root.dataset.introSkip;
    root.dataset.intro = "done";
    setActive(false);
    setDone(true);
    emitIntroEvent(reason === "skipped" ? "intro_skipped" : "intro_completed");
  }, []);

  const triggerSkip = useCallback(() => {
    if (!active || skipping) return;
    setSkipping(true);
    document.documentElement.dataset.introSkip = "true";
    window.setTimeout(() => {
      finishIntro("skipped");
    }, STORE_CONFIG.introSkipExitMs);
  }, [active, skipping, finishIntro]);

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.intro !== "play") {
      const id = window.requestAnimationFrame(() => setDone(true));
      return () => window.cancelAnimationFrame(id);
    }

    const curtain = document.getElementById("pawvia-intro-curtain");
    if (!curtain) return;

    const rafId = window.requestAnimationFrame(() => {
      setActive(true);
      emitIntroEvent("intro_shown");
    });

    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.target === curtain && !document.documentElement.dataset.introSkip) {
        finishIntro("completed");
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        triggerSkip();
      }
    };

    curtain.addEventListener("animationend", onAnimationEnd);
    window.addEventListener("keydown", onKeyDown);

    const fallbackTimer = window.setTimeout(() => {
      if (document.documentElement.dataset.intro === "play") {
        finishIntro("completed");
      }
    }, STORE_CONFIG.introTotalMs + 150);

    return () => {
      window.cancelAnimationFrame(rafId);
      curtain.removeEventListener("animationend", onAnimationEnd);
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(fallbackTimer);
    };
  }, [finishIntro, triggerSkip]);

  if (done) return null;

  return (
    <>
      {children}
      {active && (
        <button
          type="button"
          onClick={triggerSkip}
          data-testid="intro-skip-button"
          className="intro-skip-btn fixed bottom-6 end-6 z-[95] inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-espresso/20 bg-cream/95 px-5 text-xs font-bold text-espresso shadow-paw-soft transition-colors hover:bg-peach cursor-pointer"
        >
          {skipLabel}
        </button>
      )}
    </>
  );
}
