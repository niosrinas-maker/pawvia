"use client";

import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import {
  Bounds,
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  OrbitControls,
  PerformanceMonitor,
  useGLTF,
  useProgress,
} from "@react-three/drei";
import * as THREE from "three";
import { getCappedDpr, type RenderTier } from "@/lib/three/render-tier";

interface ErrorBoundaryProps {
  onError: () => void;
  children: ReactNode;
}

class GlbErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function LoaderOverlay() {
  const { progress } = useProgress();
  return (
    <Html center>
      <div className="rounded-full bg-white/95 px-4 py-2 text-xs font-bold text-chocolate shadow-paw-soft">
        Loading 3D {Math.round(progress)}%
      </div>
    </Html>
  );
}

function disposeObjectResources(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry?.dispose();
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

function LoadedGltfModel({ url }: { url: string }) {
  const gltf = useGLTF(url);

  useEffect(() => {
    return () => {
      disposeObjectResources(gltf.scene);
      useGLTF.clear(url);
    };
  }, [gltf.scene, url]);

  return (
    <Bounds fit clip observe margin={1.2}>
      <primitive object={gltf.scene} />
    </Bounds>
  );
}

function CanvasLifecycleGuard({
  onContextLost,
  onContextRestored,
}: {
  onContextLost: () => void;
  onContextRestored: () => void;
}) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const dom = gl.domElement;
    const handleLost = (e: Event) => {
      e.preventDefault();
      onContextLost();
    };
    const handleRestored = () => {
      onContextRestored();
    };
    dom.addEventListener("webglcontextlost", handleLost);
    dom.addEventListener("webglcontextrestored", handleRestored);
    return () => {
      dom.removeEventListener("webglcontextlost", handleLost);
      dom.removeEventListener("webglcontextrestored", handleRestored);
      disposeObjectResources(scene);
      gl.dispose();
    };
  }, [gl, scene, onContextLost, onContextRestored]);

  return null;
}

export default function GlbViewerCanvas({
  modelUrl,
  autoRotate,
  speedMultiplier,
  tier,
  active,
  onFallback,
}: {
  modelUrl: string;
  autoRotate: boolean;
  speedMultiplier: number;
  tier: Exclude<RenderTier, "static">;
  active: boolean;
  onFallback: () => void;
}) {
  const [errored, setErrored] = useState(false);
  const [effectiveTier, setEffectiveTier] = useState<Exclude<RenderTier, "static">>(tier);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  if (errored) {
    return null;
  }

  return (
    <GlbErrorBoundary
      onError={() => {
        setErrored(true);
        onFallback();
      }}
    >
      <Canvas
        dpr={getCappedDpr(effectiveTier)}
        shadows={effectiveTier === "high"}
        frameloop={active ? (autoRotate ? "always" : "demand") : "never"}
        camera={{ position: [0, 0.8, 3.2], fov: 40 }}
        gl={{ antialias: effectiveTier === "high", alpha: true, powerPreference: "default" }}
        className="h-full w-full"
      >
        <CanvasLifecycleGuard
          onContextLost={() => {
            if (mountedRef.current) onFallback();
          }}
          onContextRestored={() => {
            if (mountedRef.current) setErrored(false);
          }}
        />
        <PerformanceMonitor onDecline={() => setEffectiveTier("medium")} />
        <ambientLight intensity={0.75} color="#FFF9F3" />
        <directionalLight position={[4, 6, 4]} intensity={1.1} castShadow={tier === "high"} />
        <Environment resolution={128}>
          <Lightformer form="ring" intensity={1.3} color="#FDE8E4" position={[0, 3, 2]} scale={5} />
          <Lightformer form="rect" intensity={1.0} color="#FFF9F3" position={[-4, 1, 3]} scale={[4, 3, 1]} />
        </Environment>

        <Suspense fallback={<LoaderOverlay />}>
          <LoadedGltfModel url={modelUrl} />
        </Suspense>

        {tier === "high" && (
          <ContactShadows
            position={[0, -1.05, 0]}
            opacity={0.32}
            scale={5}
            blur={2.4}
            far={3}
            color="#4A271B"
          />
        )}

        <OrbitControls
          enablePan={false}
          enableDamping
          dampingFactor={0.07}
          minDistance={1.6}
          maxDistance={6.5}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI / 1.85}
          autoRotate={autoRotate}
          autoRotateSpeed={1.4 * speedMultiplier}
        />
      </Canvas>
    </GlbErrorBoundary>
  );
}
