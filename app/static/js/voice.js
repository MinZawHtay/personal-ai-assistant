"use strict";

(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recognition = null;
    let wakeEnabled = false;
    let wakeArmed = false;
    let isSpeaking = false;
    let audioPlayer = null;
    let audioContext = null;
    let audioAnalyser = null;
    let restartTimer = null;
    let transcriptBuffer = "";
    let transcriptFlushTimer = null;
    let interimCommandTimer = null;
    let pendingInterimCommand = "";
    let lastSubmittedCommand = "";
    let lastSubmittedAt = 0;
    let hasGreetedThisSession = false;

    function getTimeBasedGreeting() {
        const hourText = new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Yangon",
            hour: "2-digit",
            hourCycle: "h23"
        }).format(new Date());
        const hour = Number(hourText);
        if (hour >= 5 && hour < 12) return "Good morning, sir. JARVIS is online and ready to assist you.";
        if (hour >= 12 && hour < 17) return "Good afternoon, sir. JARVIS is online and ready to assist you.";
        if (hour >= 17 && hour < 21) return "Good evening, sir. JARVIS is online and ready to assist you.";
        return "Good night, sir. JARVIS is online and ready to assist you.";
    }

    function greetOnce() {
        if (hasGreetedThisSession) return;
        hasGreetedThisSession = true;
        speakText(getTimeBasedGreeting());
    }

    const wakeButton = document.getElementById("jarvis-wake-toggle");
    const voiceButton = document.getElementById("jarvis-voice-toggle");
    const voiceStatus = document.getElementById("jarvis-voice-status");
    const messageInput = document.getElementById("message");
    const chatForm = document.getElementById("chat-form");

    let voiceOutputEnabled = false;

    function setStatus(message) {
        if (voiceStatus) voiceStatus.textContent = message;
        if (window.jarvisSetMode) {
            const value = String(message).toLowerCase();
            if (value.includes("listening")) window.jarvisSetMode("listening");
            else if (value.includes("processing") || value.includes("command received")) window.jarvisSetMode("thinking");
            else if (value.includes("speaking")) window.jarvisSetMode("speaking");
            else if (value.includes("ready") || value.includes("disabled") || value.includes("unavailable")) window.jarvisSetMode("idle");
        }
    }

    function notify(message) {
        if (typeof window.showToast === "function") {
            window.showToast(message);
        } else {
            setStatus(message);
        }
    }

    function updateButtons() {
        if (wakeButton) {
            wakeButton.textContent = wakeEnabled ? "Listening for Hey Jarvis" : "Enable Hey Jarvis";
            wakeButton.classList.toggle("active", wakeEnabled);
            wakeButton.setAttribute("aria-pressed", String(wakeEnabled));
        }
        if (voiceButton) {
            voiceButton.textContent = voiceOutputEnabled ? "Voice On" : "Voice Off";
            voiceButton.classList.toggle("active", voiceOutputEnabled);
            voiceButton.setAttribute("aria-pressed", String(voiceOutputEnabled));
        }
    }

    function restartRecognition() {
        if (!wakeEnabled || isSpeaking || !recognition) return;
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => {
            try {
                recognition.start();
            } catch (error) {
                // The browser may still be closing the previous recognition session.
            }
        }, 350);
    }

    function stopRecognition() {
        if (!recognition) return;
        try {
            recognition.stop();
        } catch (error) {
            // Already stopped.
        }
    }

    async function speakText(text, force = false) {
        if (!text || (!voiceOutputEnabled && !force)) return;
        isSpeaking = true;
        if (window.jarvisSetMode) window.jarvisSetMode("thinking");
        setStatus("Preparing voice response");
        stopRecognition();

        try {
            const response = await fetch("/api/voice", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ text: String(text).slice(0, 5000) })
            });

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || "Voice generation failed.");
            }

            const audioBlob = await response.blob();
            const audioUrl = URL.createObjectURL(audioBlob);

            if (audioPlayer) {
                audioPlayer.pause();
                URL.revokeObjectURL(audioPlayer.src);
            }

            audioPlayer = new Audio(audioUrl);

            // Route the real JARVIS voice through a Web Audio analyser so the
            // central Arc Reactor can pulse in sync with spoken syllables.
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                if (!audioContext) {
                    audioContext = new AudioContextClass();
                    audioAnalyser = audioContext.createAnalyser();
                    audioAnalyser.fftSize = 256;
                    audioAnalyser.smoothingTimeConstant = 0.72;
                    audioAnalyser.connect(audioContext.destination);
                    window.jarvisAudioAnalyser = audioAnalyser;
                }
                if (audioContext.state === "suspended") {
                    await audioContext.resume();
                }
                const voiceSource = audioContext.createMediaElementSource(audioPlayer);
                voiceSource.connect(audioAnalyser);
            }

            audioPlayer.onended = () => {
                URL.revokeObjectURL(audioUrl);
                isSpeaking = false;
                setStatus(wakeEnabled ? (wakeArmed ? "Listening for command" : "Listening for Hey Jarvis") : "Voice ready");
                if (window.jarvisSetMode) window.jarvisSetMode(wakeEnabled ? "listening" : "idle");
                restartRecognition();
            };
            audioPlayer.onerror = () => {
                URL.revokeObjectURL(audioUrl);
                isSpeaking = false;
                if (window.jarvisSetMode) window.jarvisSetMode("idle");
                restartRecognition();
                setStatus("Voice playback failed");
            };

            await audioPlayer.play();
            // Switch to speaking only when audible playback has actually started.
            if (window.jarvisSetMode) window.jarvisSetMode("speaking");
            setStatus("Jarvis is speaking");
        } catch (error) {
            console.error("JARVIS voice error:", error);
            isSpeaking = false;
            setStatus("Voice unavailable");
            restartRecognition();
            if (force) notify(error.message);
        }
    }

    function submitSpokenCommand(text) {
        const command = text.trim();
        if (!command || !messageInput || !chatForm) return;

        const normalized = command.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const now = Date.now();
        if (normalized === lastSubmittedCommand && now - lastSubmittedAt < 3000) return;
        lastSubmittedCommand = normalized;
        lastSubmittedAt = now;

        clearTimeout(interimCommandTimer);
        pendingInterimCommand = "";
        // Keep command mode armed after the first wake phrase so the user can
        // continue speaking naturally without repeating "Hey Jarvis" each time.
        messageInput.value = command;
        chatForm.requestSubmit();
    }

    // Use interim speech results to react before Chrome finalizes recognition.
    // Debounce command submission briefly so pauses between words are not mistaken for the end.
    function queueInterimCommand(command) {
        const value = String(command || "").trim().replace(/^[,.:;\s]+/, "");
        if (!value) return;

        pendingInterimCommand = value;
        clearTimeout(interimCommandTimer);
        interimCommandTimer = setTimeout(() => {
            const ready = pendingInterimCommand;
            pendingInterimCommand = "";
            if (ready && wakeEnabled && !isSpeaking) {
                setStatus("Processing your command");
                submitSpokenCommand(ready);
            }
        }, 850);
    }

    function handleInterimTranscript(transcript) {
        const phrase = String(transcript || "").trim();
        if (!phrase) return;

        const wakeMatch = phrase.match(/\bhey[\s,.-]*jarvis\b/i);
        if (wakeMatch) {
            const command = phrase.slice(wakeMatch.index + wakeMatch[0].length).trim()
                .replace(/^[,.:;\s]+/, "");
            if (command) {
                queueInterimCommand(command);
            } else if (!wakeArmed) {
                wakeArmed = true;
                setStatus("Yes? Speak your command");
                speakText("Yes?", true);
            }
            return;
        }

        if (wakeArmed) queueInterimCommand(phrase);
    }

    function handleTranscript(transcript) {
        const phrase = transcript.trim();
        if (!phrase) return;

        const wakeMatch = phrase.match(/\bhey[\s,.-]*jarvis\b/i);
        if (wakeMatch) {
            const command = phrase.slice(wakeMatch.index + wakeMatch[0].length).trim()
                .replace(/^[,.:;\s]+/, "");
            wakeArmed = true;
            setStatus(command ? "Command received" : "Yes? Speak your command");

            if (command) {
                submitSpokenCommand(command);
            } else {
                speakText("Yes?", true);
            }
            return;
        }

        if (wakeArmed) {
            setStatus("Processing your command");
            submitSpokenCommand(phrase);
        }
    }

    // Chrome may split "Hey Jarvis" into separate final recognition results.
    // Buffer short consecutive fragments so the wake phrase is matched as a whole.
    function queueTranscript(transcript) {
        const fragment = String(transcript || "").trim();
        if (!fragment) return;

        transcriptBuffer = [transcriptBuffer, fragment].filter(Boolean).join(" ").trim();
        clearTimeout(transcriptFlushTimer);

        if (/\bhey[\s,.-]*jarvis\b/i.test(transcriptBuffer)) {
            const combined = transcriptBuffer;
            transcriptBuffer = "";
            handleTranscript(combined);
            return;
        }

        transcriptFlushTimer = setTimeout(() => {
            const combined = transcriptBuffer;
            transcriptBuffer = "";
            if (combined) handleTranscript(combined);
        }, 450);
    }

    function enableWakeWord() {
        if (!Recognition) {
            notify("Speech recognition is not supported in this browser. Use Google Chrome.");
            return;
        }

        if (!recognition) {
            recognition = new Recognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.maxAlternatives = 3;
            recognition.lang = "en-US";

            recognition.onresult = (event) => {
                for (let i = event.resultIndex; i < event.results.length; i += 1) {
                    const alternatives = Array.from(event.results[i]);
                    const best = alternatives.find(item =>
                        /\bhey[\s,.-]*jarvis\b/i.test(item.transcript || "")
                    ) || alternatives[0];
                    if (!best) continue;

                    if (event.results[i].isFinal) {
                        const finalText = best.transcript.trim();
                        const finalWakeMatch = finalText.match(/\bhey[\s,.-]*jarvis\b/i);
                        if (finalWakeMatch) {
                            const finalCommand = finalText.slice(finalWakeMatch.index + finalWakeMatch[0].length).trim();
                            if (finalCommand) {
                                clearTimeout(interimCommandTimer);
                                pendingInterimCommand = "";
                            }
                        } else if (wakeArmed) {
                            clearTimeout(interimCommandTimer);
                            pendingInterimCommand = "";
                        }
                        queueTranscript(finalText);
                    } else {
                        handleInterimTranscript(best.transcript);
                    }
                }
            };

            recognition.onerror = (event) => {
                if (event.error === "not-allowed" || event.error === "service-not-allowed") {
                    wakeEnabled = false;
                    updateButtons();
                    setStatus("Microphone permission denied");
                    notify("Allow microphone access for this site, then enable Hey Jarvis again.");
                } else if (event.error !== "no-speech" && event.error !== "aborted") {
                    setStatus("Voice recognition: " + event.error);
                }
            };

            recognition.onend = () => {
                if (wakeEnabled && !isSpeaking) restartRecognition();
            };
        }

        wakeEnabled = true;
        voiceOutputEnabled = true;
        updateButtons();
        setStatus("Requesting microphone permission…");
        try {
            recognition.start();
            setStatus("Listening for “Hey Jarvis”");
            greetOnce();
        } catch (error) {
            setStatus("Starting microphone…");
        }
    }

    function disableWakeWord() {
        wakeEnabled = false;
        wakeArmed = false;
        clearTimeout(restartTimer);
        clearTimeout(interimCommandTimer);
        pendingInterimCommand = "";
        clearTimeout(transcriptFlushTimer);
        transcriptBuffer = "";
        stopRecognition();
        updateButtons();
        setStatus("Wake word disabled");
    }

    if (wakeButton) {
        wakeButton.addEventListener("click", () => {
            if (wakeEnabled) disableWakeWord();
            else enableWakeWord();
        });
    }

    if (voiceButton) {
        voiceButton.addEventListener("click", () => {
            voiceOutputEnabled = !voiceOutputEnabled;
            updateButtons();
            setStatus(voiceOutputEnabled ? "British voice enabled" : "Voice output disabled");
            if (voiceOutputEnabled) {
                greetOnce();
            } else {
                if (audioPlayer) {
                    audioPlayer.pause();
                    audioPlayer.currentTime = 0;
                }
                isSpeaking = false;
                restartRecognition();
            }
        });
    }

    window.jarvisSpeak = (text) => speakText(text);
    window.jarvisSpeakAlarm = (text) => speakText(text, true);
    window.jarvisStopSpeaking = () => {
        if (audioPlayer) {
            audioPlayer.pause();
            audioPlayer.currentTime = 0;
        }
        isSpeaking = false;
        if (wakeEnabled) restartRecognition();
    };
    window.jarvisVoiceState = () => ({
        wakeEnabled,
        voiceOutputEnabled,
        isSpeaking,
        supported: Boolean(Recognition)
    });

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden && wakeEnabled && !isSpeaking) restartRecognition();
    });

    updateButtons();
    if (!Recognition) setStatus("Use Chrome for wake-word recognition");
})();
