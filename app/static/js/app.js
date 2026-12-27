
"use strict";

// ==========================================
// ELEMENTS
// ==========================================

const form = document.getElementById("chat-form");
const input = document.getElementById("message");
const messages = document.getElementById("messages");
const sendButton = document.getElementById("send");
const newChatButton = document.getElementById("new-chat");

const menuToggle = document.getElementById("menu-toggle");
const sidebar = document.getElementById("sidebar");
const welcomePanel = document.getElementById("welcome-panel");

// ==========================================
// CONFIGURATION
// ==========================================

const API_URL = "/api/chat";
const MAX_MESSAGE_LENGTH = 10000;

let isSending = false;

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", () => {
    setupEventListeners();
    setupMarkdown();
    setupTelegramInbox();
    setupLinkedInInbox();
    setupBatteryMonitor();
});

// ==========================================
// EVENT LISTENERS
// ==========================================

function setupEventListeners() {
    if (form) {
        form.addEventListener("submit", handleSubmit);
    }

    if (input) {
        input.addEventListener("keydown", (event) => {
            if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.isComposing
            ) {
                event.preventDefault();

                if (form) {
                    form.requestSubmit();
                }
            }
        });

        input.addEventListener("input", autoResizeInput);
    }

    if (newChatButton) {
        newChatButton.addEventListener("click", startNewChat);
    }

    if (menuToggle) {
        menuToggle.addEventListener("click", toggleSidebar);
    }

    // Suggested prompt buttons
    document.addEventListener("click", (event) => {
        const suggestion = event.target.closest(
            "[data-suggestion], .suggestion, .suggestion-btn"
        );

        if (!suggestion) return;

        const text =
            suggestion.dataset.suggestion ||
            suggestion.dataset.prompt ||
            suggestion.textContent.trim();

        if (!text || !input) return;

        input.value = text;
        input.focus();

        if (form) {
            form.requestSubmit();
        }
    });
}

// ==========================================
// MARKDOWN
// ==========================================

function setupMarkdown() {
    if (typeof marked !== "undefined") {
        marked.setOptions({
            gfm: true,
            breaks: true
        });
    }
}

function renderMarkdown(content) {
    if (typeof marked === "undefined") {
        return escapeHTML(content).replace(/\n/g, "<br>");
    }

    const html = marked.parse(content || "");

    if (typeof DOMPurify !== "undefined") {
        return DOMPurify.sanitize(html);
    }

    return html;
}

// ==========================================
// HTML ESCAPING
// ==========================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];
    });
}

// ==========================================
// CHAT SUBMISSION
// ==========================================

function getSystemControlRequest(message) {
    const command = String(message || "").toLowerCase()
        .replace(/[^a-z0-9%]+/g, " ").trim()
        .replace(/wi fi/g, "wifi");

    let radio = command.match(/^(?:turn|switch|power) (?:the )?(bluetooth|wifi) (on|off)$/);
    if (radio) return { action: radio[1] + "_" + radio[2] };

    radio = command.match(/^(?:turn|switch|power) (on|off) (?:the )?(bluetooth|wifi)$/);
    if (radio) return { action: radio[2] + "_" + radio[1] };

    radio = command.match(/^(bluetooth|wifi) (on|off)$/);
    if (radio) return { action: radio[1] + "_" + radio[2] };

    radio = command.match(/^(enable|disable) (bluetooth|wifi)$/);
    if (radio) return { action: radio[2] + "_" + (radio[1] === "enable" ? "on" : "off") };

    if (/^(?:volume up|turn volume up|increase volume|louder)$/.test(command)) return { action: "volume_up" };
    if (/^(?:volume down|turn volume down|decrease volume|quieter|lower volume)$/.test(command)) return { action: "volume_down" };
    if (/^(?:mute|mute volume|mute audio)$/.test(command)) return { action: "volume_mute" };
    if (/^(?:unmute|unmute volume|unmute audio)$/.test(command)) return { action: "volume_unmute" };

    const volumeMatch = command.match(/^(?:set )?volume(?: to)? (100|[1-9]?\d)(?: ?%| percent)?$/);
    if (volumeMatch) return { action: "volume_set", percent: Number(volumeMatch[1]) };
    return null;
}

async function executeSystemControl(requestData) {
    const response = await fetch("/api/system/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(requestData)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The system control failed.");
    return data;
}

function getSystemPowerAction(message) {
    const command = String(message || "").toLowerCase()
        .replace(/[^a-z0-9]+/g, " ").trim();

    if (/^(lock pc|lock the pc|lock computer|lock my pc|lock screen|lock the screen)$/.test(command)) {
        return "lock";
    }
    if (/^(laptop off|turn off laptop|shut down laptop|shutdown laptop|power off laptop|turn laptop off|shut down the laptop|shutdown the laptop)$/.test(command)) {
        return "shutdown";
    }
    return null;
}

function isWeatherRequest(message) {
    const text = String(message || "").toLowerCase().trim();
    return /\b(weather|forecast|temperature|rain|will it rain|is it raining)\b/.test(text);
}

async function executeSystemPower(action) {
    const response = await fetch("/api/system/power", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "The system command failed.");
    }
    return data;
}

function parsePlannerDateTime(text) {
    const source = String(text || "").trim();
    const timeMatch = source.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
    if (!timeMatch) return null;

    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] || 0);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    hour = (hour % 12) + (timeMatch[3].toLowerCase() === "pm" ? 12 : 0);

    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth();
    let day = now.getDate();
    let dateSpecified = false;
    let dateMatch = null;

    if (/\btomorrow\b/i.test(source)) {
        const target = new Date(year, month, day + 1);
        year = target.getFullYear(); month = target.getMonth(); day = target.getDate();
        dateSpecified = true;
    } else if (/\btoday\b/i.test(source)) {
        dateSpecified = true;
    } else if ((dateMatch = source.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/))) {
        year = Number(dateMatch[1]); month = Number(dateMatch[2]) - 1; day = Number(dateMatch[3]);
        dateSpecified = true;
    } else if ((dateMatch = source.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/))) {
        day = Number(dateMatch[1]); month = Number(dateMatch[2]) - 1; year = Number(dateMatch[3]);
        dateSpecified = true;
    } else {
        const months = {
            jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
            apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
            aug: 7, august: 7, sep: 8, sept: 8, september: 8,
            oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
        };
        if ((dateMatch = source.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i))) {
            month = months[dateMatch[1].toLowerCase()];
            day = Number(dateMatch[2]);
            year = dateMatch[3] ? Number(dateMatch[3]) : year;
            dateSpecified = true;
        } else if ((dateMatch = source.match(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+(20\d{2}))?\b/i))) {
            day = Number(dateMatch[1]);
            month = months[dateMatch[2].toLowerCase()];
            year = dateMatch[3] ? Number(dateMatch[3]) : year;
            dateSpecified = true;
        }
    }

    const due = new Date(year, month, day, hour, minute, 0, 0);
    if (due.getFullYear() !== year || due.getMonth() !== month || due.getDate() !== day) return null;
    if (!dateSpecified && due <= now) due.setDate(due.getDate() + 1);
    if (due <= now) return null;
    return due.toISOString();
}

function cleanPlannerReminderTitle(text) {
    return String(text || "")
        .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/ig, "")
        .replace(/\btomorrow\b|\btoday\b/ig, "")
        .replace(/\b20\d{2}-\d{1,2}-\d{1,2}\b/g, "")
        .replace(/\b\d{1,2}[\/-]\d{1,2}[\/-]20\d{2}\b/g, "")
        .replace(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+\d{1,2}(?:,?\s+20\d{2})?\b/ig, "")
        .replace(/\b\d{1,2}\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+20\d{2})?\b/ig, "")
        .replace(/\s+\bat\b\s*$/i, "")
        .replace(/\s+/g, " ")
        .replace(/^[\s,.-]+|[\s,.-]+$/g, "")
        .trim();
}

async function handlePlannerCommand(message) {
    const text = String(message || "").trim();
    const taskMatch = text.match(/^add (?:a )?task(?:\s*:\s*|\s+)(.+)$/i);
    const alarmMatch = text.match(/^(?:set (?:(?:a|an) )?(daily )?alarm for|wake me up at)\s+(.+)$/i);
    const reminderMatch = text.match(/^remind me to (.+)$/i);
    let payload = null;
    let confirmation = "";

    if (taskMatch) {
        payload = { kind: "task", title: taskMatch[1].trim(), priority: "normal" };
        confirmation = "Task added to your day, sir.";
    } else if (alarmMatch) {
        const dueAt = parsePlannerDateTime(alarmMatch[2]);
        if (!dueAt) return null;
        payload = {
            kind: "alarm",
            title: "Wake up",
            due_at: dueAt,
            repeat_rule: alarmMatch[1] ? "daily" : "none"
        };
        confirmation = "Alarm set for " + new Date(dueAt).toLocaleString([], { dateStyle: "full", timeStyle: "short" }) + ", sir.";
    } else if (reminderMatch) {
        const details = reminderMatch[1];
        const dueAt = parsePlannerDateTime(details);
        const title = cleanPlannerReminderTitle(details);
        if (!dueAt || !title) return null;
        payload = {
            kind: "reminder",
            title,
            due_at: dueAt,
            repeat_rule: "none"
        };
        confirmation = "Reminder saved for " + new Date(dueAt).toLocaleString([], { dateStyle: "full", timeStyle: "short" }) + ": " + title + ", sir.";
    } else {
        return null;
    }

    const response = await fetch("/api/planner/items", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Unable to save this planner item.");
    return { type: "chat", response: confirmation };
}

function isDailyBriefingRequest(message) {
    return /^(?:hey jarvis[, ]*)?(?:good morning|daily briefing|morning briefing|brief me|give me (?:my )?(?:daily )?briefing|what(?:'s| is) my day|my day briefing)$/i.test(String(message || "").trim());
}

async function buildDailyBriefing() {
    const requests = await Promise.allSettled([
        fetch("/api/planner/items", { credentials: "same-origin", cache: "no-store" }).then(async (r) => {
            const data = await r.json();
            if (!r.ok) throw new Error(data.error || "Planner unavailable");
            return data.items || [];
        }),
        fetch("/api/weather", { credentials: "same-origin", cache: "no-store" }).then(async (r) => {
            const data = await r.json();
            if (!r.ok) throw new Error(data.error || "Weather unavailable");
            return data;
        }),
        fetch("/api/gmail/status", { credentials: "same-origin", cache: "no-store" }).then((r) => r.ok ? r.json() : null),
        fetch("/api/telegram/status", { credentials: "same-origin", cache: "no-store" }).then((r) => r.ok ? r.json() : null)
    ]);

    const items = requests[0].status === "fulfilled" ? requests[0].value : [];
    const weather = requests[1].status === "fulfilled" ? requests[1].value : null;
    const gmail = requests[2].status === "fulfilled" ? requests[2].value : null;
    const telegram = requests[3].status === "fulfilled" ? requests[3].value : null;
    const active = items.filter((item) => item.status === "active");
    const tasks = active.filter((item) => item.kind === "task");
    const todayKey = new Date().toLocaleDateString("en-CA");
    const todayItems = active.filter((item) => item.due_at && new Date(item.due_at).toLocaleDateString("en-CA") === todayKey);
    const reminders = todayItems.filter((item) => item.kind === "reminder");
    const alarms = active.filter((item) => item.kind === "alarm");
    const schedule = todayItems.sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
    const lines = [
        "## Good morning, Sir!",
        "",
        "**Your MARK 85 daily briefing**",
        "",
        "**Today's priorities**",
        tasks.length ? tasks.slice(0, 6).map((item) => "- " + item.title + (item.priority === "high" ? " · HIGH PRIORITY" : "")).join("\n") : "- No active tasks in your planner.",
        "",
        "**Today's schedule**",
        ...(schedule.length ? schedule.map((item) => "- " + new Date(item.due_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + " · " + item.kind.toUpperCase() + " · " + item.title) : ["- No reminders or scheduled events due today."]),
        "",
        "**Alarms**",
        alarms.length ? alarms.slice(0, 4).map((item) => "- " + item.title + " · " + (item.repeat_rule === "daily" ? "Daily" : new Date(item.due_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))).join("\n") : "- No active alarms.",
        "",
        "**Weather**",
        weather ? "- " + weather.condition + ", " + Math.round(weather.temperature_c) + "°C (feels like " + Math.round(weather.feels_like_c ?? weather.temperature_c) + "°C); rain chance " + (weather.rain_probability_percent == null ? "unavailable" : weather.rain_probability_percent + "%") + "." : "- Live weather is currently unavailable.",
        "",
        "**Connected services**",
        "- Gmail: " + (gmail?.connected ? "Connected · read-only" : "Not connected"),
        "- Telegram: " + (telegram?.status === "connected" ? "Connected" : "Not connected"),
        "- LinkedIn alerts are monitored through Gmail when Gmail is connected."
    ];
    const speechParts = [
        "Good morning, Sir. Here is your daily briefing.",
        tasks.length + " active tasks.",
        reminders.length ? reminders.length + " reminders scheduled for today." : "No reminders scheduled for today.",
        alarms.length ? alarms.length + " active alarms." : "No active alarms.",
        weather ? "Weather in " + weather.location + " is " + weather.condition + ", " + Math.round(weather.temperature_c) + " degrees Celsius. Rain chance " + (weather.rain_probability_percent == null ? "unavailable" : weather.rain_probability_percent + " percent") + "." : "Live weather is unavailable.",
        "Gmail " + (gmail?.connected ? "connected" : "not connected") + ". Telegram " + (telegram?.status === "connected" ? "connected" : "not connected") + "."
    ];
    return { type: "chat", response: lines.join("\n"), speech: speechParts.join(" ") };
}

async function handleSubmit(event) {
    event.preventDefault();

    if (isSending || !input || !messages) return;

    const message = input.value.trim();

    if (!message) return;

    if (message.length > MAX_MESSAGE_LENGTH) {
        showToast("Message is too long.");
        return;
    }

    if (welcomePanel) welcomePanel.hidden = true;
    appendMessage("user", message);

    input.value = "";
    autoResizeInput();

    setLoading(true);

    try {
        if (isDailyBriefingRequest(message)) {
            handleResponse(await buildDailyBriefing());
            return;
        }

        const systemControl = getSystemControlRequest(message);
        if (systemControl) {
            const result = await executeSystemControl(systemControl);
            handleResponse({ type: "chat", response: result.response });
            return;
        }

        const powerAction = getSystemPowerAction(message);
        if (powerAction) {
            if (powerAction === "shutdown" &&
                !window.confirm("Shut down this laptop now? Any unsaved work may be lost.")) {
                appendMessage("assistant", "Shutdown cancelled.");
                return;
            }

            const result = await executeSystemPower(powerAction);
            const responseText = powerAction === "lock"
                ? "Locking your PC now."
                : "Shutdown command accepted. Goodbye, sir.";
            appendMessage("assistant", responseText);
            if (powerAction === "shutdown" && typeof window.jarvisSpeak === "function") {
                window.jarvisSpeak("Shutting down now, sir.");
            }
            return;
        }

        if (/^(?:jarvis[, ]*)?stop alarm$/i.test(message.trim())) {
            window.dispatchEvent(new Event("jarvis-stop-alarm"));
            appendMessage("assistant", "Alarm stopped, sir.");
            return;
        }
        if (/^(?:jarvis[, ]*)?snooze alarm$/i.test(message.trim())) {
            window.dispatchEvent(new Event("jarvis-snooze-alarm"));
            appendMessage("assistant", "Snoozing for five minutes, sir.");
            return;
        }

        const plannerResponse = await handlePlannerCommand(message);
        if (plannerResponse) {
            handleResponse(plannerResponse);
            return;
        }

        if (isWeatherRequest(message)) {
            const weatherResponse = await fetch("/api/weather", {
                credentials: "same-origin",
                cache: "no-store"
            });
            const weatherData = await weatherResponse.json().catch(() => ({}));
            if (!weatherResponse.ok) {
                throw new Error(weatherData.error || "Unable to retrieve current weather.");
            }
            handleResponse({
                type: "chat",
                response: weatherData.response,
                speech: weatherData.speech
            });
            return;
        }

        const response = await fetch(API_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "same-origin",
            body: JSON.stringify({
                message: message
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.error || "Unable to process your request."
            );
        }

        handleResponse(data);

    } catch (error) {
        console.error("Chat error:", error);

        appendMessage(
            "assistant",
            error.message || "Something went wrong. Please try again."
        );

    } finally {
        setLoading(false);
        input.focus();
    }
}

// ==========================================
// HANDLE API RESPONSE
// ==========================================

function handleResponse(data) {
    if (!data) {
        appendMessage("assistant", "No response received.");
        return;
    }

    if (data.type === "youtube") {
        renderYouTubeResults(data);
        return;
    }

    if (data.type === "chat") {
        const responseText = data.response || "I couldn't generate a response.";
        appendMessage("assistant", responseText);

        if (typeof window.jarvisSpeak === "function") {
            window.jarvisSpeak(data.speech || responseText);
        }
        return;
    }

    appendMessage(
        "assistant",
        data.response || data.error || "Unknown response."
    );
}

// ==========================================
// APPEND CHAT MESSAGE
// ==========================================

function appendMessage(role, content) {
    if (!messages) return null;

    const messageElement = document.createElement("div");

    messageElement.className = `message ${role}`;

    const contentElement = document.createElement("div");

    contentElement.className = "message-content";

    if (role === "assistant") {
        contentElement.innerHTML = renderMarkdown(content);
    } else {
        contentElement.textContent = content;
    }

    messageElement.appendChild(contentElement);
    messages.appendChild(messageElement);

    if (role === "assistant") {
        highlightCode(messageElement);
        addCopyButtons(messageElement);
    }

    scrollToBottom();

    return messageElement;
}


// ==========================================
// TELEGRAM INBOX
// ==========================================

const telegramSeen = new Set();
let telegramPolling = false;

function setupTelegramInbox() {
    pollTelegramInbox();
    window.setInterval(pollTelegramInbox, 12000);
}

async function pollTelegramInbox() {
    if (telegramPolling) return;
    telegramPolling = true;
    try {
        const response = await fetch("/api/telegram/inbox", {
            credentials: "same-origin"
        });
        if (!response.ok) return;
        const data = await response.json();
        for (const item of (data.messages || [])) {
            const key = String(item.chat_id) + ":" + String(item.message_id);
            if (telegramSeen.has(key)) continue;
            telegramSeen.add(key);
            renderTelegramNotification(item);
        }
    } catch (error) {
        console.warn("Telegram inbox check failed:", error);
    } finally {
        telegramPolling = false;
    }
}

function renderTelegramNotification(item) {
    if (!messages) return;
    const card = document.createElement("article");
    card.className = "message assistant telegram-message";

    const content = document.createElement("div");
    content.className = "message-content";

    const heading = document.createElement("strong");
    heading.className = "telegram-message-heading";
    heading.textContent = "TELEGRAM · " + (item.sender_name || "Unknown sender");

    const body = document.createElement("p");
    body.className = "telegram-original-message";
    body.textContent = item.text || "[Media message]";

    const analysis = document.createElement("p");
    analysis.className = "telegram-analysis";
    analysis.textContent = "JARVIS is reviewing the message…";

    const replyLabel = document.createElement("label");
    replyLabel.className = "telegram-reply-label";
    replyLabel.textContent = "Suggested reply · edit before sending";

    const replyInput = document.createElement("textarea");
    replyInput.className = "telegram-reply-input";
    replyInput.rows = 2;
    replyInput.placeholder = "JARVIS will suggest a reply…";
    replyInput.disabled = true;

    const send = document.createElement("button");
    send.type = "button";
    send.className = "telegram-send-reply";
    send.textContent = "Approve & send reply";
    send.disabled = true;

    content.append(heading, body);

    const youtubeVideos = Array.isArray(item.youtube_videos) ? item.youtube_videos : [];
    if (youtubeVideos.length) {
        const videoHeading = document.createElement("strong");
        videoHeading.className = "telegram-youtube-heading";
        videoHeading.textContent = "YOUTUBE LINK DETECTED";
        content.appendChild(videoHeading);

        const videoList = document.createElement("div");
        videoList.className = "youtube-video-list";
        youtubeVideos.forEach((video) => {
            videoList.appendChild(createYouTubeCard(video));
        });
        content.appendChild(videoList);
    }

    content.append(analysis, replyLabel, replyInput, send);
    card.appendChild(content);
    messages.appendChild(card);
    scrollToBottom();

    fetch("/api/telegram/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
            sender_name: item.sender_name,
            text: item.text
        })
    })
    .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Analysis failed.");
        const result = data.analysis || "No suggestion was generated.";
        analysis.textContent = result;
        const match = result.match(/Suggested reply\s*:\s*([\s\S]*)/i);
        replyInput.value = match ? match[1].trim() : "";
        replyInput.disabled = false;
        send.disabled = !replyInput.value;
        replyInput.addEventListener("input", () => {
            send.disabled = !replyInput.value.trim();
        });
        if (typeof window.jarvisSpeak === "function") {
            window.jarvisSpeak(
                "Sir, a Telegram message has arrived from " +
                (item.sender_name || "a contact") + ". " + result
            );
        }
    })
    .catch((error) => {
        analysis.textContent = error.message || "Unable to analyze this message.";
    });

    send.addEventListener("click", async () => {
        const reply = replyInput.value.trim();
        if (!reply || send.disabled) return;
        send.disabled = true;
        send.textContent = "Sending…";
        try {
            const response = await fetch("/api/telegram/reply", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({
                    chat_id: item.chat_id,
                    reply_to: item.message_id,
                    text: reply
                })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Telegram send failed.");
            send.textContent = "Reply sent";
            replyInput.disabled = true;
        } catch (error) {
            send.disabled = false;
            send.textContent = "Retry sending";
            showToast(error.message || "Unable to send Telegram reply.");
        }
    });
}

// ==========================================
// LINKEDIN NOTIFICATIONS VIA GMAIL READ-ONLY
// ==========================================

const linkedinSeen = new Set();
let linkedinPolling = false;
let gmailConnected = false;

function setupLinkedInInbox() {
    const connectButton = document.getElementById("gmail-connect");
    if (connectButton) {
        connectButton.addEventListener("click", async () => {
            const status = await refreshGmailStatus();
            if (!status || !status.configured) {
                showToast("Add instance/google_oauth_client.json first. See the setup instructions.");
                return;
            }
            if (status.connected) {
                showToast("Gmail is already connected. JARVIS is monitoring new LinkedIn emails.");
                return;
            }
            window.location.href = "/api/gmail/connect";
        });
    }

    refreshGmailStatus().then((status) => {
        if (status && status.connected) pollLinkedInInbox();
    });
    window.setInterval(async () => {
        const status = await refreshGmailStatus();
        if (status && status.connected) pollLinkedInInbox();
    }, 45000);

    const params = new URLSearchParams(window.location.search);
    if (params.get("gmail") === "connected") {
        showToast("Gmail connected. JARVIS will alert on new LinkedIn emails.");
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

async function refreshGmailStatus() {
    try {
        const response = await fetch("/api/gmail/status", { credentials: "same-origin" });
        if (!response.ok) return null;
        const status = await response.json();
        gmailConnected = Boolean(status.connected);
        const label = document.getElementById("gmail-status");
        const button = document.getElementById("gmail-connect");
        if (label) label.textContent = gmailConnected ? "CONNECTED" : (status.configured ? "READY" : "SETUP");
        if (button) button.textContent = gmailConnected ? "GMAIL CONNECTED · READ ONLY" : "CONNECT GMAIL · READ ONLY";
        return status;
    } catch (error) {
        console.warn("Gmail status check failed:", error);
        return null;
    }
}

async function pollLinkedInInbox() {
    if (linkedinPolling || !gmailConnected) return;
    linkedinPolling = true;
    try {
        const response = await fetch("/api/linkedin/inbox", { credentials: "same-origin" });
        if (!response.ok) return;
        const data = await response.json();
        for (const item of (data.messages || [])) {
            const key = String(item.message_id || item.thread_id || item.subject);
            if (linkedinSeen.has(key)) continue;
            linkedinSeen.add(key);
            renderLinkedInNotification(item);
        }
    } catch (error) {
        console.warn("LinkedIn notification check failed:", error);
    } finally {
        linkedinPolling = false;
    }
}

function renderLinkedInNotification(item) {
    if (!messages) return;
    const card = document.createElement("article");
    card.className = "message assistant linkedin-message";

    const content = document.createElement("div");
    content.className = "message-content";

    const heading = document.createElement("strong");
    heading.className = "linkedin-message-heading";
    heading.textContent = "LINKEDIN ALERT · " + (item.subject || "New notification");

    const meta = document.createElement("p");
    meta.className = "linkedin-meta";
    meta.textContent = [item.sender, item.date].filter(Boolean).join(" · ");

    const original = document.createElement("p");
    original.className = "linkedin-original-message";
    original.textContent = item.body || item.snippet || "Notification content unavailable.";

    const analysis = document.createElement("p");
    analysis.className = "linkedin-analysis";
    analysis.textContent = "JARVIS is reviewing this notification…";

    content.append(heading, meta, original, analysis);

    if (item.profile_url) {
        try {
            const profile = new URL(item.profile_url);
            if (profile.protocol === "https:" && ["www.linkedin.com", "linkedin.com"].includes(profile.hostname)) {
                const link = document.createElement("a");
                link.href = profile.toString();
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Review LinkedIn profile ↗";
                link.className = "linkedin-profile-link";
                content.appendChild(link);
            }
        } catch (error) {
            console.warn("Ignoring invalid LinkedIn profile link.");
        }
    }

    card.appendChild(content);
    messages.appendChild(card);
    scrollToBottom();

    fetch("/api/linkedin/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
            subject: item.subject,
            sender: item.sender,
            body: item.body || item.snippet,
            profile_url: item.profile_url
        })
    })
    .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Analysis failed.");
        const result = data.analysis || "No recommendation was generated.";
        analysis.textContent = result;
        if (typeof window.jarvisSpeak === "function") {
            window.jarvisSpeak("Sir, a LinkedIn notification has arrived. " + result);
        }
    })
    .catch((error) => {
        analysis.textContent = error.message || "Unable to analyze this notification.";
    });
}

// ==========================================
// YOUTUBE RESULTS
// ==========================================

function renderYouTubeResults(data) {
    const wrapper = document.createElement("div");
    wrapper.className = "message assistant";

    const content = document.createElement("div");
    content.className = "message-content";

    const heading = document.createElement("div");
    heading.className = "youtube-results-heading";

    const title = document.createElement("h3");
    title.textContent = "YouTube results";

    const description = document.createElement("p");
    description.textContent =
        data.response || `Search results for: ${data.query || ""}`;

    heading.append(title, description);
    content.appendChild(heading);

    const videos = Array.isArray(data.videos) ? data.videos : [];

    if (videos.length === 0) {
        const empty = document.createElement("p");
        empty.className = "youtube-empty";
        empty.textContent = "No videos found. Try another search.";
        content.appendChild(empty);
    } else {
        const videoList = document.createElement("div");
        videoList.className = "youtube-video-list";

        videos.forEach((video) => {
            videoList.appendChild(createYouTubeCard(video));
        });

        content.appendChild(videoList);
    }

    wrapper.appendChild(content);
    messages.appendChild(wrapper);
    scrollToBottom();
}

// ==========================================
// CREATE YOUTUBE VIDEO CARD
// ==========================================

function createYouTubeCard(video) {
    const card = document.createElement("article");
    card.className = "youtube-card";

    const videoId = String(video.video_id || "").trim();
    const title = video.title || "Untitled video";
    const channel = video.channel || "Unknown channel";
    const description = video.description || "";

    const youtubeURL = getSafeYouTubeURL(video.youtube_url, videoId);
    const thumbnailURL = getSafeThumbnailURL(video.thumbnail, videoId);

    // Thumbnail opens the original YouTube watch page in a new tab.
    const thumbnailContainer = document.createElement("div");
    thumbnailContainer.className = "youtube-player-container";

    const thumbnailLink = document.createElement("a");
    thumbnailLink.className = "youtube-thumbnail";
    thumbnailLink.href = youtubeURL;
    thumbnailLink.target = "_blank";
    thumbnailLink.rel = "noopener noreferrer";
    thumbnailLink.setAttribute("aria-label", `Watch ${title} on YouTube`);

    const thumbnail = document.createElement("img");
    thumbnail.src = thumbnailURL;
    thumbnail.alt = title;
    thumbnail.loading = "lazy";
    thumbnail.onerror = () => {
        thumbnail.onerror = null;
        thumbnail.src =
            "https://placehold.co/640x360/181818/ffffff?text=YouTube+Video";
    };

    const playIcon = document.createElement("span");
    playIcon.className = "youtube-play-icon";
    playIcon.textContent = "▶";
    playIcon.setAttribute("aria-hidden", "true");

    thumbnailLink.append(thumbnail, playIcon);
    thumbnailContainer.appendChild(thumbnailLink);

    // Video title and channel information.
    const details = document.createElement("div");
    details.className = "youtube-video-details";

    const titleLink = document.createElement("a");
    titleLink.className = "youtube-video-title";
    titleLink.href = youtubeURL;
    titleLink.target = "_blank";
    titleLink.rel = "noopener noreferrer";
    titleLink.textContent = title;

    const channelElement = document.createElement("p");
    channelElement.className = "youtube-video-channel";
    channelElement.textContent = channel;

    details.append(titleLink, channelElement);

    if (description) {
        const descriptionElement = document.createElement("p");
        descriptionElement.className = "youtube-description";
        descriptionElement.textContent = description;
        details.appendChild(descriptionElement);
    }

    const actions = document.createElement("div");
    actions.className = "youtube-video-actions";

    const watchLink = document.createElement("a");
    watchLink.href = youtubeURL;
    watchLink.target = "_blank";
    watchLink.rel = "noopener noreferrer";
    watchLink.textContent = "Watch on YouTube ↗";

    actions.appendChild(watchLink);
    details.appendChild(actions);

    card.append(thumbnailContainer, details);
    return card;
}

// ==========================================
// YOUTUBE URL VALIDATION
// ==========================================

function getSafeYouTubeURL(url, videoId) {
    if (url) {
        try {
            const parsed = new URL(url);

            const allowedHosts = [
                "www.youtube.com",
                "youtube.com",
                "youtu.be",
                "m.youtube.com"
            ];

            if (
                parsed.protocol === "https:" &&
                allowedHosts.includes(parsed.hostname)
            ) {
                return parsed.toString();
            }
        } catch (error) {
            console.warn("Invalid YouTube URL:", error);
        }
    }

    if (videoId) {
        return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    }

    return "https://www.youtube.com/";
}

function getSafeThumbnailURL(thumbnail, videoId) {
    if (thumbnail) {
        try {
            const parsed = new URL(thumbnail);

            const allowedHosts = [
                "i.ytimg.com",
                "img.youtube.com"
            ];

            if (
                parsed.protocol === "https:" &&
                allowedHosts.includes(parsed.hostname)
            ) {
                return parsed.toString();
            }
        } catch (error) {
            console.warn("Invalid thumbnail URL:", error);
        }
    }

    if (videoId) {
        return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    }

    return "https://placehold.co/640x360/181818/ffffff?text=YouTube";
}

// ==========================================
// CODE HIGHLIGHTING
// ==========================================

function highlightCode(container) {
    if (typeof hljs === "undefined") return;

    container.querySelectorAll("pre code").forEach((block) => {
        hljs.highlightElement(block);
    });
}

// ==========================================
// COPY CODE BUTTONS
// ==========================================

function addCopyButtons(container) {
    container.querySelectorAll("pre").forEach((pre) => {
        if (pre.querySelector(".copy-code-button")) return;

        const button = document.createElement("button");

        button.type = "button";
        button.className = "copy-code-button";
        button.textContent = "Copy";

        button.addEventListener("click", async () => {
            const code = pre.querySelector("code");

            if (!code) return;

            try {
                await navigator.clipboard.writeText(code.innerText);

                button.textContent = "Copied!";

                setTimeout(() => {
                    button.textContent = "Copy";
                }, 1500);

            } catch (error) {
                console.error("Copy failed:", error);
                button.textContent = "Failed";
            }
        });

        pre.appendChild(button);
    });
}

// ==========================================
// LOADING INDICATOR
// ==========================================

function setupBatteryMonitor() {
    if (!("getBattery" in navigator)) {
        console.info("Battery Status API is not available in this browser.");
        return;
    }
    navigator.getBattery().then((battery) => {
        let lastChargingState = battery.charging;
        const announced = new Set();
        const announce = (message) => {
            showToast(message);
            const voiceState = typeof window.jarvisVoiceState === "function" ? window.jarvisVoiceState() : null;
            if (voiceState && voiceState.voiceOutputEnabled && typeof window.jarvisSpeak === "function") {
                window.jarvisSpeak(message);
            }
        };
        const checkBattery = () => {
            const percent = Math.round(battery.level * 100);
            if (battery.charging) { announced.clear(); return; }
            if (percent <= 10 && !announced.has(10)) {
                announced.add(10);
                announce("Urgent alert, sir. Your laptop battery is at " + percent + " percent. Please connect the charger now.");
            } else if (percent <= 20 && !announced.has(20)) {
                announced.add(20);
                announce("Sir, your laptop battery is low. Current battery level is " + percent + " percent. Please connect the charger.");
            }
            if (percent > 20) announced.delete(20);
            if (percent > 10) announced.delete(10);
        };
        battery.addEventListener("levelchange", checkBattery);
        battery.addEventListener("chargingchange", () => {
            if (battery.charging !== lastChargingState) {
                lastChargingState = battery.charging;
                if (battery.charging) {
                    announce("Charger connected, sir. Your laptop is charging.");
                    announced.clear();
                } else {
                    announce("Charger disconnected, sir.");
                    checkBattery();
                }
            }
        });
        checkBattery();
        console.info("JARVIS battery monitoring is active.");
    }).catch((error) => console.warn("Unable to access laptop battery status:", error));
}

function setLoading(loading) {
    isSending = loading;
    const voiceState = typeof window.jarvisVoiceState === "function"
        ? window.jarvisVoiceState()
        : null;
    if (window.jarvisSetMode && (loading || !voiceState || !voiceState.isSpeaking)) {
        window.jarvisSetMode(loading ? "thinking" : "idle");
    }

    if (sendButton) {
        sendButton.disabled = loading;
    }

    if (input) {
        input.disabled = loading;
    }

    if (!messages) return;

    const existing = document.getElementById("typing-indicator");

    if (loading) {
        if (existing) return;

        const indicator = document.createElement("div");

        indicator.id = "typing-indicator";
        indicator.className = "message assistant";

        indicator.innerHTML = `
            <div class="message-content typing-indicator">
                <span></span>
                <span></span>
                <span></span>
            </div>
        `;

        messages.appendChild(indicator);

    } else if (existing) {
        existing.remove();
    }

    scrollToBottom();
}

// ==========================================
// NEW CHAT
// ==========================================

async function startNewChat() {
    if (!messages || isSending) return;

    if (newChatButton) newChatButton.disabled = true;

    try {
        const response = await fetch("/api/chat/new", {
            method: "POST",
            credentials: "same-origin"
        });
        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Unable to start a new chat.");
        }

        messages.innerHTML = "";
        if (welcomePanel) welcomePanel.hidden = false;

        if (input) {
            input.value = "";
            input.focus();
        }
        autoResizeInput();
    } catch (error) {
        console.error("New chat error:", error);
        showToast(error.message || "Unable to start a new chat.");
    } finally {
        if (newChatButton) newChatButton.disabled = false;
    }
}

// ==========================================
// SIDEBAR
// ==========================================

function toggleSidebar() {
    if (!sidebar) return;

    sidebar.classList.toggle("active");
    sidebar.classList.toggle("open");
}

// ==========================================
// INPUT AUTO RESIZE
// ==========================================

function autoResizeInput() {
    if (!input) return;

    input.style.height = "auto";

    input.style.height =
        Math.min(input.scrollHeight, 180) + "px";
}

// ==========================================
// SCROLL
// ==========================================

function scrollToBottom() {
    if (!messages) return;

    messages.scrollTo({
        top: messages.scrollHeight,
        behavior: "smooth"
    });
}

// ==========================================
// TOAST
// ==========================================

function showToast(message) {
    const toast = document.createElement("div");

    toast.className = "toast";
    toast.textContent = message;

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.remove();
    }, 3000);
}
