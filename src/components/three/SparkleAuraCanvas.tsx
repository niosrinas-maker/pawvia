"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { getCappedDpr, type RenderTier } from "@/lib/three/render-tier";

interface SparkleFieldProps {
  count: number;
  speedMultiplier: number;
  autoPlay: boolean;
}

function SparkleField({ count, speedMultiplier, autoPlay }: SparkleFieldProps) {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, colors, seeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sd = new Float32Array(count);

    const palette = [
      new THREE.Color("#F299A9"),
      new THREE.Color("#D9566E"),
      new THREE.Color("#FDE8E4"),
      new THREE.Color("#E6B87D"),
    ];

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 * 2.5;
      const radius = 1.05 + ((i * 17) % 10) * 0.12;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = (((i * 29) % 20) - 10) * 0.14;
      pos[i * 3 + 2] = Math.sin(angle) * 0.6;

      const c = palette[i % palette.length]!;
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      sd[i] = i * 0.7;
    }
    return { positions: pos, colors: col, seeds: sd };
  }, [count]);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  }, [positions, colors]);

  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.11,
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const pts = pointsRef.current;
    if (!pts || !autoPlay) return;
    const t = clock.getElapsedTime() * speedMultiplier;
    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const baseY = (((i * 29) % 20) - 10) * 0.14;
      const seed = seeds[i] ?? 0;
      attr.setY(i, baseY + Math.sin(t * 1.1 + seed) * 0.18);
    }
    attr.needsUpdate = true;
    pts.rotation.y = t * 0.18;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}

export default function SparkleAuraCanvas({
  count,
  speedMultiplier,
  autoPlay,
  tier,
  active,
}: {
  count: number;
  speedMultiplier: number;
  autoPlay: boolean;
  tier: Exclude<RenderTier, "static">;
  active: boolean;
}) {
  const [effectiveTier, setEffectiveTier] = useState<Exclude<RenderTier, "static">>(tier);
  const effectiveCount = effectiveTier === "medium" ? Math.max(6, Math.round(count * 0.6)) : count;

  return (
    <Canvas
      dpr={getCappedDpr(effectiveTier)}
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 4], fov: 42 }}
      gl={{ antialias: effectiveTier === "high", alpha: true }}
      className="pointer-events-none h-full w-full"
    >
      <PerformanceMonitor onDecline={() => setEffectiveTier("medium")} />
      <SparkleField count={effectiveCount} speedMultiplier={speedMultiplier} autoPlay={autoPlay} />
    </Canvas>
  );
}
