import React, { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vObjectPos;

  uniform float uTime;
  uniform float uPulse;
  uniform float uListening;

  void main() {
    vObjectPos = position;

    // Subtle organic breathing / audio-reactive surface micro-displacement
    float wave = sin(position.y * 3.5 + uTime * 2.4) * cos(position.x * 3.0 - uTime * 1.8);
    float disp = wave * (0.012 + uPulse * 0.025 + uListening * 0.018);
    vec3 displaced = position + normal * disp;

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vViewPosition = -mvPosition.xyz;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vObjectPos;

  uniform float uTime;
  uniform float uPulse;
  uniform float uThinking;
  uniform float uSpeaking;
  uniform float uListening;
  uniform float uHappy;

  // Eye morph uniforms
  uniform float uEyeArch;
  uniform float uEyeWiden;
  uniform float uEyeBlink;
  uniform float uEyeOffsetX;
  uniform float uEyeOffsetY;
  uniform float uEyeTilt;

  float sdEyeArc(vec2 p, float halfW, float arch, float stroke, float ySquash) {
    p.y *= ySquash;
    float cx = clamp(p.x, -halfW, halfW);
    float tNorm = cx / max(halfW, 0.001);
    float archY = arch * (0.5 - tNorm * tNorm);
    float d = length(vec2(p.x - cx, p.y - archY));
    return d - stroke;
  }

  vec2 rotate2D(vec2 p, float angle) {
    float s = sin(angle);
    float c = cos(angle);
    return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  }

  void main() {
    vec3 nObj = normalize(vObjectPos);
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);

    // Aurora palette (#8B5CF6 violet -> #EC4899 pink -> #F97316 coral)
    vec3 colViolet = vec3(0.545, 0.361, 0.965);
    vec3 colPink   = vec3(0.925, 0.282, 0.600);
    vec3 colCoral  = vec3(0.976, 0.451, 0.086);

    // Slow orbital shimmer (accelerates slightly while thinking)
    float orbitSpeed = 0.65 + uThinking * 1.45 + uSpeaking * 0.4;
    float angle = uTime * orbitSpeed;
    float swirl = sin(nObj.x * 2.2 + angle) * 0.22 + cos(nObj.y * 2.0 - angle * 0.8) * 0.18;

    float gradT = clamp((nObj.x * 0.45 - nObj.y * 0.55 + 0.5) + swirl, 0.0, 1.0);
    vec3 baseColor = gradT < 0.52
      ? mix(colViolet, colPink, gradT / 0.52)
      : mix(colPink, colCoral, (gradT - 0.52) / 0.48);

    // Velvety matte diffuse shading + soft wrap light
    vec3 lightDir = normalize(vec3(0.35, 0.65, 0.85));
    float ndl = dot(normal, lightDir);
    float wrapDiffuse = clamp(ndl * 0.45 + 0.62, 0.25, 1.08);
    vec3 velvety = baseColor * wrapDiffuse;

    // Subtle velvety sheen near grazing angles
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.6);
    vec3 rimColor = mix(vec3(0.95, 0.82, 1.0), colCoral, 0.35);
    float rimIntensity = 0.42 + uPulse * 0.28 + uListening * 0.22 + uHappy * 0.2;
    velvety += rimColor * fresnel * rimIntensity;

    // Subtle internal brightness pulse when speaking / happy
    velvety *= 1.0 + uPulse * 0.14 + uHappy * 0.08;

    // Procedural glowing white eyes on front hemisphere
    float eyeMask = 0.0;
    float eyeGlow = 0.0;

    if (nObj.z > 0.15) {
      float halfW = mix(0.082, 0.026, uEyeWiden);
      float strokeBase = mix(0.021, 0.056, uEyeWiden);
      float stroke = strokeBase * (1.0 - 0.84 * uEyeBlink);
      float ySquash = mix(1.0, 0.78, uEyeWiden);

      vec2 leftCenter  = vec2(-0.26 + uEyeOffsetX, 0.05 + uEyeOffsetY);
      vec2 rightCenter = vec2( 0.26 + uEyeOffsetX, 0.05 + uEyeOffsetY);

      vec2 pLeft  = rotate2D(nObj.xy - leftCenter,  uEyeTilt);
      vec2 pRight = rotate2D(nObj.xy - rightCenter, -uEyeTilt * 0.6);

      float dLeft  = sdEyeArc(pLeft,  halfW, uEyeArch, stroke, ySquash);
      float dRight = sdEyeArc(pRight, halfW, uEyeArch, stroke, ySquash);
      float dEye = min(dLeft, dRight);

      float frontFade = smoothstep(0.15, 0.45, nObj.z);
      eyeMask = (1.0 - smoothstep(-0.004, 0.007, dEye)) * frontFade;
      eyeGlow = exp(-max(dEye, 0.0) * 28.0) * 0.65 * frontFade;
    }

    vec3 eyeColor = vec3(1.0, 0.99, 1.0);
    vec3 finalColor = velvety + eyeColor * eyeGlow;
    finalColor = mix(finalColor, eyeColor, eyeMask);

    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

const STATE_TARGETS = {
  idle: {
    arch: 0.032,
    widen: 0.25,
    offsetX: 0.0,
    offsetY: 0.0,
    tilt: 0.0,
    leanX: 0.0,
    thinking: 0.0,
    speaking: 0.0,
    listening: 0.0,
    happy: 0.0,
  },
  listening: {
    arch: 0.010,
    widen: 0.88,
    offsetX: 0.0,
    offsetY: 0.02,
    tilt: 0.0,
    leanX: 0.16,
    thinking: 0.0,
    speaking: 0.0,
    listening: 1.0,
    happy: 0.0,
  },
  thinking: {
    arch: 0.014,
    widen: 0.35,
    offsetX: 0.035,
    offsetY: 0.11,
    tilt: 0.14,
    leanX: -0.08,
    thinking: 1.0,
    speaking: 0.0,
    listening: 0.0,
    happy: 0.0,
  },
  speaking: {
    arch: 0.060,
    widen: 0.08,
    offsetX: 0.0,
    offsetY: 0.01,
    tilt: 0.0,
    leanX: 0.04,
    thinking: 0.0,
    speaking: 1.0,
    listening: 0.0,
    happy: 0.0,
  },
  happy: {
    arch: 0.078,
    widen: 0.0,
    offsetX: 0.0,
    offsetY: 0.02,
    tilt: 0.0,
    leanX: -0.04,
    thinking: 0.0,
    speaking: 0.0,
    listening: 0.0,
    happy: 1.0,
  },
};

function detectWebGLSupport() {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e) => setReduced(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  return reduced;
}

function OrbScene({ state, audioLevel, happyTrigger, reducedMotion }) {
  const groupRef = useRef();
  const sphereMatRef = useRef();
  const ringRef = useRef();
  const ringMatRef = useRef();

  const animRef = useRef({
    blinkTimer: 2.6,
    blinkAmount: 0,
    happyBoost: 0,
    spinProgress: 0,
    prevTrigger: happyTrigger,
  });

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uThinking: { value: 0 },
      uSpeaking: { value: 0 },
      uListening: { value: 0 },
      uHappy: { value: 0 },
      uEyeArch: { value: 0.032 },
      uEyeWiden: { value: 0.25 },
      uEyeBlink: { value: 0 },
      uEyeOffsetX: { value: 0 },
      uEyeOffsetY: { value: 0 },
      uEyeTilt: { value: 0 },
    }),
    []
  );

  useFrame((rootState, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = rootState.clock.elapsedTime;
    const motionScale = reducedMotion ? 0.15 : 1.0;

    if (happyTrigger !== animRef.current.prevTrigger) {
      animRef.current.prevTrigger = happyTrigger;
      animRef.current.happyBoost = 1.0;
      animRef.current.spinProgress = 1.0;
    }

    animRef.current.happyBoost = Math.max(0, animRef.current.happyBoost - dt * 1.15);
    animRef.current.spinProgress = Math.max(0, animRef.current.spinProgress - dt * 1.5);

    const activeState = animRef.current.happyBoost > 0.25 ? 'happy' : state;
    const target = STATE_TARGETS[activeState] || STATE_TARGETS.idle;

    // Periodic natural blink in idle/listening/thinking
    animRef.current.blinkTimer -= dt;
    if (animRef.current.blinkTimer <= 0) {
      animRef.current.blinkTimer = 3.2 + Math.random() * 2.4;
      animRef.current.blinkAmount = 1.0;
    }
    animRef.current.blinkAmount = Math.max(0, animRef.current.blinkAmount - dt * 7.5);
    const blinkVal =
      activeState === 'happy' || activeState === 'speaking'
        ? 0
        : Math.sin(animRef.current.blinkAmount * Math.PI);

    // Smoothly interpolate shader uniforms
    const lerpSpeed = dt * 7.0;
    uniforms.uTime.value = t * (reducedMotion ? 0.25 : 1.0);
    uniforms.uThinking.value = THREE.MathUtils.lerp(uniforms.uThinking.value, target.thinking, lerpSpeed);
    uniforms.uSpeaking.value = THREE.MathUtils.lerp(uniforms.uSpeaking.value, target.speaking, lerpSpeed);
    uniforms.uListening.value = THREE.MathUtils.lerp(uniforms.uListening.value, target.listening, lerpSpeed);
    uniforms.uHappy.value = THREE.MathUtils.lerp(uniforms.uHappy.value, target.happy, lerpSpeed);

    const dynamicOffsetX =
      activeState === 'thinking'
        ? target.offsetX * Math.sin(t * 1.4)
        : target.offsetX;

    uniforms.uEyeArch.value = THREE.MathUtils.lerp(uniforms.uEyeArch.value, target.arch, lerpSpeed);
    uniforms.uEyeWiden.value = THREE.MathUtils.lerp(uniforms.uEyeWiden.value, target.widen, lerpSpeed);
    uniforms.uEyeBlink.value = blinkVal;
    uniforms.uEyeOffsetX.value = THREE.MathUtils.lerp(uniforms.uEyeOffsetX.value, dynamicOffsetX, lerpSpeed);
    uniforms.uEyeOffsetY.value = THREE.MathUtils.lerp(uniforms.uEyeOffsetY.value, target.offsetY, lerpSpeed);
    uniforms.uEyeTilt.value = THREE.MathUtils.lerp(uniforms.uEyeTilt.value, target.tilt, lerpSpeed);

    // Pulse driven by state + audioLevel
    let targetPulse = 0.08 + Math.sin(t * 2.1) * 0.06;
    if (activeState === 'listening') {
      targetPulse = 0.15 + audioLevel * 0.85;
    } else if (activeState === 'speaking') {
      targetPulse = 0.22 + (0.5 + 0.5 * Math.sin(t * 12.0)) * 0.52;
    } else if (activeState === 'happy') {
      targetPulse = 0.35 + Math.abs(Math.sin(t * 8.0)) * 0.4;
    } else if (activeState === 'thinking') {
      targetPulse = 0.15 + Math.sin(t * 3.5) * 0.12;
    }
    uniforms.uPulse.value = THREE.MathUtils.lerp(uniforms.uPulse.value, targetPulse, dt * 12.0);

    // Group transforms: gentle float, pointer look, happy bounce/nod
    if (groupRef.current) {
      const floatY =
        Math.sin(t * 2.0) * 0.065 * motionScale +
        (activeState === 'happy' ? Math.abs(Math.sin(t * 8.0)) * 0.1 * motionScale : 0) +
        (activeState === 'speaking' ? Math.sin(t * 10.0) * 0.025 * motionScale : 0);

      groupRef.current.position.y = THREE.MathUtils.lerp(groupRef.current.position.y, floatY, dt * 10.0);

      const pointerX = rootState.pointer.x * 0.22 * motionScale;
      const pointerY = -rootState.pointer.y * 0.15 * motionScale;

      const spinY =
        animRef.current.spinProgress > 0
          ? Math.sin(animRef.current.spinProgress * Math.PI) * 0.45 * motionScale
          : 0;

      const targetRotY =
        pointerX +
        spinY +
        (activeState === 'thinking' ? Math.sin(t * 1.1) * 0.14 * motionScale : 0);
      const targetRotX =
        target.leanX +
        pointerY +
        (activeState === 'happy' ? Math.sin(t * 9.0) * 0.12 * motionScale : 0);

      groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetRotY, dt * 6.0);
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetRotX, dt * 6.0);

      const targetScale =
        activeState === 'listening'
          ? 1.05 + audioLevel * 0.06 * motionScale
          : activeState === 'speaking'
          ? 1.0 + Math.sin(t * 12.0) * 0.022 * motionScale
          : 1.0;

      const nextScale = THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, dt * 10.0);
      groupRef.current.scale.setScalar(nextScale);
    }

    // Audio-reactive ripple ring (prominent during listening, subtle glow during speaking/thinking)
    if (ringRef.current && ringMatRef.current) {
      const showRing =
        activeState === 'listening'
          ? 0.42 + audioLevel * 0.58
          : activeState === 'thinking'
          ? 0.22
          : activeState === 'speaking'
          ? 0.26
          : 0.0;

      const ringScale =
        activeState === 'listening'
          ? 1.2 + audioLevel * 0.34 + Math.sin(t * 6.0) * 0.03
          : 1.18 + Math.sin(t * 3.0) * 0.04;

      ringRef.current.scale.setScalar(
        THREE.MathUtils.lerp(ringRef.current.scale.x, ringScale, dt * 10.0)
      );
      ringRef.current.rotation.z = t * (activeState === 'thinking' ? 1.1 : 0.35);
      ringMatRef.current.opacity = THREE.MathUtils.lerp(ringMatRef.current.opacity, showRing, dt * 8.0);
    }
  });

  return (
    <>
      <ambientLight intensity={0.7} />
      <group ref={groupRef}>
        <mesh>
          <sphereGeometry args={[1, 64, 64]} />
          <shaderMaterial
            ref={sphereMatRef}
            vertexShader={VERTEX_SHADER}
            fragmentShader={FRAGMENT_SHADER}
            uniforms={uniforms}
          />
        </mesh>

        {/* Subtle audio-reactive aurora ring */}
        <mesh ref={ringRef} position={[0, 0, -0.05]}>
          <torusGeometry args={[1.05, 0.018, 16, 72]} />
          <meshBasicMaterial
            ref={ringMatRef}
            color="#EC4899"
            transparent
            opacity={0}
          />
        </mesh>
      </group>
    </>
  );
}

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function FallbackOrb({ state = 'idle', audioLevel = 0, className = '' }) {
  const isListening = state === 'listening';
  const isSpeaking = state === 'speaking';
  const isThinking = state === 'thinking';
  const isHappy = state === 'happy';

  const ringScale = isListening ? 1 + audioLevel * 0.22 : isSpeaking ? 1.08 : 1;

  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      {(isListening || isSpeaking || isThinking) && (
        <span
          style={{ transform: `scale(${ringScale})` }}
          className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-tr from-[#8B5CF6]/30 via-[#EC4899]/25 to-[#F97316]/30 blur-md transition-transform duration-150"
        />
      )}
      <div
        className={`aurora-gradient aurora-glow relative flex h-[76%] w-[76%] items-center justify-center rounded-full transition-transform duration-300 ${
          isHappy ? '-translate-y-1.5 scale-105' : isListening ? 'scale-105' : ''
        }`}
      >
        {/* CSS curved eyes matching state */}
        <div
          className={`flex items-center gap-[18%] transition-transform duration-300 ${
            isThinking ? '-translate-y-2 translate-x-1' : ''
          }`}
        >
          {[0, 1].map((idx) => (
            <span
              key={idx}
              className={`block bg-white shadow-[0_0_10px_rgba(255,255,255,0.9)] transition-all duration-200 ${
                isListening
                  ? 'h-4 w-3 rounded-full'
                  : isSpeaking || isHappy
                  ? 'h-2.5 w-4 rounded-t-full border-t-[3px] border-white bg-transparent shadow-none'
                  : 'h-3 w-3 rounded-full'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function MiniOrbAvatar({ size = 'md', className = '' }) {
  const sizeClasses =
    size === 'sm'
      ? 'h-7 w-7'
      : size === 'lg'
      ? 'h-10 w-10'
      : 'h-8 w-8';

  return (
    <div
      aria-hidden="true"
      className={`aurora-gradient relative flex shrink-0 items-center justify-center rounded-full shadow-[0_4px_12px_rgba(139,92,246,0.28)] ${sizeClasses} ${className}`}
    >
      <div className="flex items-center gap-[3px]">
        <span className="block h-1.5 w-1 rounded-full bg-white/95 shadow-[0_0_4px_rgba(255,255,255,0.9)]" />
        <span className="block h-1.5 w-1 rounded-full bg-white/95 shadow-[0_0_4px_rgba(255,255,255,0.9)]" />
      </div>
    </div>
  );
}

export default function Mascot3D({
  state = 'idle',
  audioLevel = 0,
  onClick,
  interactive = true,
  className = 'h-56 w-56',
  ariaLabel = 'Lumi 3D AI mascot orb',
}) {
  const [webglAvailable] = useState(() => detectWebGLSupport());
  const [happyTrigger, setHappyTrigger] = useState(0);
  const reducedMotion = usePrefersReducedMotion();

  const handlePress = () => {
    if (!interactive) return;
    setHappyTrigger((n) => n + 1);
    onClick?.();
  };

  const fallbackNode = (
    <FallbackOrb state={state} audioLevel={audioLevel} className="h-full w-full" />
  );

  return (
    <div
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={handlePress}
      onKeyDown={(e) => {
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handlePress();
        }
      }}
      className={`relative select-none ${
        interactive ? 'cursor-pointer focus:outline-none' : ''
      } ${className}`}
    >
      {/* Ambient soft floor halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[14%] rounded-full bg-gradient-to-tr from-[#8B5CF6]/20 via-[#EC4899]/18 to-[#F97316]/20 blur-2xl"
      />

      {webglAvailable ? (
        <WebGLErrorBoundary fallback={fallbackNode}>
          <Canvas
            dpr={[1, 2]}
            camera={{ position: [0, 0, 3.25], fov: 38 }}
            gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
            className="h-full w-full"
          >
            <OrbScene
              state={state}
              audioLevel={audioLevel}
              happyTrigger={happyTrigger}
              reducedMotion={reducedMotion}
            />
          </Canvas>
        </WebGLErrorBoundary>
      ) : (
        fallbackNode
      )}
    </div>
  );
}