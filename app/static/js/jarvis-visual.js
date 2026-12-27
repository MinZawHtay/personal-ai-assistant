
"use strict";

import * as THREE from "/static/vendor/three/build/three.module.js";
import { GLTFLoader } from "/static/vendor/three/examples/jsm/loaders/GLTFLoader.js";

(() => {
    const stage = document.querySelector(".interface");
    const canvas = document.getElementById("jarvis-core");

    if (!stage || !canvas) return;

    const modeLabel = document.getElementById("jarvis-mode-label");
    const stageStatus = document.getElementById("jarvis-stage-status");
    const voiceIndicator = document.getElementById("jarvis-voice-indicator");
    const clock = document.getElementById("jarvis-clock");
    const sideClock = document.getElementById("jarvis-side-clock");

    let currentMode = "idle";
    const labels = {
        idle: ["MARK 85 / ARC REACTOR", "SYSTEM STANDBY"],
        listening: ["VOICE INPUT ACTIVE", "LISTENING FOR COMMAND"],
        thinking: ["PROCESSING REQUEST", "ANALYZING YOUR INPUT"],
        speaking: ["JARVIS RESPONDING", "TRANSMITTING VOICE RESPONSE"]
    };

    window.jarvisSetMode = (mode) => {
        const safe = labels[mode] ? mode : "idle";

        currentMode = safe;
        stage.dataset.mode = safe;

        if (modeLabel) modeLabel.textContent = labels[safe][0];
        if (stageStatus) stageStatus.textContent = labels[safe][1];

        if (voiceIndicator) {
            voiceIndicator.textContent =
                safe === "listening" ? "LISTENING" :
                safe === "speaking" ? "OUTPUT ACTIVE" : "READY";
        }
    };

    // CLOCK
    const updateClock = () => {
        const now = new Date().toLocaleTimeString("en-US", {
            timeZone: "Asia/Yangon",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
            hour12: true
        });

        if (clock) clock.textContent = now;
        if (sideClock) sideClock.textContent = now;
    };

    updateClock();
    setInterval(updateClock, 1000);

    let renderer;
    let scene;
    let camera;
    let reactorRenderer;
    let reactorScene;
    let reactorCamera;
    let suit;
    let scanPlane;
    let scanRing;
    let arcReactor;
    let reactorCore;
    let reactorGlow;
    let frame;

    try {
        // RENDERER
        renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true
        });

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio || 1, 2)
        );

        renderer.setSize(
            Math.max(1, canvas.clientWidth),
            Math.max(1, canvas.clientHeight),
            false
        );

        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;

        // SCENE
        scene = new THREE.Scene();

        // Independent transparent renderer keeps the Arc Reactor fixed at
        // the true centre of the interface while the Mark 85 stays in place.
        const reactorCanvas = document.getElementById("jarvis-reactor-center");
        if (reactorCanvas) {
            reactorRenderer = new THREE.WebGLRenderer({ canvas: reactorCanvas, alpha: true, antialias: true });
            reactorRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            reactorRenderer.setSize(Math.max(1, reactorCanvas.clientWidth), Math.max(1, reactorCanvas.clientHeight), false);
            reactorRenderer.outputColorSpace = THREE.SRGBColorSpace;
            reactorRenderer.toneMapping = THREE.ACESFilmicToneMapping;
            reactorRenderer.toneMappingExposure = 1.2;
            reactorScene = new THREE.Scene();
            reactorCamera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
            reactorCamera.position.set(0, 0, 3.6);
            reactorCamera.lookAt(0, 0, 0);
            reactorScene.add(new THREE.AmbientLight(0xffffff, 1.4));
            reactorScene.add(new THREE.HemisphereLight(0xd8faff, 0x102b40, 1.8));
            const reactorKey = new THREE.PointLight(0x43eaff, 4.5, 12);
            reactorKey.position.set(0.5, 0.8, 3);
            reactorScene.add(reactorKey);
        }

        camera = new THREE.PerspectiveCamera(34, 1, 0.05, 200);
        camera.position.set(0, 0, 10);

        // LIGHTING
        scene.add(
            new THREE.HemisphereLight(
                0xd8faff,
                0x142b40,
                2.0
            )
        );

        scene.add(new THREE.AmbientLight(0xffffff, 1.1));

        const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
        keyLight.position.set(4, 6, 8);
        scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0x38dfff, 2.2);
        fillLight.position.set(-5, 2, 4);
        scene.add(fillLight);

        const rimLight = new THREE.PointLight(0x13dfff, 5, 20);
        rimLight.position.set(-3, 1, -4);
        scene.add(rimLight);

        // PLATFORM
        const platform = new THREE.Group();
        scene.add(platform);

        scanRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.3, 0.009, 8, 128),
            new THREE.MeshBasicMaterial({
                color: 0x37e8ff,
                transparent: true,
                opacity: 0.55
            })
        );

        scanRing.rotation.x = Math.PI / 2;
        scanRing.position.y = -1.9;
        platform.add(scanRing);

        const ring2 = new THREE.Mesh(
            new THREE.TorusGeometry(1.08, 0.006, 8, 128),
            new THREE.MeshBasicMaterial({
                color: 0x1689b5,
                transparent: true,
                opacity: 0.5
            })
        );

        ring2.rotation.x = Math.PI / 2;
        ring2.position.y = -1.9;
        platform.add(ring2);

        scanPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(3.6, 3.6),
            new THREE.MeshBasicMaterial({
                color: 0x42eaff,
                transparent: true,
                opacity: 0.08,
                side: THREE.DoubleSide,
                depthWrite: false
            })
        );

        scanPlane.rotation.x = -Math.PI / 2;
        scanPlane.position.y = -1.9;
        platform.add(scanPlane);

        // LOAD MARK 85
        if (stageStatus) {
            stageStatus.textContent = "LOADING MARK 85 SUIT...";
        }

        const loader = new GLTFLoader();

        loader.load(
            "/static/models/iron-man_mark_85.glb",

            (gltf) => {
                try {
                    const model = gltf.scene;

                    model.updateMatrixWorld(true);

                    // MODEL BOUNDS
                    const bounds = new THREE.Box3().setFromObject(model);

                    if (bounds.isEmpty()) {
                        throw new Error("GLB has no visible mesh geometry");
                    }

                    const center = bounds.getCenter(new THREE.Vector3());
                    const size = bounds.getSize(new THREE.Vector3());
                    const sphere = bounds.getBoundingSphere(new THREE.Sphere());

                    const maxDimension = Math.max(
                        size.x,
                        size.y,
                        size.z
                    );

                    if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
                        throw new Error("Invalid model dimensions");
                    }

                    // SCALE MODEL TO A CONSISTENT SIZE
                    const targetSize = 3.8;
                    const scaleFactor = targetSize / maxDimension;

                    model.scale.setScalar(scaleFactor);

                    // Object3D.position is NOT multiplied by its own scale.
                    // Apply the scaled negative bounds center so the suit
                    // is centered in world space instead of being pushed
                    // roughly 1,151 units below the camera.
                    model.position.copy(center).multiplyScalar(-scaleFactor);
                    model.updateMatrixWorld(true);

                    // HOLOGRAPHIC MATERIALS
                    let meshCount = 0;

                    model.traverse((node) => {
                        if (!node.isMesh) return;

                        meshCount++;

                        node.visible = true;
                        node.frustumCulled = false;
                        node.castShadow = false;
                        node.receiveShadow = false;

                        const materials = Array.isArray(node.material)
                            ? node.material
                            : [node.material];

                        const updatedMaterials = materials.map((source) => {
                            const mat = source.clone();

                            mat.transparent = true;
                            mat.opacity = 0.96;
                            mat.depthWrite = true;

                            if ("emissive" in mat) {
                                mat.emissive = new THREE.Color(0x073746);
                                mat.emissiveIntensity = 0.22;
                            }

                            mat.needsUpdate = true;

                            return mat;
                        });

                        node.material = Array.isArray(node.material)
                            ? updatedMaterials
                            : updatedMaterials[0];

                        // CYAN HOLOGRAM EDGES
                        const edgeGeometry = new THREE.EdgesGeometry(
                            node.geometry,
                            35
                        );

                        const edgeMaterial = new THREE.LineBasicMaterial({
                            color: 0x55edff,
                            transparent: true,
                            opacity: 0.42,
                            depthWrite: false
                        });

                        const edge = new THREE.LineSegments(
                            edgeGeometry,
                            edgeMaterial
                        );

                        edge.renderOrder = 2;
                        node.add(edge);
                    });

                    if (meshCount === 0) {
                        throw new Error("No mesh objects found in GLB");
                    }

                    // Keep the Mark 85 at its original display position.
                    suit = new THREE.Group();
                    suit.position.set(0, 0.12, 0);
                    suit.add(model);
                    platform.add(suit);

                    // Render the Arc Reactor on its own transparent canvas, floating at
                    // the exact centre of the screen rather than on the suit chest.
                    arcReactor = new THREE.Group();
                    arcReactor.position.set(0, 0, 0.25);
                    arcReactor.scale.setScalar(0.58);
                    if (reactorScene) reactorScene.add(arcReactor);
                    else platform.add(arcReactor);

                    const reactorMetal = new THREE.MeshStandardMaterial({
                        color: 0x829eaa, metalness: 0.94, roughness: 0.2
                    });
                    const reactorDark = new THREE.MeshStandardMaterial({
                        color: 0x102b39, metalness: 0.9, roughness: 0.24
                    });
                    const reactorCyan = new THREE.MeshStandardMaterial({
                        color: 0x55eaff, emissive: 0x0aa9d0,
                        emissiveIntensity: 1.7, metalness: 0.55, roughness: 0.18
                    });
                    const reactorLight = new THREE.MeshBasicMaterial({
                        color: 0xa8fbff, transparent: true, opacity: 0.96
                    });
                    const makeReactorRing = (radius, tube, material, z) => {
                        const ring = new THREE.Mesh(
                            new THREE.TorusGeometry(radius, tube, 10, 96),
                            material
                        );
                        ring.position.z = z;
                        arcReactor.add(ring);
                        return ring;
                    };
                    makeReactorRing(0.92, 0.13, reactorDark, -0.04);
                    makeReactorRing(0.80, 0.055, reactorMetal, 0.04);
                    const reactorOuterRotor = makeReactorRing(0.68, 0.045, reactorCyan, 0.09);
                    makeReactorRing(0.53, 0.075, reactorDark, 0.13);
                    const reactorInnerRotor = makeReactorRing(0.40, 0.035, reactorMetal, 0.18);
                    const reactorMiddleRotor = makeReactorRing(0.53, 0.022, reactorCyan, 0.16);
                    makeReactorRing(0.29, 0.045, reactorCyan, 0.22);

                    const reactorHousing = new THREE.Mesh(
                        new THREE.CylinderGeometry(0.59, 0.66, 0.18, 64),
                        reactorDark
                    );
                    reactorHousing.rotation.x = Math.PI / 2;
                    reactorHousing.position.z = 0.02;
                    arcReactor.add(reactorHousing);

                    reactorCore = new THREE.Mesh(
                        new THREE.CircleGeometry(0.27, 64),
                        reactorLight
                    );
                    reactorCore.position.z = 0.27;
                    arcReactor.add(reactorCore);

                    reactorGlow = new THREE.Mesh(
                        new THREE.CircleGeometry(0.38, 64),
                        new THREE.MeshBasicMaterial({
                            color: 0x18cfff, transparent: true, opacity: 0.25,
                            blending: THREE.AdditiveBlending, depthWrite: false
                        })
                    );
                    reactorGlow.position.z = 0.24;
                    arcReactor.add(reactorGlow);

                    for (let i = 0; i < 10; i++) {
                        const a = (i / 10) * Math.PI * 2;
                        const coil = new THREE.Mesh(
                            new THREE.BoxGeometry(0.07, 0.22, 0.08),
                            i % 2 ? reactorMetal : reactorCyan
                        );
                        coil.position.set(Math.cos(a) * 0.59, Math.sin(a) * 0.59, 0.15);
                        coil.rotation.z = a;
                        arcReactor.add(coil);
                    }

                    arcReactor.userData.outerRotor = reactorOuterRotor;
                    arcReactor.userData.innerRotor = reactorInnerRotor;
                    arcReactor.userData.middleRotor = reactorMiddleRotor;

                    // CAMERA FIT: preserve the Mark 85 suit framing.
                    const scaledRadius = sphere.radius * scaleFactor;

                    const verticalHalfFov = THREE.MathUtils.degToRad(
                        camera.fov / 2
                    );

                    const horizontalHalfFov = Math.atan(
                        Math.tan(verticalHalfFov) * camera.aspect
                    );

                    const limitingHalfFov = Math.max(
                        0.01,
                        Math.min(verticalHalfFov, horizontalHalfFov)
                    );

                    const distance =
                        (scaledRadius / Math.sin(limitingHalfFov)) * 1.18;

                    camera.position.set(0, 0, Math.max(7.8, distance * 1.05));
                    camera.lookAt(0, 0, 0);
                    camera.updateProjectionMatrix();

                    console.log("JARVIS MARK 85 LOADED", {
                        meshCount,
                        originalDimensions: size.toArray(),
                        originalRadius: sphere.radius,
                        scaleFactor,
                        scaledRadius,
                        cameraDistance: distance,
                        modelPosition: model.position.toArray()
                    });

                    if (modeLabel) {
                        modeLabel.textContent = "MARK 85 / ONLINE";
                    }

                    if (stageStatus) {
                        stageStatus.textContent = "HOLOGRAM MODEL LOADED";
                    }

                } catch (error) {
                    console.error("JARVIS model setup failed:", error);

                    if (stageStatus) {
                        stageStatus.textContent = "MODEL SETUP FAILED";
                    }
                }
            },

            (progress) => {
                if (progress.total && stageStatus) {
                    const percent = Math.round(
                        (progress.loaded / progress.total) * 100
                    );

                    stageStatus.textContent = `LOADING SUIT ${percent}%`;
                }
            },

            (error) => {
                console.error("JARVIS Mark 85 GLB failed:", error);

                if (stageStatus) {
                    stageStatus.textContent = "MODEL LOAD FAILED";
                }

                if (modeLabel) {
                    modeLabel.textContent = "MARK 85 / OFFLINE";
                }
            }
        );

        // RESPONSIVE CANVAS
        const resize = () => {
            const width = Math.max(1, canvas.clientWidth);
            const height = Math.max(1, canvas.clientHeight);
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            const reactorCanvas = document.getElementById("jarvis-reactor-center");
            if (reactorCanvas && reactorRenderer && reactorCamera) {
                const rw = Math.max(1, reactorCanvas.clientWidth);
                const rh = Math.max(1, reactorCanvas.clientHeight);
                reactorRenderer.setSize(rw, rh, false);
                reactorCamera.aspect = rw / rh;
                reactorCamera.updateProjectionMatrix();
            }
        };

        if (window.ResizeObserver) {
            new ResizeObserver(resize).observe(canvas.parentElement);
        } else {
            window.addEventListener("resize", resize);
        }

        resize();

        // ANIMATION LOOP
        const tick = (t) => {
            frame = requestAnimationFrame(tick);

            const time = t * 0.001;

            if (suit) {
                // Smooth, continuous 360-degree rotation (about 18 seconds per turn).
                suit.rotation.y = time * 0.35;

                // Preserve the suit’s original gentle floating position.
                suit.position.y = 0.12 + Math.sin(time * 0.8) * 0.035;

                // Very subtle holographic tilt.
                suit.rotation.x = Math.sin(time * 0.5) * 0.012;

                suit.traverse((node) => {
                    if (node.isLineSegments && node.material) {
                        node.material.opacity =
                            0.32 + Math.sin(time * 2.3) * 0.12;
                    }
                });
            }

            scanRing.rotation.z = time * 0.12;

            // Read the live frequency spectrum from JARVIS speech playback.
            // The reactor reacts to the actual voice signal, not a random speaking loop.
            let voiceLevel = 0;
            const analyser = window.jarvisAudioAnalyser;
            if (currentMode === "speaking" && analyser) {
                const samples = window.jarvisAudioSamples ||
                    (window.jarvisAudioSamples = new Uint8Array(analyser.frequencyBinCount));
                analyser.getByteFrequencyData(samples);
                let total = 0;
                for (let i = 2; i < Math.min(samples.length, 42); i += 1) {
                    total += samples[i];
                }
                voiceLevel = Math.min(1, (total / Math.max(1, Math.min(samples.length, 42) - 2)) / 150);
            }
            window.jarvisVisualVoiceLevel = (window.jarvisVisualVoiceLevel || 0) * 0.68 + voiceLevel * 0.32;

            if (arcReactor) {
                // Mechanical concentric rings rotate continuously in opposite directions.
                const speaking = currentMode === "speaking";
                const thinking = currentMode === "thinking";
                const listening = currentMode === "listening";
                const liveVoice = speaking ? (window.jarvisVisualVoiceLevel || 0) : 0;
                const baseSpeed = thinking ? 1.65 : speaking ? 1.05 : listening ? 0.72 : 0.38;
                const rotationBoost = liveVoice * 2.4;

                arcReactor.rotation.z = time * (baseSpeed * 0.16);
                arcReactor.userData.outerRotor.rotation.z = time * (baseSpeed + rotationBoost);
                arcReactor.userData.innerRotor.rotation.z = -time * (baseSpeed * 1.55 + rotationBoost * 0.7);

                // Independent counter-rotating energy rings add the layered Iron Man reactor effect.
                if (arcReactor.userData.middleRotor) {
                    arcReactor.userData.middleRotor.rotation.z = -time * (baseSpeed * 0.72 + rotationBoost * 0.35);
                }
                const pulse = (Math.sin(time * (speaking ? 4.8 : thinking ? 3.1 : 1.5)) + 1) * 0.5;
                const energy = Math.min(1, pulse * 0.22 + liveVoice);
                arcReactor.scale.setScalar(0.52 + pulse * 0.006 + liveVoice * 0.075);
                if (reactorCore) reactorCore.material.opacity = Math.min(1, 0.78 + pulse * 0.08 + liveVoice * 0.2);
                if (reactorGlow) {
                    reactorGlow.material.opacity = Math.min(0.78, 0.12 + pulse * (thinking ? 0.25 : 0.13) + liveVoice * 0.48);
                    reactorGlow.scale.setScalar(1 + energy * 0.5);
                }
            }

            scanPlane.position.y =
                -1.9 + ((time * 0.42) % 3.7);

            scanPlane.material.opacity =
                0.045 + Math.sin(time * 3) * 0.02;

            renderer.render(scene, camera);
            if (reactorRenderer && reactorScene && reactorCamera) {
                if (arcReactor) arcReactor.rotation.y = Math.sin(time * 0.35) * 0.035;
                reactorRenderer.render(reactorScene, reactorCamera);
            }
        };

        tick(0);

        window.addEventListener(
            "pagehide",
            () => cancelAnimationFrame(frame),
            { once: true }
        );

    } catch (error) {
        console.error("JARVIS 3D initialization failed:", error);

        if (stageStatus) {
            stageStatus.textContent = "3D DISPLAY UNAVAILABLE";
        }
    }

    // VOICE STATUS
    const voiceStatus = document.getElementById("jarvis-voice-status");

    if (voiceStatus && window.MutationObserver) {
        new MutationObserver(() => {
            const s = voiceStatus.textContent.toLowerCase();

            if (s.includes("listening")) {
                window.jarvisSetMode("listening");
            } else if (
                s.includes("processing") ||
                s.includes("command received")
            ) {
                window.jarvisSetMode("thinking");
            } else if (s.includes("speaking")) {
                window.jarvisSetMode("speaking");
            } else if (
                s.includes("ready") ||
                s.includes("disabled") ||
                s.includes("unavailable")
            ) {
                window.jarvisSetMode("idle");
            }
        }).observe(voiceStatus, {
            childList: true,
            subtree: true,
            characterData: true
        });
    }

    // CHAT STATUS
    const messages = document.getElementById("messages");

    if (messages && window.MutationObserver) {
        new MutationObserver(() => {
            if (document.getElementById("typing-indicator")) {
                window.jarvisSetMode("thinking");
            }
        }).observe(messages, {
            childList: true,
            subtree: true
        });
    }

    window.jarvisSetMode("idle");

})();
