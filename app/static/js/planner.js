"use strict";

(() => {
    const $ = (id) => document.getElementById(id);
    let audioContext = null;
    let ringtoneTimer = null;
    let alarmSpeechTimer = null;
    let ringingEvent = null;
    let pollTimer = null;

    async function api(path, options = {}) {
        const response = await fetch("/api/planner" + path, {
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", ...(options.headers || {}) },
            ...options
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Planner request failed.");
        return data;
    }

    function localDateTimeValue(date = new Date()) {
        const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
        return local.toISOString().slice(0, 16);
    }

    function formatDate(value) {
        if (!value) return "No deadline";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    }

    function escapeText(value) {
        return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
    }

    function toast(message) {
        if (typeof window.showToast === "function") window.showToast(message);
        else {
            const el = document.createElement("div");
            el.className = "toast";
            el.textContent = message;
            document.body.appendChild(el);
            setTimeout(() => el.remove(), 3500);
        }
    }

    function ensureAudio() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!audioContext) audioContext = new AudioCtx();
        if (audioContext.state === "suspended") audioContext.resume();
        return audioContext;
    }

    function ringtonePulse() {
        const ctx = ensureAudio();
        if (!ctx) return;
        [0, 0.22].forEach((offset) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = offset ? 1046 : 784;
            gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
            gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + offset + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.19);
            osc.connect(gain).connect(ctx.destination);
            osc.start(ctx.currentTime + offset);
            osc.stop(ctx.currentTime + offset + 0.2);
        });
    }

    function startRingtone(event) {
        stopRingtone(false);
        ringingEvent = event;
        const overlay = $("alarm-overlay");
        if (overlay) {
            overlay.hidden = false;
            $("alarm-snooze").hidden = event.kind !== "alarm";
            $("alarm-title").textContent = event.kind === "alarm" ? event.title : "Reminder: " + event.title;
            $("alarm-subtitle").textContent = event.kind === "alarm" ? "WAKE UP, SIR" : "YOUR REMINDER IS DUE";
        }
        if (event.kind === "alarm") {
            const announcement = "Wake up, Sir! It's time to wake up. Your alarm is ringing. Please get up now, Sir.";
            const speakAlarm = () => {
                const state = typeof window.jarvisVoiceState === "function" ? window.jarvisVoiceState() : {};
                if (!state.isSpeaking && typeof window.jarvisSpeakAlarm === "function") window.jarvisSpeakAlarm(announcement);
                else if (!state.isSpeaking && typeof window.jarvisSpeak === "function") window.jarvisSpeak(announcement);
            };
            speakAlarm();
            alarmSpeechTimer = window.setInterval(speakAlarm, 15000);
            ringtonePulse();
            ringtoneTimer = window.setInterval(ringtonePulse, 1100);
        } else {
            if (typeof window.jarvisSpeak === "function") window.jarvisSpeak("Sir, this is your reminder: " + event.title + ".");

            toast("Reminder: " + event.title);
        }
    }

    function stopRingtone(closeOverlay = true) {
        if (ringtoneTimer) window.clearInterval(ringtoneTimer);
        if (alarmSpeechTimer) window.clearInterval(alarmSpeechTimer);
        ringtoneTimer = null;
        alarmSpeechTimer = null;
        if (closeOverlay && $("alarm-overlay")) $("alarm-overlay").hidden = true;
        ringingEvent = null;
    }

    async function snoozeAlarm() {
        if (!ringingEvent) return;
        const event = ringingEvent;
        stopRingtone();
        if (typeof window.jarvisStopSpeaking === "function") window.jarvisStopSpeaking();
        const next = new Date(Date.now() + 5 * 60000);
        await api("/items", { method: "POST", body: JSON.stringify({
            kind: "alarm", title: event.title, due_at: localDateTimeValue(next), repeat_rule: "none"
        }) });
        toast("Alarm snoozed for 5 minutes.");
        await refreshItems();
    }

    function renderItems(items) {
        const tasks = $("planner-tasks");
        const alarms = $("planner-alarms");
        const reminders = $("planner-reminders");
        if (!tasks || !alarms || !reminders) return;
        tasks.innerHTML = "";
        alarms.innerHTML = "";
        reminders.innerHTML = "";
        const active = items.filter((item) => item.status === "active");
        const addEmpty = (target, text) => { target.innerHTML = '<p class="planner-empty">' + text + "</p>"; };
        active.filter((x) => x.kind === "task").forEach((item) => {
            const row = document.createElement("div");
            row.className = "planner-item";
            row.innerHTML = '<div class="planner-item-main"><strong>' + escapeText(item.title) + '</strong><small>' + escapeText(item.priority.toUpperCase()) + ' · ' + escapeText(formatDate(item.due_at)) + '</small></div><div class="planner-item-actions"><button data-done="' + item.id + '" title="Complete">✓</button><button data-delete="' + item.id + '" title="Delete">×</button></div>';
            tasks.appendChild(row);
        });
        active.filter((x) => x.kind === "alarm").forEach((item) => {
            const row = document.createElement("div");
            row.className = "planner-item";
            row.innerHTML = '<div class="planner-item-main"><strong>◷ ' + escapeText(item.title) + '</strong><small>' + escapeText(formatDate(item.due_at)) + ' · ' + (item.repeat_rule === "daily" ? "DAILY" : "ONCE") + '</small></div><div class="planner-item-actions"><button data-delete="' + item.id + '" title="Delete">×</button></div>';
            alarms.appendChild(row);
        });
        active.filter((x) => x.kind === "reminder").forEach((item) => {
            const row = document.createElement("div");
            row.className = "planner-item";
            row.innerHTML = '<div class="planner-item-main"><strong>◈ ' + escapeText(item.title) + '</strong><small>' + escapeText(formatDate(item.due_at)) + ' · ' + (item.repeat_rule === "daily" ? "DAILY" : "ONCE") + '</small></div><div class="planner-item-actions"><button data-delete="' + item.id + '" title="Delete">×</button></div>';
            reminders.appendChild(row);
        });
        if (!tasks.children.length) addEmpty(tasks, "No tasks yet. Add your first task.");
        if (!alarms.children.length) addEmpty(alarms, "No alarms set.");
        if (!reminders.children.length) addEmpty(reminders, "No reminders set.");
    }

    async function refreshItems() {
        const data = await api("/items");
        renderItems(data.items || []);
    }

    async function checkDueEvents() {
        try {
            const data = await api("/due");
            for (const event of (data.events || [])) startRingtone(event);
            if ((data.events || []).length) await refreshItems();
        } catch (error) {
            console.warn("Planner alarm check failed:", error);
        }
    }

    function showTab(tab) {
        $("planner-kind").value = tab;
        $("planner-kind").dispatchEvent(new Event("change"));
        document.querySelectorAll(".planner-tab").forEach((button) => button.classList.toggle("active", button.dataset.tab === tab));
        document.querySelectorAll(".planner-section").forEach((section) => section.hidden = section.dataset.section !== tab);
    }

    function init() {
        const panel = $("planner-panel");
        const open = $("planner-open");
        if (!panel || !open) return;
        open.addEventListener("click", () => {
            ensureAudio();
            panel.classList.toggle("open");
            if (panel.classList.contains("open")) refreshItems().catch((e) => toast(e.message));
        });
        $("planner-close").addEventListener("click", () => panel.classList.remove("open"));
        document.querySelectorAll(".planner-tab").forEach((button) => button.addEventListener("click", () => showTab(button.dataset.tab)));
        $("planner-kind").addEventListener("change", (event) => {
            const kind = event.target.value;
            $("planner-due-wrap").hidden = false;
            $("planner-due-wrap").querySelector("input").required = kind !== "task";
            $("planner-repeat-wrap").hidden = kind === "task";
            $("planner-priority-wrap").hidden = kind !== "task";
            $("planner-due").required = kind !== "task";
        });
        $("planner-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const kind = $("planner-kind").value;
            const title = $("planner-title").value.trim();
            const due = $("planner-due").value;
            const payload = {
                kind, title,
                due_at: due || null,
                repeat_rule: kind === "task" ? "none" : $("planner-repeat").value,
                priority: $("planner-priority").value
            };
            try {
                await api("/items", { method: "POST", body: JSON.stringify(payload) });
                $("planner-title").value = "";
                if (kind !== "task") $("planner-due").value = "";
                toast(kind === "alarm" ? "Alarm saved, sir." : kind === "reminder" ? "Reminder saved." : "Task added.");
                await refreshItems();
            } catch (error) { toast(error.message); }
        });
        document.addEventListener("click", async (event) => {
            const done = event.target.closest("[data-done]");
            const del = event.target.closest("[data-delete]");
            try {
                if (done) await api("/items/" + done.dataset.done, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
                if (del) await api("/items/" + del.dataset.delete, { method: "DELETE" });
                if (done || del) await refreshItems();
            } catch (error) { toast(error.message); }
        });
        window.addEventListener("jarvis-stop-alarm", () => {
            stopRingtone();
            if (typeof window.jarvisStopSpeaking === "function") window.jarvisStopSpeaking();
            if (typeof window.speechSynthesis !== "undefined") window.speechSynthesis.cancel();
        });
        window.addEventListener("jarvis-snooze-alarm", () => snoozeAlarm().catch((e) => toast(e.message)));
        $("alarm-stop").addEventListener("click", () => {
            stopRingtone();
            if (typeof window.jarvisStopSpeaking === "function") window.jarvisStopSpeaking();
            if (typeof window.speechSynthesis !== "undefined") window.speechSynthesis.cancel();
        });
        $("alarm-snooze").addEventListener("click", () => snoozeAlarm().catch((e) => toast(e.message)));
        $("planner-kind").dispatchEvent(new Event("change"));
        $("planner-due").min = localDateTimeValue();
        refreshItems().catch((e) => toast(e.message));
        checkDueEvents();
        pollTimer = window.setInterval(checkDueEvents, 5000);
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden) checkDueEvents();
        });
    }

    document.addEventListener("pointerdown", ensureAudio, { once: true });
    document.addEventListener("DOMContentLoaded", init);
})();
