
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
        appendMessage(
            "assistant",
            data.response || "I couldn't generate a response."
        );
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
// YOUTUBE RESULTS
// ==========================================

function renderYouTubeResults(data) {
    const wrapper = document.createElement("div");

    wrapper.className = "message assistant";

    const content = document.createElement("div");

    content.className = "message-content";

    const heading = document.createElement("p");

    heading.textContent =
        data.response || `YouTube results for: ${data.query || ""}`;

    content.appendChild(heading);

    const videos = Array.isArray(data.videos)
        ? data.videos
        : [];

    if (videos.length === 0) {
        const empty = document.createElement("p");

        empty.textContent = "No videos found. Try another search.";

        content.appendChild(empty);

        wrapper.appendChild(content);
        messages.appendChild(wrapper);

        scrollToBottom();
        return;
    }

    const videoGrid = document.createElement("div");

    videoGrid.className = "youtube-results";

    videos.forEach((video) => {
        const card = createYouTubeCard(video);
        videoGrid.appendChild(card);
    });

    content.appendChild(videoGrid);

    wrapper.appendChild(content);
    messages.appendChild(wrapper);

    scrollToBottom();
}

// ==========================================
// CREATE YOUTUBE VIDEO CARD
// ==========================================

function createYouTubeCard(video) {
    const card = document.createElement("div");

    card.className = "youtube-card";

    const videoId = String(video.video_id || "").trim();

    const title = video.title || "Untitled video";

    const channel = video.channel || "Unknown channel";

    const description = video.description || "";

    const youtubeURL = getSafeYouTubeURL(
        video.youtube_url,
        videoId
    );

    const thumbnailURL = getSafeThumbnailURL(
        video.thumbnail,
        videoId
    );

    // Thumbnail
    const thumbnailContainer = document.createElement("div");

    thumbnailContainer.className = "youtube-thumbnail-container";

    const thumbnail = document.createElement("img");

    thumbnail.className = "youtube-thumbnail";
    thumbnail.src = thumbnailURL;
    thumbnail.alt = title;
    thumbnail.loading = "lazy";

    thumbnail.onerror = () => {
        thumbnail.src =
            "https://placehold.co/640x360/181818/ffffff?text=YouTube+Video";
    };

    thumbnailContainer.appendChild(thumbnail);

    // Video information
    const information = document.createElement("div");

    information.className = "youtube-information";

    const titleElement = document.createElement("h3");

    titleElement.className = "youtube-title";
    titleElement.textContent = title;

    const channelElement = document.createElement("p");

    channelElement.className = "youtube-channel";
    channelElement.textContent = channel;

    const descriptionElement = document.createElement("p");

    descriptionElement.className = "youtube-description";
    descriptionElement.textContent = description;

    information.appendChild(titleElement);
    information.appendChild(channelElement);

    if (description) {
        information.appendChild(descriptionElement);
    }

    // Player container
    const playerContainer = document.createElement("div");

    playerContainer.className = "youtube-player-container";

    playerContainer.hidden = true;

    // Play button
    const playButton = document.createElement("button");

    playButton.type = "button";
    playButton.className = "youtube-play-button";
    playButton.textContent = "▶ Play Video";

    playButton.addEventListener("click", () => {
        if (!videoId) {
            window.open(
                youtubeURL,
                "_blank",
                "noopener,noreferrer"
            );
            return;
        }

        // Build a standard YouTube embed URL.
        const embedURL = new URL(
            `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`
        );

        embedURL.searchParams.set("autoplay", "1");
        embedURL.searchParams.set("rel", "0");
        embedURL.searchParams.set("playsinline", "1");

        const iframe = document.createElement("iframe");

        iframe.className = "youtube-iframe";
        iframe.src = embedURL.toString();

        iframe.title = title;

        iframe.allow =
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";

        iframe.allowFullscreen = true;

        iframe.referrerPolicy = "strict-origin-when-cross-origin";

        playerContainer.replaceChildren(iframe);

        playerContainer.hidden = false;

        playButton.hidden = true;

        scrollToBottom();
    });

    // Always provide direct YouTube fallback.
    const fallbackLink = document.createElement("a");

    fallbackLink.className = "youtube-fallback-link";

    fallbackLink.href = youtubeURL;
    fallbackLink.target = "_blank";
    fallbackLink.rel = "noopener noreferrer";

    fallbackLink.textContent = "Watch on YouTube ↗";

    // Build card
    card.appendChild(thumbnailContainer);
    card.appendChild(information);
    card.appendChild(playButton);
    card.appendChild(playerContainer);
    card.appendChild(fallbackLink);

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

        const welcome = document.createElement("div");
        welcome.className = "welcome";

        const heading = document.createElement("h2");
        heading.textContent = "How can I help you today?";

        const description = document.createElement("p");
        description.textContent =
            "Ask me anything or tell me what you want to do.";

        welcome.append(heading, description);
        messages.appendChild(welcome);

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
