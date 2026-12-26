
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
        idle: ["MARK 85 / STANDBY", "SUIT DIAGNOSTICS READY"],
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
        const now = new Date().toLocaleTimeString("en-GB", {
            hour12: false
        });

        if (clock) clock.textContent = now;
        if (sideClock) sideClock.textContent = now;
    };

    updateClock();
    setInterval(updateClock, 1000);

    let renderer;
    let scene;
    let camera;
    let suit;
    let scanPlane;
    let scanRing;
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

        // LOAD IRON MAN MARK 85
        if (stageStatus) {
            stageStatus.textContent = "LOADING MARK 85 MODEL...";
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

                    // Keep the suit centered directly above the hologram platform ring.
                    // Rotating the pivot prevents the model from orbiting around the scene origin.
                    suit = new THREE.Group();
                    suit.position.set(0, 0.30, 0);
                    suit.add(model);
                    platform.add(suit);

                    // CAMERA FIT TO SCALED MODEL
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

                    camera.position.set(0, 0, Math.max(4, distance));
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

            // Calm, state-aware Mark 85 motion. The suit remains the visual focus;
            // each interaction state changes its movement without replacing the model.
            const pulse = Math.sin(time * (
                currentMode === "speaking" ? 3.2 :
                currentMode === "listening" ? 1.8 : 1.05
            ));

            if (suit) {
                let targetYaw;

                if (currentMode === "thinking") {
                    // Deliberate diagnostic turn while JARVIS processes a request.
                    targetYaw = time * 0.42;
                } else if (currentMode === "listening") {
                    // Small attentive movement, as though the suit is focused on input.
                    targetYaw = Math.sin(time * 0.65) * 0.16;
                } else if (currentMode === "speaking") {
                    // Gentle emphasis while delivering a response.
                    targetYaw = Math.sin(time * 1.15) * 0.10;
                } else {
                    // Quiet standby: a restrained, almost imperceptible idle sway.
                    targetYaw = Math.sin(time * 0.24) * 0.055;
                }

                suit.rotation.y += (targetYaw - suit.rotation.y) * 0.025;

                const bobAmount = currentMode === "listening" ? 0.018 : 0.026;
                suit.position.y = 0.30 + Math.sin(time * (
                    currentMode === "speaking" ? 1.6 : 0.72
                )) * bobAmount;

                suit.rotation.x = Math.sin(time * 0.38) * (
                    currentMode === "thinking" ? 0.025 : 0.009
                );

                const scalePulse = currentMode === "speaking"
                    ? 1 + Math.max(0, pulse) * 0.012
                    : currentMode === "listening"
                        ? 1 + Math.max(0, pulse) * 0.006
                        : 1 + Math.sin(time * 0.7) * 0.003;

                suit.scale.setScalar(scalePulse);

                suit.traverse((node) => {
                    if (node.isLineSegments && node.material) {
                        const baseOpacity = currentMode === "thinking" ? 0.58 :
                            currentMode === "listening" ? 0.52 :
                            currentMode === "speaking" ? 0.62 : 0.38;
                        const variation = currentMode === "idle" ? 0.035 : 0.075;
                        node.material.opacity = baseOpacity + pulse * variation;
                    }
                });
            }

            const scanSpeed = currentMode === "thinking" ? 0.95 :
                currentMode === "listening" ? 0.28 :
                currentMode === "speaking" ? 0.55 : 0.12;

            scanRing.rotation.z = time * scanSpeed;
            scanRing.material.opacity = currentMode === "thinking"
                ? 0.78 + Math.sin(time * 2.4) * 0.12
                : 0.42 + Math.sin(time * 0.8) * 0.08;

            const planeSpeed = currentMode === "thinking" ? 0.9 :
                currentMode === "listening" ? 0.24 : 0.12;

            scanPlane.position.y = -1.9 + ((time * planeSpeed) % 3.7);
            scanPlane.material.opacity = currentMode === "thinking"
                ? 0.09 + Math.sin(time * 2.4) * 0.025
                : currentMode === "speaking"
                    ? 0.07 + Math.max(0, pulse) * 0.025
                    : 0.035 + Math.sin(time * 0.8) * 0.012;

            renderer.render(scene, camera);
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
