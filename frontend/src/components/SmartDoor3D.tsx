"use client";

import React, { useEffect, useRef, useState } from "react";
import { BellRing, Lock, LockOpen, ShieldAlert, ShieldCheck } from "lucide-react";

export type DoorAccessState = "locked" | "open" | "denied";

interface SmartDoor3DProps {
  doorState: DoorAccessState;
  personName?: string | null;
  personRole?: string | null;
  confidence?: number | null;
  isRinging: boolean;
  onRingBell: () => void;
}

export default function SmartDoor3D({
  doorState,
  personName,
  personRole,
  confidence,
  isRinging,
  onRingBell,
}: SmartDoor3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<DoorAccessState>(doorState);
  const ringingRef = useRef<boolean>(isRinging);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    stateRef.current = doorState;
  }, [doorState]);

  useEffect(() => {
    ringingRef.current = isRinging;
  }, [isRinging]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let animationFrameId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let cleanupFn: (() => void) | null = null;

    import("three")
      .then((THREE) => {
        if (cancelled || !container) return;

        let renderer: InstanceType<typeof THREE.WebGLRenderer>;
        try {
          renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        } catch {
          setWebglError(true);
          return;
        }

        const initW = Math.max(container.clientWidth, 240);
        const initH = Math.max(container.clientHeight, 260);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(initW, initH);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        container.innerHTML = "";
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#EBF1EA");
        scene.fog = new THREE.Fog("#EBF1EA", 7, 16);

        const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 30);
        camera.position.set(1.15, 1.45, 4.35);
        camera.lookAt(0, 1.05, 0);

        // Lighting
        const ambientLight = new THREE.AmbientLight("#FFFFFF", 1.15);
        scene.add(ambientLight);

        const hemiLight = new THREE.HemisphereLight("#FAFBF8", "#8CA38D", 0.75);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight("#FFFDF9", 1.45);
        keyLight.position.set(2.8, 4.2, 4.0);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.width = 1024;
        keyLight.shadow.mapSize.height = 1024;
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 15;
        keyLight.shadow.camera.left = -3;
        keyLight.shadow.camera.right = 3;
        keyLight.shadow.camera.top = 3.5;
        keyLight.shadow.camera.bottom = -1;
        scene.add(keyLight);

        // Warm interior light that shines out when door opens
        const interiorLight = new THREE.PointLight("#FFE6BA", 0.6, 5.5);
        interiorLight.position.set(0, 1.75, -0.9);
        scene.add(interiorLight);

        // Floor / Porch & Interior Foyer
        const floorGeo = new THREE.PlaneGeometry(14, 14);
        const floorMat = new THREE.MeshStandardMaterial({
          color: "#DFE8DE",
          roughness: 0.85,
          metalness: 0.02,
        });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        scene.add(floor);

        // Porch threshold mat
        const matMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.025, 0.55),
          new THREE.MeshStandardMaterial({ color: "#7B947E", roughness: 0.95 })
        );
        matMesh.position.set(0, 0.013, 0.58);
        matMesh.receiveShadow = true;
        scene.add(matMesh);

        // Interior backdrop room (visible when door swings inward)
        const roomGroup = new THREE.Group();
        const interiorWallMat = new THREE.MeshStandardMaterial({
          color: "#F8F5ED",
          roughness: 0.9,
        });
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.0, 0.12), interiorWallMat);
        backWall.position.set(0, 1.5, -1.65);
        backWall.receiveShadow = true;
        roomGroup.add(backWall);

        const interiorFloor = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 0.02, 1.8),
          new THREE.MeshStandardMaterial({ color: "#E6D7C3", roughness: 0.75 })
        );
        interiorFloor.position.set(0, 0.01, -0.82);
        interiorFloor.receiveShadow = true;
        roomGroup.add(interiorFloor);

        // Small hallway console table inside
        const hallTable = new THREE.Mesh(
          new THREE.BoxGeometry(0.8, 0.72, 0.3),
          new THREE.MeshStandardMaterial({ color: "#8C6D4E", roughness: 0.65 })
        );
        hallTable.position.set(0.32, 0.36, -1.4);
        roomGroup.add(hallTable);
        scene.add(roomGroup);

        // Outer Off-White Wall around Doorway
        const wallMat = new THREE.MeshStandardMaterial({
          color: "#FAFAF6",
          roughness: 0.85,
        });
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 0.18), wallMat);
        leftWall.position.set(-1.76, 1.6, 0);
        leftWall.receiveShadow = true;
        scene.add(leftWall);

        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 0.18), wallMat);
        rightWall.position.set(1.76, 1.6, 0);
        rightWall.receiveShadow = true;
        scene.add(rightWall);

        const topWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 0.18), wallMat);
        topWall.position.set(0, 2.725, 0);
        topWall.receiveShadow = true;
        scene.add(topWall);

        // Doorway Frame (Sage Trim)
        const frameMat = new THREE.MeshStandardMaterial({
          color: "#C4D5C2",
          roughness: 0.55,
          metalness: 0.05,
        });
        const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.26, 0.24), frameMat);
        leftJamb.position.set(-0.56, 1.13, 0);
        leftJamb.castShadow = true;
        leftJamb.receiveShadow = true;
        scene.add(leftJamb);

        const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.26, 0.24), frameMat);
        rightJamb.position.set(0.56, 1.13, 0);
        rightJamb.castShadow = true;
        rightJamb.receiveShadow = true;
        scene.add(rightJamb);

        const topHeader = new THREE.Mesh(new THREE.BoxGeometry(1.23, 0.11, 0.24), frameMat);
        topHeader.position.set(0, 2.255, 0);
        topHeader.castShadow = true;
        topHeader.receiveShadow = true;
        scene.add(topHeader);

        // Smart Doorcam Keypad mounted on right jamb
        const keypadBody = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.18, 0.04),
          new THREE.MeshStandardMaterial({ color: "#26332A", roughness: 0.35, metalness: 0.4 })
        );
        keypadBody.position.set(0.64, 1.25, 0.12);
        scene.add(keypadBody);

        const keypadLedMat = new THREE.MeshStandardMaterial({
          color: "#4A7C59",
          emissive: "#4A7C59",
          emissiveIntensity: 1.3,
        });
        const keypadLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 16), keypadLedMat);
        keypadLed.position.set(0.64, 1.29, 0.145);
        scene.add(keypadLed);

        // 3D Doorbell Button mounted on LEFT side of doorway (x = -0.68)
        const bellPlate = new THREE.Mesh(
          new THREE.BoxGeometry(0.085, 0.16, 0.036),
          new THREE.MeshStandardMaterial({ color: "#26332A", roughness: 0.35, metalness: 0.45 })
        );
        bellPlate.position.set(-0.68, 1.15, 0.105);
        scene.add(bellPlate);

        const bellHaloMat = new THREE.MeshStandardMaterial({
          color: "#4A7C59",
          emissive: "#4A7C59",
          emissiveIntensity: 0.9,
        });
        const bellHalo = new THREE.Mesh(
          new THREE.TorusGeometry(0.024, 0.0045, 12, 24),
          bellHaloMat
        );
        bellHalo.position.set(-0.68, 1.15, 0.126);
        scene.add(bellHalo);

        const bellButtonMat = new THREE.MeshStandardMaterial({
          color: "#D4B475",
          roughness: 0.25,
          metalness: 0.85,
        });
        const bellButton = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, 0.022, 18),
          bellButtonMat
        );
        bellButton.rotation.x = Math.PI / 2;
        bellButton.position.set(-0.68, 1.15, 0.132);
        scene.add(bellButton);

        const bellFlashLight = new THREE.PointLight("#FBBF24", 0, 2.2);
        bellFlashLight.position.set(-0.68, 1.18, 0.36);
        scene.add(bellFlashLight);

        // Hinged 3D Door Pivot (left edge at x = -0.505)
        const doorPivot = new THREE.Group();
        doorPivot.position.set(-0.505, 0, -0.02);
        scene.add(doorPivot);

        const doorWidth = 1.01;
        const doorHeight = 2.19;
        const doorThickness = 0.085;

        // Main Warm Wood Brown Door Slab
        const doorMat = new THREE.MeshStandardMaterial({
          color: "#7C5233",
          roughness: 0.52,
          metalness: 0.06,
        });
        const doorSlab = new THREE.Mesh(
          new THREE.BoxGeometry(doorWidth, doorHeight, doorThickness),
          doorMat
        );
        doorSlab.position.set(doorWidth / 2, doorHeight / 2 + 0.01, 0);
        doorSlab.castShadow = true;
        doorSlab.receiveShadow = true;
        doorPivot.add(doorSlab);

        // Decorative Recessed/Raised Molded Panels (Front & Back)
        const panelMat = new THREE.MeshStandardMaterial({
          color: "#603D23",
          roughness: 0.56,
          metalness: 0.05,
        });
        const panelSpecs = [
          { y: 1.56, h: 0.68 },
          { y: 0.56, h: 0.72 },
        ];
        panelSpecs.forEach(({ y, h }) => {
          [-0.22, 0.22].forEach((offsetX) => {
            const frontPanel = new THREE.Mesh(
              new THREE.BoxGeometry(0.32, h, 0.018),
              panelMat
            );
            frontPanel.position.set(doorWidth / 2 + offsetX, y, doorThickness / 2 + 0.008);
            frontPanel.castShadow = true;
            doorPivot.add(frontPanel);

            const backPanel = new THREE.Mesh(
              new THREE.BoxGeometry(0.32, h, 0.018),
              panelMat
            );
            backPanel.position.set(doorWidth / 2 + offsetX, y, -doorThickness / 2 - 0.008);
            doorPivot.add(backPanel);
          });
        });

        // Frosted Transom Window near top of door
        const glassMat = new THREE.MeshStandardMaterial({
          color: "#DFEFE4",
          emissive: "#CDE4D4",
          emissiveIntensity: 0.25,
          roughness: 0.2,
          metalness: 0.1,
        });
        const windowPane = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.24, doorThickness + 0.012),
          glassMat
        );
        windowPane.position.set(doorWidth / 2, 1.98, 0);
        doorPivot.add(windowPane);

        // Brushed Brass / Champagne Lever Handle Assembly
        const brassMat = new THREE.MeshStandardMaterial({
          color: "#D4B475",
          roughness: 0.28,
          metalness: 0.82,
        });
        const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.24, 0.018), brassMat);
        lockPlate.position.set(doorWidth - 0.11, 1.02, doorThickness / 2 + 0.01);
        doorPivot.add(lockPlate);

        const handlePivot = new THREE.Group();
        handlePivot.position.set(doorWidth - 0.11, 0.96, doorThickness / 2 + 0.032);
        const leverStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.013, 0.013, 0.04, 14),
          brassMat
        );
        leverStem.rotation.x = Math.PI / 2;
        handlePivot.add(leverStem);
        const leverBar = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.022, 0.02), brassMat);
        leverBar.position.set(-0.048, 0, 0.02);
        handlePivot.add(leverBar);
        doorPivot.add(handlePivot);

        // Smart Lock LED Ring on Door Escutcheon
        const doorLedMat = new THREE.MeshStandardMaterial({
          color: "#4A7C59",
          emissive: "#4A7C59",
          emissiveIntensity: 1.1,
        });
        const doorLed = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16), doorLedMat);
        doorLed.rotation.x = Math.PI / 2;
        doorLed.position.set(doorWidth - 0.11, 1.09, doorThickness / 2 + 0.022);
        doorPivot.add(doorLed);

        // Retractable Deadbolt on door right edge
        const deadbolt = new THREE.Mesh(
          new THREE.BoxGeometry(0.055, 0.03, 0.028),
          new THREE.MeshStandardMaterial({ color: "#CBD5E1", metalness: 0.85, roughness: 0.25 })
        );
        deadbolt.position.set(doorWidth + 0.012, 1.09, 0);
        doorPivot.add(deadbolt);

        // Fixed 3D camera viewpoint (no cursor tilt/flowing)
        camera.position.set(1.05, 1.42, 4.35);
        camera.lookAt(0.05, 1.08, 0);

        resizeObserver = new ResizeObserver((entries) => {
          for (const entry of entries) {
            const w = Math.max(1, Math.floor(entry.contentRect.width));
            const h = Math.max(1, Math.floor(entry.contentRect.height));
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          }
        });
        resizeObserver.observe(container);

        // Smooth animation state
        let currentDoorAngle = 0;
        let currentBoltX = doorWidth + 0.012;
        let currentHandleAngle = 0;
        let currentInteriorIntensity = 0.4;
        let currentBellZ = 0.132;
        let currentBellFlash = 0;
        let pulseClock = 0;

        const animate = () => {
          if (cancelled) return;
          animationFrameId = requestAnimationFrame(animate);
          pulseClock += 0.06;

          const activeState = stateRef.current;
          const isOpen = activeState === "open";
          const isDenied = activeState === "denied";
          const isBellRinging = ringingRef.current;

          // Door swings inward (negative Y rotation on left hinge)
          let targetDoorAngle = isOpen ? -1.36 : 0;
          if (isDenied) {
            // Subtle locked rattle feedback
            targetDoorAngle = Math.sin(pulseClock * 5) * 0.012;
          } else if (isBellRinging && !isOpen) {
            // Subtle tactile vibration on chime when door is closed
            targetDoorAngle = Math.sin(pulseClock * 7) * 0.005;
          }

          const targetBoltX = isOpen ? doorWidth - 0.032 : doorWidth + 0.015;
          const targetHandleAngle = isOpen ? 0.38 : 0;
          const targetInterior = isOpen ? 2.4 : 0.35;
          const targetBellZ = isBellRinging ? 0.121 : 0.132;
          const targetBellFlash = isBellRinging ? 1.8 + Math.sin(pulseClock * 6) * 0.8 : 0;

          currentDoorAngle += (targetDoorAngle - currentDoorAngle) * 0.085;
          currentBoltX += (targetBoltX - currentBoltX) * 0.16;
          currentHandleAngle += (targetHandleAngle - currentHandleAngle) * 0.15;
          currentInteriorIntensity += (targetInterior - currentInteriorIntensity) * 0.08;
          currentBellZ += (targetBellZ - currentBellZ) * 0.25;
          currentBellFlash += (targetBellFlash - currentBellFlash) * 0.22;

          doorPivot.rotation.y = currentDoorAngle;
          deadbolt.position.x = currentBoltX;
          handlePivot.rotation.z = currentHandleAngle;
          interiorLight.intensity = currentInteriorIntensity;
          bellButton.position.z = currentBellZ;
          bellFlashLight.intensity = Math.max(0, currentBellFlash);

          if (isBellRinging) {
            const bellPulse = 1.4 + Math.sin(pulseClock * 6) * 0.8;
            bellHaloMat.color.set("#F59E0B");
            bellHaloMat.emissive.set("#FBBF24");
            bellHaloMat.emissiveIntensity = bellPulse;
          } else {
            bellHaloMat.color.set("#4A7C59");
            bellHaloMat.emissive.set("#4A7C59");
            bellHaloMat.emissiveIntensity = 0.85;
          }

          // LED colors & pulse
          if (isOpen) {
            doorLedMat.color.set("#22C55E");
            doorLedMat.emissive.set("#22C55E");
            doorLedMat.emissiveIntensity = 1.6;
            keypadLedMat.color.set("#22C55E");
            keypadLedMat.emissive.set("#22C55E");
            keypadLedMat.emissiveIntensity = 1.6;
          } else if (isDenied) {
            const pulse = 1.0 + Math.sin(pulseClock * 3.2) * 0.7;
            doorLedMat.color.set("#DC2626");
            doorLedMat.emissive.set("#EF4444");
            doorLedMat.emissiveIntensity = pulse;
            keypadLedMat.color.set("#DC2626");
            keypadLedMat.emissive.set("#EF4444");
            keypadLedMat.emissiveIntensity = pulse;
          } else {
            doorLedMat.color.set("#4A7C59");
            doorLedMat.emissive.set("#4A7C59");
            doorLedMat.emissiveIntensity = 0.7;
            keypadLedMat.color.set("#4A7C59");
            keypadLedMat.emissive.set("#4A7C59");
            keypadLedMat.emissiveIntensity = 0.7;
          }

          renderer.render(scene, camera);
        };

        animate();

        cleanupFn = () => {
          resizeObserver?.disconnect();
          cancelAnimationFrame(animationFrameId);
          renderer.dispose();
        };
      })
      .catch(() => {
        setWebglError(true);
      });

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, []);

  const statusMeta =
    doorState === "open"
      ? {
          badge: "UNLOCKED • OPEN",
          badgeCls: "border-[#B5D8C4] bg-[#E4F2EA] text-[#2E6F4E]",
          icon: <LockOpen className="h-3.5 w-3.5" />,
          title: personName ? `Welcome, ${personName}` : "Door Unlocked",
          subtitle: personName
            ? `Authorized${personRole ? ` (${personRole})` : ""}${
                confidence ? ` • ${Math.round(confidence * 100)}% match` : ""
              }`
            : "Authorized entry granted",
        }
      : doorState === "denied"
      ? {
          badge: "ACCESS DENIED • LOCKED",
          badgeCls: "border-[#F3B8B8] bg-[#FDECEC] text-[#B42318]",
          icon: <ShieldAlert className="h-3.5 w-3.5" />,
          title: "Unknown Visitor Detected",
          subtitle: "Deadbolt remains engaged — entry blocked",
        }
      : {
          badge: "LOCKED • ARMED",
          badgeCls: "border-[#C7D8C5] bg-[#EFF4EE] text-[#3F6B4E]",
          icon: <Lock className="h-3.5 w-3.5" />,
          title: "Front Door Secured",
          subtitle: "Door opens automatically for recognized faces",
        };

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-[#D4E0D3] bg-[#FCFDFB] p-3.5 shadow-sm lg:h-full lg:min-h-0">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E3EDE2] pb-2">
        <div>
          <h2 className="text-sm font-semibold text-[#1D2B22]">3D Smart Door</h2>
          <p className="text-[11px] text-[#4F6355]">Live AI access lock simulation</p>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeCls}`}
        >
          {statusMeta.icon}
          {statusMeta.badge}
        </span>
      </div>

      {/* 3D Canvas Viewport */}
      <div className="relative flex-1 overflow-hidden rounded-xl border border-[#C7D8C5] bg-[#EBF1EA] min-h-[250px] lg:min-h-0">
        {!webglError ? (
          <div ref={containerRef} className="h-full w-full" />
        ) : (
          /* Graceful CSS 3D fallback if WebGL is unavailable */
          <div className="flex h-full w-full items-center justify-center p-6 [perspective:900px]">
            <div className="relative h-52 w-32 rounded-t-lg border-4 border-[#B8CEB6] bg-[#FAF6EC] shadow-inner">
              <div
                className="h-full w-full origin-left rounded-sm bg-[#7C5233] p-3 shadow-xl transition-transform duration-700"
                style={{
                  transform: doorState === "open" ? "rotateY(-72deg)" : "rotateY(0deg)",
                }}
              >
                <div className="h-6 w-full rounded-sm bg-[#DFEFE4]/90" />
                <div className="mt-12 ml-auto h-2.5 w-5 rounded-full bg-[#D4B475]" />
              </div>
            </div>
          </div>
        )}

        {/* Interactive Bell Button at Left Side of 3D Door */}
        <button
          type="button"
          onClick={onRingBell}
          disabled={isRinging}
          title={isRinging ? "Doorbell Ringing..." : "Ring Doorbell"}
          className={`absolute left-2.5 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-[10px] font-bold shadow-md backdrop-blur transition ${
            isRinging
              ? "border-[#E6B86A] bg-[#FEF3C7]/95 text-[#92400E] ring-4 ring-[#F59E0B]/30"
              : "border-[#B8CEB6] bg-[#FCFDFB]/95 text-[#2E553A] hover:bg-[#E3EDE2]"
          }`}
        >
          <BellRing className={`h-4 w-4 ${isRinging ? "animate-bounce text-[#D97706]" : ""}`} />
          <span>{isRinging ? "Belling" : "Bell"}</span>
        </button>
      </div>

      {/* Bottom Lock & Bell Action Status */}
      <div className="flex shrink-0 items-start justify-between gap-2 rounded-xl border border-[#D4E0D3] bg-[#F4F7F3] p-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[#1D2B22]">
            {isRinging ? "Doorbell Ringing..." : statusMeta.title}
          </p>
          <p className="truncate text-[11px] text-[#4F6355]">
            {isRinging
              ? "Chime active • Logging visitor snapshot"
              : statusMeta.subtitle}
          </p>
        </div>
        {isRinging ? (
          <BellRing className="h-4 w-4 shrink-0 animate-bounce text-[#D97706]" />
        ) : doorState === "open" ? (
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#2E6F4E]" />
        ) : doorState === "denied" ? (
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#B42318]" />
        ) : (
          <Lock className="h-4 w-4 shrink-0 text-[#4A7C59]" />
        )}
      </div>
    </div>
  );
}
