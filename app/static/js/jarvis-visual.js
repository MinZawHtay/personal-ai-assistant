"use strict";

import * as THREE from "/static/vendor/three/build/three.module.js";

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
        idle: ["ARC REACTOR / STANDBY", "CORE ENERGY STABLE"],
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

    const updateClock = () => {
        const now = new Date().toLocaleTimeString("en-GB", { hour12: false });
        if (clock) clock.textContent = now;
        if (sideClock) sideClock.textContent = now;
    };
    updateClock();
    setInterval(updateClock, 1000);

    let renderer;
    let scene;
    let camera;
    let reactor;
    let reactorCore;
    let innerRotor;
    let outerRotor;
    let energyGlow;
    let frame;

    try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.25;

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
        camera.position.set(0, 0, 8.2);

        scene.add(new THREE.HemisphereLight(0xd8faff, 0x10283a, 2.1));
        scene.add(new THREE.AmbientLight(0xffffff, 0.8));

        const keyLight = new THREE.PointLight(0x6beeff, 7, 16);
        keyLight.position.set(0, 0, 3);
        scene.add(keyLight);

        const rimLight = new THREE.PointLight(0x168dff, 5, 14);
        rimLight.position.set(-3, 1, -2);
        scene.add(rimLight);

        reactor = new THREE.Group();
        scene.add(reactor);

        const metal = new THREE.MeshStandardMaterial({
            color: 0x829aa8, metalness: 0.92, roughness: 0.24
        });
        const darkMetal = new THREE.MeshStandardMaterial({
            color: 0x142d3b, metalness: 0.88, roughness: 0.3
        });
        const cyanMetal = new THREE.MeshStandardMaterial({
            color: 0x42dfff, emissive: 0x087d9e, emissiveIntensity: 1.2,
            metalness: 0.65, roughness: 0.2
        });
        const glowMaterial = new THREE.MeshBasicMaterial({
            color: 0x8ff8ff, transparent: true, opacity: 0.94
        });

        const addRing = (radius, tube, material, z, segments = 160) => {
            const mesh = new THREE.Mesh(
                new THREE.TorusGeometry(radius, tube, 12, segments), material
            );
            mesh.position.z = z;
            reactor.add(mesh);
            return mesh;
        };

        // Layered titanium housing and illuminated concentric coils.
        addRing(1.48, 0.105, darkMetal, -0.12);
        addRing(1.39, 0.045, metal, 0.02);
        outerRotor = addRing(1.27, 0.035, cyanMetal, 0.10);
        addRing(1.12, 0.075, darkMetal, 0.13);
        addRing(1.00, 0.025, metal, 0.20);
        innerRotor = addRing(0.84, 0.035, cyanMetal, 0.25);
        addRing(0.69, 0.055, darkMetal, 0.29);

        // Recessed reactor body.
        const housing = new THREE.Mesh(
            new THREE.CylinderGeometry(0.99, 1.08, 0.28, 96),
            darkMetal
        );
        housing.rotation.x = Math.PI / 2;
        housing.position.z = -0.02;
        reactor.add(housing);

        // Central luminous energy chamber.
        const chamber = new THREE.Mesh(
            new THREE.CylinderGeometry(0.59, 0.67, 0.20, 96),
            cyanMetal
        );
        chamber.rotation.x = Math.PI / 2;
        chamber.position.z = 0.22;
        reactor.add(chamber);

        reactorCore = new THREE.Mesh(
            new THREE.CircleGeometry(0.49, 96),
            glowMaterial
        );
        reactorCore.position.z = 0.36;
        reactor.add(reactorCore);

        energyGlow = new THREE.Mesh(
            new THREE.CircleGeometry(0.66, 96),
            new THREE.MeshBasicMaterial({
                color: 0x18cfff, transparent: true, opacity: 0.18,
                blending: THREE.AdditiveBlending, depthWrite: false
            })
        );
        energyGlow.position.z = 0.31;
        reactor.add(energyGlow);

        // Radial induction coils around the inner chamber.
        const coilGeometry = new THREE.CylinderGeometry(0.055, 0.055, 0.34, 16);
        for (let i = 0; i < 12; i++) {
            const angle = (i / 12) * Math.PI * 2;
            const coil = new THREE.Mesh(coilGeometry, i % 2 ? metal : cyanMetal);
            coil.rotation.z = angle;
            coil.position.set(Math.cos(angle) * 1.10, Math.sin(angle) * 1.10, 0.18);
            reactor.add(coil);

            const pin = new THREE.Mesh(
                new THREE.SphereGeometry(0.055, 16, 12),
                glowMaterial
            );
            pin.position.set(Math.cos(angle) * 0.72, Math.sin(angle) * 0.72, 0.39);
            reactor.add(pin);
        }

        // Three structural braces give the core its recognisable reactor geometry.
        const braceMaterial = new THREE.MeshStandardMaterial({
            color: 0x9ab6c2, metalness: 0.9, roughness: 0.22,
            emissive: 0x063d50, emissiveIntensity: 0.35
        });
        for (let i = 0; i < 3; i++) {
            const angle = (i / 3) * Math.PI * 2 - Math.PI / 2;
            const brace = new THREE.Mesh(
                new THREE.BoxGeometry(0.10, 0.48, 0.10), braceMaterial
            );
            brace.position.set(Math.cos(angle) * 0.48, Math.sin(angle) * 0.48, 0.43);
            brace.rotation.z = angle + Math.PI / 2;
            reactor.add(brace);
        }

        // Fine outer detailing.
        for (let i = 0; i < 48; i++) {
            const angle = (i / 48) * Math.PI * 2;
            const tick = new THREE.Mesh(
                new THREE.BoxGeometry(i % 4 === 0 ? 0.075 : 0.035, 0.012, 0.025),
                i % 4 === 0 ? cyanMetal : metal
            );
            tick.position.set(Math.cos(angle) * 1.58, Math.sin(angle) * 1.58, 0.02);
            tick.rotation.z = angle;
            reactor.add(tick);
        }

        const halo = new THREE.Mesh(
            new THREE.TorusGeometry(1.78, 0.012, 8, 180),
            new THREE.MeshBasicMaterial({ color: 0x43dfff, transparent: true, opacity: 0.5 })
        );
        halo.position.z = -0.2;
        reactor.add(halo);

        if (modeLabel) modeLabel.textContent = "ARC REACTOR / ONLINE";
        if (stageStatus) stageStatus.textContent = "ENERGY CORE INITIALIZED";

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

        const tick = (t) => {
            frame = requestAnimationFrame(tick);
            const time = t * 0.001;

            const pulseRate = currentMode === "speaking" ? 3.1 :
                currentMode === "listening" ? 1.8 :
                currentMode === "thinking" ? 2.4 : 0.85;
            const pulse = (Math.sin(time * pulseRate) + 1) * 0.5;

            // The reactor remains calm at rest, then reacts distinctly to each state.
            reactor.rotation.z += (
                (currentMode === "thinking" ? 0.34 :
                    currentMode === "listening" ? 0.10 :
                    currentMode === "speaking" ? 0.20 : 0.025) * 0.016
            );
            innerRotor.rotation.z = -time * (
                currentMode === "thinking" ? 0.85 :
                currentMode === "listening" ? 0.28 :
                currentMode === "speaking" ? 0.55 : 0.08
            );
            outerRotor.rotation.z = time * (
                currentMode === "thinking" ? 0.55 :
                currentMode === "listening" ? 0.16 :
                currentMode === "speaking" ? 0.35 : 0.045
            );

            const breathe = currentMode === "speaking" ? 0.035 :
                currentMode === "listening" ? 0.018 : 0.012;
            reactor.scale.setScalar(1 + pulse * breathe);
            reactor.position.y = Math.sin(time * 0.65) * 0.035;

            reactorCore.material.opacity = currentMode === "idle"
                ? 0.78 + pulse * 0.12
                : 0.82 + pulse * 0.18;
            energyGlow.material.opacity = currentMode === "thinking"
                ? 0.22 + pulse * 0.18
                : currentMode === "speaking"
                    ? 0.20 + pulse * 0.16
                    : 0.13 + pulse * 0.08;
            keyLight.intensity = 5.5 + pulse * (
                currentMode === "idle" ? 1.5 : 4.0
            );

            renderer.render(scene, camera);
        };
        tick(0);

        window.addEventListener("pagehide", () => cancelAnimationFrame(frame), { once: true });
    } catch (error) {
        console.error("JARVIS Arc Reactor initialization failed:", error);
        if (stageStatus) stageStatus.textContent = "CORE DISPLAY UNAVAILABLE";
    }

    const voiceStatus = document.getElementById("jarvis-voice-status");
    if (voiceStatus && window.MutationObserver) {
        new MutationObserver(() => {
            const s = voiceStatus.textContent.toLowerCase();
            if (s.includes("listening")) window.jarvisSetMode("listening");
            else if (s.includes("processing") || s.includes("command received")) window.jarvisSetMode("thinking");
            else if (s.includes("speaking")) window.jarvisSetMode("speaking");
            else if (s.includes("ready") || s.includes("disabled") || s.includes("unavailable")) window.jarvisSetMode("idle");
        }).observe(voiceStatus, { childList: true, subtree: true, characterData: true });
    }

    const messages = document.getElementById("messages");
    if (messages && window.MutationObserver) {
        new MutationObserver(() => {
            if (document.getElementById("typing-indicator")) window.jarvisSetMode("thinking");
        }).observe(messages, { childList: true, subtree: true });
    }

    window.jarvisSetMode("idle");
})();