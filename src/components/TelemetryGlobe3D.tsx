import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw } from 'lucide-react';
import { GLOBE_THEMES, type GlobeThemeId } from '../engine/globeTheme';
import type { DeviceTelemetryNode } from '../engine/types';

interface TelemetryGlobe3DProps {
  devices: DeviceTelemetryNode[];
  selectedDeviceId: string | null;
  onSelectDevice: (deviceId: string) => void;
  autoRotate?: boolean;
  onCoreInteract?: (active: boolean) => void;
  themeId?: GlobeThemeId;
}

const GLOBE_RADIUS = 1.65;

const STATUS_HEX: Record<DeviceTelemetryNode['status'], number> = {
  normal: 0x22d3ee,
  warning: 0xfbbf24,
  critical: 0xf43f5e,
};

function latLonToVec3(lat: number, lon: number, radius: number, target = new THREE.Vector3()): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  target.set(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
  return target;
}

function createNeuralShellData(radius: number, count: number): {
  pointsGeo: THREE.BufferGeometry;
  linksGeo: THREE.BufferGeometry;
} {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const pts: THREE.Vector3[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const rAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const x = Math.cos(theta) * rAtY * radius;
    const py = y * radius;
    const z = Math.sin(theta) * rAtY * radius;
    positions[i * 3] = x;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = z;
    pts.push(new THREE.Vector3(x, py, z));
    const lum = i % 5 === 0 ? 1.0 : i % 3 === 0 ? 0.88 : 0.72;
    colors[i * 3] = lum;
    colors[i * 3 + 1] = lum;
    colors[i * 3 + 2] = lum;
  }
  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // Build synaptic filament connections between nearby neural shell vertices
  const linkVerts: number[] = [];
  const linkColors: number[] = [];
  const maxDist = radius * 0.34;
  const maxDistSq = maxDist * maxDist;
  const stride = 2; // Keep draw lightweight and crisp on both GPU and software WebGL
  for (let i = 0; i < pts.length; i += stride) {
    let edges = 0;
    for (let j = i + stride; j < pts.length && edges < 3; j += stride) {
      if (pts[i].distanceToSquared(pts[j]) <= maxDistSq) {
        linkVerts.push(pts[i].x, pts[i].y, pts[i].z, pts[j].x, pts[j].y, pts[j].z);
        const lA = (i + j) % 4 === 0 ? 1.0 : 0.72;
        const lB = 0.85;
        linkColors.push(lA, lA, lA, lB, lB, lB);
        edges++;
      }
    }
  }
  const linksGeo = new THREE.BufferGeometry();
  linksGeo.setAttribute('position', new THREE.Float32BufferAttribute(linkVerts, 3));
  linksGeo.setAttribute('color', new THREE.Float32BufferAttribute(linkColors, 3));

  return { pointsGeo, linksGeo };
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface PacketItem {
  mesh: THREE.Mesh;
  curve: THREE.QuadraticBezierCurve3;
  progress: number;
  speed: number;
  fromId: string;
  toId: string;
}

interface NodeVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
  hitProxy: THREE.Mesh;
  id: string;
}

export const TelemetryGlobe3D: React.FC<TelemetryGlobe3DProps> = ({
  devices,
  selectedDeviceId,
  onSelectDevice,
  autoRotate = true,
  onCoreInteract,
  themeId = 'deep-space',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  const devicesRef = useRef(devices);
  const selectedIdRef = useRef(selectedDeviceId);
  const onSelectRef = useRef(onSelectDevice);
  const autoRotateRef = useRef(autoRotate);
  const onCoreInteractRef = useRef(onCoreInteract);
  const themeIdRef = useRef<GlobeThemeId>(themeId);
  const coreEngagedRef = useRef(false);
  const isHoveringRef = useRef(false);
  const isPointerDownRef = useRef(false);
  const pulseTimerRef = useRef<number | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);

  devicesRef.current = devices;
  selectedIdRef.current = selectedDeviceId;
  onSelectRef.current = onSelectDevice;
  autoRotateRef.current = autoRotate;
  onCoreInteractRef.current = onCoreInteract;
  themeIdRef.current = themeId;

  const syncGlowState = () => {
    const active = isHoveringRef.current || isPointerDownRef.current || pulseTimerRef.current !== null;
    coreEngagedRef.current = active;
    onCoreInteractRef.current?.(active);
  };

  const triggerTapPulse = () => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      pulseTimerRef.current = null;
      syncGlowState();
    }, 1400);
    syncGlowState();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 420;
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x04091a, 0.042);

    // Studio environment reflection for metallic navy core and gyro rings
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 5.75);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.5;
    controls.maxDistance = 8.8;
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
    controls.autoRotateSpeed = 0.55;

    resetViewRef.current = () => {
      camera.position.set(0, 1.4, 5.75);
      controls.target.set(0, 0, 0);
      controls.update();
    };

    // Deep-space lighting rig: cyan key, electric blue rim, violet backlight
    const hemi = new THREE.HemisphereLight(0x67e8f9, 0x3b0764, 1.25);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.15);
    keyLight.position.set(5, 6, 5);
    scene.add(keyLight);
    const rimBlue = new THREE.DirectionalLight(0x22d3ee, 1.9);
    rimBlue.position.set(-5, 2, -4);
    scene.add(rimBlue);
    const rimPurple = new THREE.DirectionalLight(0xa855f7, 1.85);
    rimPurple.position.set(3, -4, -5);
    scene.add(rimPurple);

    // Ambient starfield
    const starPositions = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const r = 6.8 + (i % 9) * 0.68;
      const theta = ((i * 137.5) % 360) * (Math.PI / 180);
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 260);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xc4b5fd,
      size: 0.04,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // === NEXORA-AI NEURAL QUANTUM CORE ===
    // 1. Inner glowing cyan-violet plasma energy core
    const reactorGeo = new THREE.IcosahedronGeometry(0.46, 1);
    const reactorMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.9,
      roughness: 0.14,
      metalness: 0.35,
    });
    const reactorCore = new THREE.Mesh(reactorGeo, reactorMat);
    worldGroup.add(reactorCore);

    // 2. Faceted deep-space sapphire cage (counter-rotating)
    const obsidianShellGeo = new THREE.IcosahedronGeometry(0.76, 1);
    const obsidianShellMat = new THREE.MeshStandardMaterial({
      color: 0x091638,
      emissive: 0x312e81,
      emissiveIntensity: 0.72,
      metalness: 0.92,
      roughness: 0.18,
      flatShading: true,
      transparent: true,
      opacity: 0.68,
    });
    const obsidianShell = new THREE.Mesh(obsidianShellGeo, obsidianShellMat);
    worldGroup.add(obsidianShell);

    const innerWireGeo = new THREE.IcosahedronGeometry(0.85, 1);
    const innerWireMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      wireframe: true,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const innerWire = new THREE.Mesh(innerWireGeo, innerWireMat);
    worldGroup.add(innerWire);

    // 3. Soft internal cyan glow halo
    const coreGlowGeo = new THREE.SphereGeometry(0.98, 24, 18);
    const coreGlowMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const coreGlow = new THREE.Mesh(coreGlowGeo, coreGlowMat);
    worldGroup.add(coreGlow);

    // 4. Three orthogonal concentric gyroscopic rings (cyan, purple, electric blue)
    const gyroRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.015, 10, 84),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.4,
        metalness: 0.9,
        roughness: 0.16,
      }),
    );
    gyroRing1.rotation.x = Math.PI * 0.35;
    worldGroup.add(gyroRing1);

    const gyroRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.013, 10, 84),
      new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0xa855f7,
        emissiveIntensity: 1.35,
        metalness: 0.9,
        roughness: 0.16,
      }),
    );
    gyroRing2.rotation.y = Math.PI * 0.42;
    gyroRing2.rotation.x = -Math.PI * 0.18;
    worldGroup.add(gyroRing2);

    const gyroRing3 = new THREE.Mesh(
      new THREE.TorusGeometry(1.36, 0.01, 10, 84),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.25,
        metalness: 0.9,
        roughness: 0.18,
      }),
    );
    gyroRing3.rotation.x = Math.PI * 0.5;
    gyroRing3.rotation.y = Math.PI * 0.18;
    worldGroup.add(gyroRing3);

    // 5. Outer neural constellation shell + synaptic filament network
    const { pointsGeo: neuralGeo, linksGeo: synapticGeo } = createNeuralShellData(GLOBE_RADIUS, 380);
    const neuralMat = new THREE.PointsMaterial({
      size: 0.052,
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const neuralShell = new THREE.Points(neuralGeo, neuralMat);
    worldGroup.add(neuralShell);

    const synapticMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const synapticWeb = new THREE.LineSegments(synapticGeo, synapticMat);
    worldGroup.add(synapticWeb);

    // Subtle geodesic wireframe boundary
    const cageGeo = new THREE.IcosahedronGeometry(GLOBE_RADIUS * 1.02, 2);
    const cageMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    worldGroup.add(new THREE.Mesh(cageGeo, cageMat));

    // Subtle dark aura shell
    const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.12, 28, 20);
    const atmoMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.045,
      side: THREE.BackSide,
      depthWrite: false,
    });
    worldGroup.add(new THREE.Mesh(atmoGeo, atmoMat));

    // Dual orbital telemetry rings (electric blue + purple)
    const ringBlueGeo = new THREE.TorusGeometry(GLOBE_RADIUS * 1.32, 0.008, 8, 96);
    const ringBlueMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.7,
      metalness: 0.85,
      roughness: 0.2,
      transparent: true,
      opacity: 0.48,
    });
    const ringBlue = new THREE.Mesh(ringBlueGeo, ringBlueMat);
    ringBlue.rotation.x = Math.PI * 0.42;
    ringBlue.rotation.y = Math.PI * 0.12;
    worldGroup.add(ringBlue);

    const ringPurpleGeo = new THREE.TorusGeometry(GLOBE_RADIUS * 1.44, 0.006, 8, 96);
    const ringPurpleMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0xa855f7,
      emissiveIntensity: 0.65,
      metalness: 0.85,
      roughness: 0.2,
      transparent: true,
      opacity: 0.35,
    });
    const ringPurple = new THREE.Mesh(ringPurpleGeo, ringPurpleMat);
    ringPurple.rotation.x = -Math.PI * 0.34;
    ringPurple.rotation.z = Math.PI * 0.22;
    worldGroup.add(ringPurple);

    // Composite 3D Device Nodes
    const nodeVisuals = new Map<string, NodeVisual>();
    const hitMeshes: THREE.Mesh[] = [];
    const _up = new THREE.Vector3(0, 1, 0);
    const _normal = new THREE.Vector3();

    const coreGeo = new THREE.OctahedronGeometry(0.068, 1);
    const collarGeo = new THREE.TorusGeometry(0.115, 0.011, 8, 24);
    const pinGeo = new THREE.CylinderGeometry(0.01, 0.014, 0.16, 8);
    const haloGeo = new THREE.SphereGeometry(0.165, 16, 12);
    const hitGeo = new THREE.SphereGeometry(0.24, 8, 8);

    const initialDevices = devicesRef.current;
    const nodePositions = new Map<string, THREE.Vector3>();

    for (const dev of initialDevices) {
      const surfacePos = latLonToVec3(dev.lat, dev.lon, GLOBE_RADIUS);
      const outerPos = latLonToVec3(dev.lat, dev.lon, GLOBE_RADIUS + 0.12);
      nodePositions.set(dev.id, outerPos.clone());

      const group = new THREE.Group();
      group.position.copy(surfacePos);
      _normal.copy(surfacePos).normalize();
      group.quaternion.setFromUnitVectors(_up, _normal);

      const pinMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        metalness: 0.85,
        roughness: 0.25,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.y = 0.06;
      group.add(pin);

      const colHex = STATUS_HEX[dev.status];
      const coreMat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 1.05,
        metalness: 0.4,
        roughness: 0.18,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.14;
      group.add(core);

      const ringMat = new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: colHex,
        emissiveIntensity: 0.75,
        metalness: 0.8,
        roughness: 0.22,
        transparent: true,
        opacity: 0.85,
      });
      const ring = new THREE.Mesh(collarGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);

      const haloMat = new THREE.MeshBasicMaterial({
        color: colHex,
        transparent: true,
        opacity: dev.status === 'critical' ? 0.34 : 0.14,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.position.y = 0.14;
      group.add(halo);

      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.y = 0.14;
      hitProxy.userData.deviceId = dev.id;
      hitProxy.userData.deviceName = dev.name;
      hitProxy.layers.set(1);
      group.add(hitProxy);
      hitMeshes.push(hitProxy);

      worldGroup.add(group);
      nodeVisuals.set(dev.id, { group, core, ring, halo, hitProxy, id: dev.id });
    }

    // Curved data stream arcs + traveling packets
    const arcs: Array<{ line: THREE.Line; fromId: string; toId: string }> = [];
    const packets: PacketItem[] = [];
    const packetGeo = new THREE.SphereGeometry(0.036, 8, 8);
    const seenEdge = new Set<string>();

    for (const dev of initialDevices) {
      const start = nodePositions.get(dev.id);
      if (!start) continue;
      for (const targetId of dev.linksTo) {
        const key = [dev.id, targetId].sort().join('--');
        if (seenEdge.has(key)) continue;
        const end = nodePositions.get(targetId);
        if (!end) continue;
        seenEdge.add(key);

        const mid = start.clone().add(end).multiplyScalar(0.5);
        const dist = start.distanceTo(end);
        mid.normalize().multiplyScalar(GLOBE_RADIUS + 0.34 + dist * 0.16);
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const pts = curve.getPoints(32);
        const arcGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const arcMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.34,
        });
        const line = new THREE.Line(arcGeo, arcMat);
        worldGroup.add(line);
        arcs.push({ line, fromId: dev.id, toId: targetId });

        const pktMat = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
        });
        const mesh = new THREE.Mesh(packetGeo, pktMat);
        worldGroup.add(mesh);
        packets.push({
          mesh,
          curve,
          progress: (packets.length * 0.27) % 1,
          speed: 0.16 + (packets.length % 5) * 0.035,
          fromId: dev.id,
          toId: targetId,
        });
      }
    }

    // Orient camera toward the active root cluster (US / EU / Asia view)
    worldGroup.rotation.y = -1.65;

    // Raycasting
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastMoveCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return; // Dragged orbit, not click
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const devId = hits[0].object.userData.deviceId as string | undefined;
        if (devId) onSelectRef.current(devId);
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 50) return;
      lastMoveCheck = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredName((hits[0].object.userData.deviceName as string) || null);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredName(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 560;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    // Pre-warm shaders once on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Animation loop with software-WebGL afterDraw pacing
    let frameId = 0;
    let disposed = false;
    const startMs = performance.now();
    let lastMs = startMs;
    const _pktPos = new THREE.Vector3();
    const _targetColor = new THREE.Color();
    const lerpColor = (col: THREE.Color, hex: number, alpha: number) => {
      _targetColor.setHex(hex);
      col.lerp(_targetColor, alpha);
    };
    const _fog = scene.fog as THREE.FogExp2;
    const _gyro1Mat = gyroRing1.material as THREE.MeshStandardMaterial;
    const _gyro2Mat = gyroRing2.material as THREE.MeshStandardMaterial;
    const _gyro3Mat = gyroRing3.material as THREE.MeshStandardMaterial;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastMs) / 1000, 0.05);
      lastMs = nowMs;
      const elapsed = (nowMs - startMs) / 1000;

      controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
      controls.update();

      // Smoothly transition the entire 3D Neural Core palette to the active globe theme
      const pal = GLOBE_THEMES[themeIdRef.current] ?? GLOBE_THEMES['deep-space'];
      const tAlpha = Math.min(1, dt * 5);
      lerpColor(_fog.color, pal.fogHex, tAlpha);
      lerpColor(hemi.color, pal.hemiSkyHex, tAlpha);
      lerpColor(hemi.groundColor, pal.hemiGroundHex, tAlpha);
      lerpColor(keyLight.color, pal.keyHex, tAlpha);
      lerpColor(rimBlue.color, pal.rim1Hex, tAlpha);
      lerpColor(rimPurple.color, pal.rim2Hex, tAlpha);
      lerpColor(starMat.color, pal.starHex, tAlpha);
      lerpColor(reactorMat.color, pal.reactorColorHex, tAlpha);
      lerpColor(reactorMat.emissive, pal.reactorEmissiveHex, tAlpha);
      lerpColor(obsidianShellMat.color, pal.shellColorHex, tAlpha);
      lerpColor(obsidianShellMat.emissive, pal.shellEmissiveHex, tAlpha);
      lerpColor(innerWireMat.color, pal.wireHex, tAlpha);
      lerpColor(coreGlowMat.color, pal.glowHex, tAlpha);
      lerpColor(_gyro1Mat.color, pal.gyro1Hex, tAlpha);
      lerpColor(_gyro1Mat.emissive, pal.gyro1Hex, tAlpha);
      lerpColor(_gyro2Mat.color, pal.gyro2Hex, tAlpha);
      lerpColor(_gyro2Mat.emissive, pal.gyro2Hex, tAlpha);
      lerpColor(_gyro3Mat.color, pal.gyro3Hex, tAlpha);
      lerpColor(_gyro3Mat.emissive, pal.gyro3Hex, tAlpha);
      lerpColor(cageMat.color, pal.ringOuter1Hex, tAlpha);
      lerpColor(atmoMat.color, pal.atmoHex, tAlpha);
      lerpColor(ringBlueMat.color, pal.ringOuter1Hex, tAlpha);
      lerpColor(ringBlueMat.emissive, pal.ringOuter1Hex, tAlpha);
      lerpColor(ringPurpleMat.color, pal.ringOuter2Hex, tAlpha);
      lerpColor(ringPurpleMat.emissive, pal.ringOuter2Hex, tAlpha);
      lerpColor(neuralMat.color, pal.neuralPrimaryHex, tAlpha);
      lerpColor(synapticMat.color, pal.neuralSecondaryHex, tAlpha);

      ringBlue.rotation.z = elapsed * 0.08;
      ringPurple.rotation.y = -elapsed * 0.06;

      // Animate AI Neural Quantum Core layers (energized boost while touched/hovered)
      const energyTarget = coreEngagedRef.current ? 1 : 0;
      const energyBoost = 1 + energyTarget * 0.65;
      reactorCore.rotation.x = elapsed * (0.65 * energyBoost);
      reactorCore.rotation.y = elapsed * (0.9 * energyBoost);
      const corePulse = (0.96 + Math.sin(elapsed * (2.8 * energyBoost)) * 0.08) * (1 + energyTarget * 0.14);
      reactorCore.scale.setScalar(corePulse);
      reactorMat.emissiveIntensity = THREE.MathUtils.lerp(
        reactorMat.emissiveIntensity,
        coreEngagedRef.current ? 2.9 : 1.85,
        Math.min(1, dt * 8),
      );
      coreGlowMat.opacity = THREE.MathUtils.lerp(
        coreGlowMat.opacity,
        coreEngagedRef.current ? 0.34 : 0.14,
        Math.min(1, dt * 8),
      );
      coreGlow.scale.setScalar((0.95 + Math.sin(elapsed * 2.1) * 0.09) * (1 + energyTarget * 0.2));
      obsidianShell.rotation.y = -elapsed * (0.28 * energyBoost);
      obsidianShell.rotation.z = elapsed * 0.16;
      innerWire.rotation.y = elapsed * (0.22 * energyBoost);
      innerWire.rotation.x = -elapsed * 0.14;
      gyroRing1.rotation.z = elapsed * (0.42 * energyBoost);
      gyroRing1.rotation.y = elapsed * 0.22;
      gyroRing2.rotation.x = -elapsed * (0.34 * energyBoost);
      gyroRing2.rotation.z = elapsed * 0.26;
      gyroRing3.rotation.y = elapsed * (0.3 * energyBoost);
      gyroRing3.rotation.x = Math.PI * 0.5 + Math.sin(elapsed * 0.5) * 0.16;
      neuralShell.rotation.y = elapsed * (0.04 * energyBoost);
      synapticWeb.rotation.y = elapsed * (0.04 * energyBoost);
      synapticMat.opacity = THREE.MathUtils.lerp(
        synapticMat.opacity,
        coreEngagedRef.current ? 0.52 : 0.24,
        Math.min(1, dt * 8),
      );

      // Sync live device statuses onto nodes & arcs without tearing down WebGL
      const currentDevices = devicesRef.current;
      const byId = new Map(currentDevices.map((d) => [d.id, d]));
      const activeId = selectedIdRef.current;

      for (const dev of currentDevices) {
        const vis = nodeVisuals.get(dev.id);
        if (!vis) continue;
        const hex = STATUS_HEX[dev.status];
        const isSelected = dev.id === activeId;
        const coreMat = vis.core.material as THREE.MeshStandardMaterial;
        const ringMat = vis.ring.material as THREE.MeshStandardMaterial;
        const haloMat = vis.halo.material as THREE.MeshBasicMaterial;
        coreMat.color.setHex(hex);
        coreMat.emissive.setHex(hex);
        coreMat.emissiveIntensity = dev.status === 'critical' ? 1.55 : isSelected ? 1.4 : 0.95;
        ringMat.color.setHex(isSelected ? 0x22d3ee : hex);
        ringMat.emissive.setHex(isSelected ? 0x22d3ee : hex);
        haloMat.color.setHex(hex);

        const pulse =
          dev.status === 'critical'
            ? 1.15 + Math.sin(elapsed * 5.2) * 0.35
            : isSelected
              ? 1.2 + Math.sin(elapsed * 3.0) * 0.12
              : 1;
        vis.halo.scale.setScalar(pulse);
        vis.core.scale.setScalar(isSelected ? 1.35 : dev.status === 'critical' ? 1.22 : 1);
      }

      for (const arc of arcs) {
        const a = byId.get(arc.fromId);
        const b = byId.get(arc.toId);
        const mat = arc.line.material as THREE.LineBasicMaterial;
        if (a?.status === 'critical' || b?.status === 'critical') {
          mat.color.setHex(0xf43f5e);
          mat.opacity = 0.72;
        } else if (a?.status === 'warning' || b?.status === 'warning') {
          mat.color.setHex(0xfbbf24);
          mat.opacity = 0.56;
        } else {
          mat.color.setHex(0x38bdf8);
          mat.opacity = 0.34;
        }
      }

      for (const pkt of packets) {
        const a = byId.get(pkt.fromId);
        const b = byId.get(pkt.toId);
        const isCrit = a?.status === 'critical' || b?.status === 'critical';
        const isWarn = !isCrit && (a?.status === 'warning' || b?.status === 'warning');
        pkt.progress = (pkt.progress + dt * (isCrit ? pkt.speed * 1.9 : pkt.speed)) % 1;
        pkt.curve.getPoint(pkt.progress, _pktPos);
        pkt.mesh.position.copy(_pktPos);
        const pm = pkt.mesh.material as THREE.MeshBasicMaterial;
        pm.color.setHex(isCrit ? 0xf43f5e : isWarn ? 0xfbbf24 : 0x22d3ee);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      envTexture.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else if (m) m.dispose();
      });
      renderer.dispose();
    };
  }, []);

  if (webglFallback) {
    return (
      <div className="flex h-[390px] w-full flex-col items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 text-center">
        <p className="font-display text-base font-semibold text-[var(--fg)]">
          Interactive Node Topology
        </p>
        <p className="mt-1 max-w-sm text-xs text-[var(--mute)]">
          WebGL is unavailable in this browser. Select any node below to inspect live telemetry.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {devices.map((dev) => (
            <button
              key={dev.id}
              type="button"
              onClick={() => onSelectDevice(dev.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                dev.status === 'critical'
                  ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                  : dev.status === 'warning'
                    ? 'border-yellow-400/60 bg-yellow-400/15 text-yellow-200'
                    : 'border-sky-400/40 bg-sky-400/10 text-sky-200'
              }`}
            >
              {dev.name}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative h-[390px] w-full overflow-hidden rounded-xl sm:h-[430px]"
      onPointerEnter={() => {
        isHoveringRef.current = true;
        syncGlowState();
      }}
      onPointerLeave={() => {
        isHoveringRef.current = false;
        isPointerDownRef.current = false;
        syncGlowState();
      }}
      onPointerDown={() => {
        isPointerDownRef.current = true;
        triggerTapPulse();
      }}
      onPointerUp={() => {
        isPointerDownRef.current = false;
        syncGlowState();
      }}
      onTouchStart={() => {
        isPointerDownRef.current = true;
        triggerTapPulse();
      }}
      onTouchEnd={() => {
        isPointerDownRef.current = false;
        syncGlowState();
      }}
    >
      <div
        ref={mountRef}
        aria-label="Interactive 3D AI neural core visualization. Touch or hover to energize the theme glow, drag to rotate, click any node to inspect."
        className="h-full w-full"
      />

      {/* Minimal corner legends & camera reset (solid RGBA surfaces, no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-3 rounded-lg bg-[rgba(4,6,14,0.86)] px-3 py-1.5 text-[11px] font-medium text-[var(--fg-soft)] border border-[var(--line)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#22d3ee]" aria-hidden="true" />
          Normal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#fbbf24]" aria-hidden="true" />
          Warning
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#f43f5e]" aria-hidden="true" />
          Critical
        </span>
      </div>

      <button
        type="button"
        onClick={() => resetViewRef.current?.()}
        aria-label="Reset 3D neural core camera"
        className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[rgba(4,6,14,0.86)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--fg-soft)] transition-colors hover:border-[var(--accent-primary)] hover:text-white cursor-pointer"
      >
        <RotateCcw className="h-3 w-3" />
        Reset view
      </button>

      {hoveredName && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg border border-[var(--line-strong)] bg-[rgba(4,6,14,0.92)] px-3 py-1 text-xs font-medium text-[var(--fg)] whitespace-nowrap">
          Inspect node: <span className="font-mono-data text-[var(--accent-primary)]">{hoveredName}</span>
        </div>
      )}

      {!hoveredName && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-lg bg-[rgba(4,6,14,0.82)] px-3 py-1 text-[11px] text-[var(--mute)] whitespace-nowrap border border-white/[0.06]">
          Drag to rotate · Scroll to zoom · Click any node
        </div>
      )}
    </div>
  );
};
