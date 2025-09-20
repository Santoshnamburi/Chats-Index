(() => {
  const EXT_ID = "smart-index-chatgpt";
  const SIDEBAR_ID = `${EXT_ID}-sidebar`;
  const TOGGLE_ID = `${EXT_ID}-toggle`;

  const log = (...args) => console.debug("[SmartIndex]", ...args);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const getConversationId = () => {
    const m = location.pathname.match(/\/c\/([\w-]+)/);
    return m ? m[1] : "page";
  };

  const truncate = (str, n = 160) => {
    if (!str) return "";
    const s = str.replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  };

  // ✅ Selectors for ChatGPT DOM
  const USER_SELECTORS = [
    '[data-message-author-role="user"] .whitespace-pre-wrap',
  ];
  const ASSIST_SELECTORS = [
    '[data-message-author-role="assistant"] .whitespace-pre-wrap',
  ];

  const findAll = (sels) =>
    sels.flatMap((sel) => Array.from(document.querySelectorAll(sel)));
  const isVisible = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const findAssistantAfter = (userNode) => {
    let el = userNode.closest('[data-message-author-role="user"]');
    while (el && (el = el.nextElementSibling)) {
      if (el.matches('[data-message-author-role="assistant"]')) {
        return el.querySelector(".whitespace-pre-wrap");
      }
    }
    return null;
  };

  // Sidebar UI
  const createSidebar = () => {
    if (document.getElementById(SIDEBAR_ID)) return;

    const sidebar = document.createElement("aside");
    sidebar.id = SIDEBAR_ID;
    sidebar.className = "smart-index-sidebar smart-index-collapsed";
    sidebar.innerHTML = `
      <div class="smart-index-header">
        <div class="smart-index-title">Smart Index</div>
        <button id="${EXT_ID}-close" class="smart-index-close">×</button>
      </div>
      <div class="smart-index-search">
        <input id="${EXT_ID}-search" type="text" placeholder="Search prompts ( / )" />
      </div>
      <div id="${EXT_ID}-pinned" class="smart-index-pinned"></div>
      <div id="${EXT_ID}-list" class="smart-index-list"></div>
      <div class="smart-index-footer">Tip: Press <b>/</b> to focus search</div>
    `;
    document.body.appendChild(sidebar);
    // Close button logic
const closeBtn = sidebar.querySelector(`#${EXT_ID}-close`);
if (closeBtn) {
  closeBtn.addEventListener('click', () => {
    sidebar.classList.add('smart-index-collapsed');
    document.body.classList.remove('smart-index-padding');
  });
}

const toggleWrap = document.createElement('div');
toggleWrap.id = TOGGLE_ID;
toggleWrap.className = 'smart-index-toggle';
toggleWrap.innerHTML = `<button>Chats 2</button>`;
document.body.appendChild(toggleWrap);

// Make it draggable
let isDragging = false, offsetX = 0, offsetY = 0;

toggleWrap.addEventListener('mousedown', (e) => {
  isDragging = true;
  offsetX = e.clientX - toggleWrap.getBoundingClientRect().left;
  offsetY = e.clientY - toggleWrap.getBoundingClientRect().top;
  toggleWrap.style.transition = "none"; // disable smooth move while dragging
});

document.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  toggleWrap.style.left = `${e.clientX - offsetX}px`;
  toggleWrap.style.top = `${e.clientY - offsetY}px`;
  toggleWrap.style.right = "auto"; // override default right positioning
});

document.addEventListener('mouseup', () => {
  if (isDragging) {
    isDragging = false;
    toggleWrap.style.transition = "all 0.2s"; // re-enable smooth transitions
    // ✅ Save position so it persists across refresh
    localStorage.setItem("smartIndexPillPos", JSON.stringify({
      left: toggleWrap.style.left,
      top: toggleWrap.style.top
    }));
  }
});

// Load saved position
const savedPos = localStorage.getItem("smartIndexPillPos");
if (savedPos) {
  const { left, top } = JSON.parse(savedPos);
  toggleWrap.style.left = left;
  toggleWrap.style.top = top;
  toggleWrap.style.right = "auto";
}


    toggleWrap.addEventListener("click", () => {
      sidebar.classList.toggle("smart-index-collapsed");
      if (
        !sidebar.classList.contains("smart-index-collapsed") &&
        window.innerWidth >= 1280
      ) {
        document.body.classList.add("smart-index-padding");
      } else {
        document.body.classList.remove("smart-index-padding");
      }
    });

    // Keyboard: "/" focuses search
    document.addEventListener("keydown", (e) => {
      if (
        e.key === "/" &&
        !sidebar.classList.contains("smart-index-collapsed")
      ) {
        e.preventDefault();
        document.getElementById(`${EXT_ID}-search`)?.focus();
      }
    });

    log("✅ Sidebar injected");
  };

  // State
  let currentEntries = [];
  let pinnedSet = new Set();

  const renderList = (entries) => {
    const list = document.getElementById(`${EXT_ID}-list`);
    const pinnedList = document.getElementById(`${EXT_ID}-pinned`);
    if (!list || !pinnedList) return;

    list.innerHTML = "";
    pinnedList.innerHTML = "";

    const makeItem = (item, idx, pinned = false) => {
      const wrapper = document.createElement("div");
      wrapper.className = "smart-index-row";

      const btn = document.createElement("button");
      btn.className = "smart-index-item";
      btn.textContent = `${idx + 1}. ${truncate(item.text)}`;

      btn.addEventListener("click", () => {
        const target = findAssistantAfter(item.node) || item.node;
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.add("smart-index-target-highlight");
          setTimeout(
            () => target.classList.remove("smart-index-target-highlight"),
            1500
          );
        }
        document
          .querySelectorAll(".smart-index-item.active")
          .forEach((el) => el.classList.remove("active"));
        btn.classList.add("active");
      });

      const star = document.createElement("span");
      star.className = "smart-index-star";
      star.innerHTML = pinned ? "⭐" : "☆";
      star.title = pinned ? "Unpin" : "Pin";

      star.addEventListener("click", (e) => {
        e.stopPropagation();
        if (pinnedSet.has(item.text)) {
          pinnedSet.delete(item.text);
        } else {
          pinnedSet.add(item.text);
        }
        renderList(currentEntries); // refresh
      });

      wrapper.appendChild(btn);
      wrapper.appendChild(star);
      return wrapper;
    };

    const pinnedEntries = entries.filter((e) => pinnedSet.has(e.text));
    const normalEntries = entries.filter((e) => !pinnedSet.has(e.text));

    if (pinnedEntries.length) {
      const title = document.createElement("div");
      title.className = "smart-index-section-title";
      title.textContent = "⭐ Pinned";
      pinnedList.appendChild(title);
      pinnedEntries.forEach((e, i) =>
        pinnedList.appendChild(makeItem(e, i, true))
      );
    }

    if (normalEntries.length) {
      normalEntries.forEach((e, i) => list.appendChild(makeItem(e, i)));
    }

    if (!entries.length) {
      list.innerHTML = `<div style="padding:10px;color:#aaa">No prompts found</div>`;
    }
  };

  const collectPrompts = () => {
    const nodes = findAll(USER_SELECTORS).filter(isVisible);
    return nodes.map((n) => ({ node: n, text: n.innerText || "" }));
  };

  const rebuild = () => {
    currentEntries = collectPrompts();
    renderList(currentEntries);
  };

  const setupSearch = () => {
    const input = document.getElementById(`${EXT_ID}-search`);
    if (!input) return;

    input.addEventListener("input", () => {
      const q = input.value.toLowerCase();
      const filtered = currentEntries.filter((e) =>
        e.text.toLowerCase().includes(q)
      );
      renderList(filtered);
    });
  };

  const observeChat = () => {
    const root = document.querySelector("main") || document.body;
    const obs = new MutationObserver(() => {
      if (observeChat._t) clearTimeout(observeChat._t);
      observeChat._t = setTimeout(() => {
        rebuild();
        setupSearch();
      }, 300);
    });
    obs.observe(root, { childList: true, subtree: true, characterData: true });
  };

  const init = async () => {
    if (!document.body) await sleep(100);
    createSidebar();
    rebuild();
    setupSearch();
    observeChat();
    log("✅ Smart Index initialized on", getConversationId());
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
