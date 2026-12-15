"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Float, Lightformer, PerformanceMonitor, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { getCappedDpr, type RenderTier } from "@/lib/three/render-tier";

interface HeroSceneProps {
  tier: Exclude<RenderTier, "static">;
  pointerRef: MutableRefObject<{ x: number; y: number }>;
  keyboardRef: MutableRefObject<{ x: number; y: number }>;
  isRtl: boolean;
}

function createPawShape(): THREE.Shape {
  const shape = new THREE.Shape();
  shape.absellipse(0, -0.08, 0.22, 0.18, 0, Math.PI * 2, false, 0);
  return shape;
}

function InstancedFloatingPaws({ count }: { count: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const pawSeeds = useMemo(() => {
    const seeds: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      speed: number;
      phase: number;
      color: string;
    }> = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 1.65 + (i % 3) * 0.48;
      seeds.push({
        x: Math.cos(angle) * radius,
        y: ((i % 5) - 2) * 0.45,
        z: Math.sin(angle) * 0.9 - 0.6,
        scale: 0.24 + (i % 3) * 0.08,
        speed: 0.45 + (i % 4) * 0.12,
        phase: i * 0.9,
        color: i % 2 === 0 ? "#F299A9" : "#4A271B",
      });
    }
    return seeds;
  }, [count]);

  const geometry = useMemo(() => {
    const shape = createPawShape();
    return new THREE.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
  }, []);

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.55,
        metalness: 0.06,
      }),
    [],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    pawSeeds.forEach((seed, index) => {
      mesh.setColorAt(index, new THREE.Color(seed.color));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pawSeeds]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = clock.getElapsedTime();
    pawSeeds.forEach((seed, index) => {
      dummy.position.set(
        seed.x + Math.sin(t * seed.speed + seed.phase) * 0.12,
        seed.y + Math.cos(t * seed.speed + seed.phase) * 0.16,
        seed.z,
      );
      dummy.rotation.set(
        Math.sin(t * 0.4 + seed.phase) * 0.25,
        Math.cos(t * 0.35 + seed.phase) * 0.35,
        seed.phase * 0.2,
      );
      dummy.scale.setScalar(seed.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, count]} />;
}

function CollarTagMesh({ castShadow }: { castShadow: boolean }) {
  return (
    <group>
      <mesh castShadow={castShadow} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.08, 36]} />
        <meshStandardMaterial color="#F299A9" roughness={0.32} metalness={0.28} />
      </mesh>
      {/* Embossed chocolate paw pad */}
      <mesh position={[0, -0.04, 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.03, 24]} />
        <meshStandardMaterial color="#4A271B" roughness={0.45} />
      </mesh>
      {[
        [-0.14, 0.1],
        [-0.05, 0.17],
        [0.06, 0.17],
        [0.14, 0.1],
      ].map(([cx, cy], idx) => (
        <mesh key={idx} position={[cx, cy, 0.055]}>
          <sphereGeometry args={[0.042, 14, 14]} />
          <meshStandardMaterial color="#4A271B" roughness={0.45} />
        </mesh>
      ))}
      {/* Gold collar ring */}
      <mesh position={[0, 0.48, 0]}>
        <torusGeometry args={[0.11, 0.028, 12, 24]} />
        <meshStandardMaterial color="#E6B87D" roughness={0.25} metalness={0.75} />
      </mesh>
    </group>
  );
}

function BoneToyMesh({ castShadow }: { castShadow: boolean }) {
  return (
    <group rotation={[0.2, 0.3, -0.35]}>
      <mesh castShadow={castShadow} rotation={[0, 0, Math.PI / 2]}>
        <capsuleGeometry args={[0.11, 0.46, 8, 16]} />
        <meshStandardMaterial color="#FFF9F3" roughness={0.45} />
      </mesh>
      {[
        [-0.25, 0.09],
        [-0.25, -0.09],
        [0.25, 0.09],
        [0.25, -0.09],
      ].map(([x, y], idx) => (
        <mesh key={idx} position={[x, y, 0]} castShadow={castShadow}>
          <sphereGeometry args={[0.12, 16, 16]} />
          <meshStandardMaterial color="#FDE8E4" roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

function HeartBadgeMesh() {
  const geometry = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.18);
    s.bezierCurveTo(0.24, -0.02, 0.24, 0.2, 0.11, 0.2);
    s.bezierCurveTo(0.04, 0.2, 0, 0.13, 0, 0.09);
    s.bezierCurveTo(0, 0.13, -0.04, 0.2, -0.11, 0.2);
    s.bezierCurveTo(-0.24, 0.2, -0.24, -0.02, 0, -0.18);
    return new THREE.ExtrudeGeometry(s, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
  }, []);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#D9566E" roughness={0.38} metalness={0.12} />
    </mesh>
  );
}

function TexturedSweaterShowcase({
  castShadow,
}: {
  castShadow: boolean;
}) {
  const [nordicTex, blushTex] = useTexture([
    "/demo/crops/hero-cat.webp",
    "/demo/crops/pink-bow-main.webp",
  ]);

  return (
    <group>
      {/* Main cozy knit-sweater showcase card */}
      <Float speed={1.7} rotationIntensity={0.22} floatIntensity={0.35}>
        <group position={[0, 0.05, 0.1]}>
          <mesh castShadow={castShadow}>
            <boxGeometry args={[1.55, 1.88, 0.11]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, 0.062]}>
            <planeGeometry args={[1.42, 1.74]} />
            <meshStandardMaterial map={nordicTex} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0, -0.062]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.42, 1.74]} />
            <meshStandardMaterial map={blushTex} roughness={0.55} />
          </mesh>
        </group>
      </Float>
    </group>
  );
}

function HeroSceneContent({
  tier,
  pointerRef,
  keyboardRef,
  isRtl,
}: HeroSceneProps) {
  const rootRef = useRef<THREE.Group>(null);
  const orbitGroupRef = useRef<THREE.Group>(null);
  const castShadow = tier === "high";
  const pawCount = tier === "high" ? 12 : 6;

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const root = rootRef.current;
    if (root) {
      const pointerTarget = pointerRef.current;
      const keyboardRotation = keyboardRef.current;
      const targetRotY =
        (pointerTarget.x * 0.34 + keyboardRotation.y) * (isRtl ? -1 : 1);
      const targetRotX = -pointerTarget.y * 0.22 + keyboardRotation.x;
      root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRotY, Math.min(1, delta * 5));
      root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, targetRotX, Math.min(1, delta * 5));
    }

    const orbit = orbitGroupRef.current;
    if (orbit) {
      const children = orbit.children;
      const radii = [
        { rx: 1.55, rz: 0.72, speed: 0.42, phase: 0, yAmp: 0.22 },
        { rx: 1.48, rz: 0.68, speed: 0.42, phase: 2.1, yAmp: 0.25 },
        { rx: 1.38, rz: 0.65, speed: 0.42, phase: 4.2, yAmp: 0.2 },
      ];
      children.forEach((child, idx) => {
        const cfg = radii[idx];
        if (!cfg) return;
        const a = t * cfg.speed + cfg.phase;
        child.position.set(
          Math.cos(a) * cfg.rx,
          Math.sin(t * 0.9 + cfg.phase) * cfg.yAmp,
          Math.sin(a) * cfg.rz,
        );
        child.rotation.y = t * 0.6 + cfg.phase;
      });
    }
  });

  return (
    <group ref={rootRef}>
      <ambientLight intensity={0.7} color="#FFF9F3" />
      <directionalLight
        position={[3.5, 4.5, 4]}
        intensity={1.15}
        color="#FFF5EB"
        castShadow={castShadow}
        shadow-mapSize={[512, 512]}
      />
      <pointLight position={[-3, -1, 2.5]} intensity={0.7} color="#F299A9" />

      {/* Local Lightformer Environment (no external HDRI downloads) */}
      <Environment resolution={128}>
        <Lightformer
          form="ring"
          intensity={1.4}
          color="#FDE8E4"
          position={[0, 3, 2]}
          scale={5}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#FFF9F3"
          position={[-4, 1, 3]}
          scale={[4, 3, 1]}
        />
        <Lightformer
          form="circle"
          intensity={0.9}
          color="#F299A9"
          position={[4, -2, 2]}
          scale={3}
        />
      </Environment>

      <Suspense fallback={null}>
        <TexturedSweaterShowcase castShadow={castShadow} />
      </Suspense>

      {/* Orbiting Accessories on Elliptical Paths */}
      <group ref={orbitGroupRef}>
        <CollarTagMesh castShadow={castShadow} />
        <BoneToyMesh castShadow={castShadow} />
        <HeartBadgeMesh />
      </group>

      {/* Stylized Instanced Floating Paws */}
      <InstancedFloatingPaws count={pawCount} />
    </group>
  );
}

interface HeroStageCanvasProps {
  initialTier: Exclude<RenderTier, "static">;
  pointerRef: MutableRefObject<{ x: number; y: number }>;
  keyboardRef: MutableRefObject<{ x: number; y: number }>;
  isRtl: boolean;
  active: boolean;
  onCanvasReady?: () => void;
  onFallback?: () => void;
}

export default function HeroStageCanvas({
  initialTier,
  pointerRef,
  keyboardRef,
  isRtl,
  active,
  onCanvasReady,
  onFallback,
}: HeroStageCanvasProps) {
  const [tier, setTier] = useState<Exclude<RenderTier, "static">>(initialTier);
  const dpr = getCappedDpr(tier);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFallbackRef = useRef(onFallback);

  useEffect(() => {
    onFallbackRef.current = onFallback;
  }, [onFallback]);

  useEffect(() => {
    onCanvasReady?.();
  }, [onCanvasReady]);

  const handleContextLost = useCallback((event: Event) => {
    event.preventDefault();
    onFallbackRef.current?.();
  }, []);

  const handleContextRestored = useCallback(() => {
    onCanvasReady?.();
  }, [onCanvasReady]);

  useEffect(() => {
    return () => {
      const el = glCanvasRef.current;
      if (el) {
        el.removeEventListener("webglcontextlost", handleContextLost);
        el.removeEventListener("webglcontextrestored", handleContextRestored);
      }
    };
  }, [handleContextLost, handleContextRestored]);

  const glConfig = useMemo(
    () => ({
      antialias: initialTier === "high",
      alpha: true,
      powerPreference: "default" as const,
    }),
    [initialTier],
  );

  return (
    <Canvas
      dpr={dpr}
      shadows={tier === "high"}
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0.15, 4.6], fov: 42 }}
      gl={glConfig}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = 1.05;
        const dom = gl.domElement;
        if (glCanvasRef.current && glCanvasRef.current !== dom) {
          glCanvasRef.current.removeEventListener("webglcontextlost", handleContextLost);
          glCanvasRef.current.removeEventListener("webglcontextrestored", handleContextRestored);
        }
        glCanvasRef.current = dom;
        dom.addEventListener("webglcontextlost", handleContextLost, false);
        dom.addEventListener("webglcontextrestored", handleContextRestored, false);
      }}
      className="h-full w-full"
    >
      <PerformanceMonitor
        onDecline={() => {
          setTier("medium");
        }}
      />
      <HeroSceneContent
        tier={tier}
        pointerRef={pointerRef}
        keyboardRef={keyboardRef}
        isRtl={isRtl}
      />
    </Canvas>
  );
}
