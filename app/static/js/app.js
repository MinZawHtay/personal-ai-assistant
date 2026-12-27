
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
            window.jarvisSpeak(responseText);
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

    content.append(heading, body, analysis, replyLabel, replyInput, send);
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
