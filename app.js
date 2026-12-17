const DATA_SOURCES = {
  part1: "words500.json",
  part2Primary: "words501_1000.json",
  part2Fallback: "words501_100.json"
};

const state = {
  words: [],
  filteredWords: [],
  searchQuery: "",
  range: "all",
  speakingKey: null,
  ttsSupported:
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined",
  preferredVoice: null
};

const elements = {
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  rangeTabs: Array.from(document.querySelectorAll(".range-tab")),
  resultCount: document.getElementById("resultCount"),
  ttsNotice: document.getElementById("ttsNotice"),
  wordList: document.getElementById("wordList"),
  emptyState: document.getElementById("emptyState"),
  errorState: document.getElementById("errorState"),
  errorDetail: document.getElementById("errorDetail")
};

const THEME_KEY = "ekamus-theme";

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const isDark = theme === "dark";
  btn.setAttribute("aria-pressed", String(isDark));
  btn.setAttribute("aria-label", isDark ? "Ganti ke mode terang" : "Ganti ke mode malam");
  btn.title = isDark ? "Ganti ke mode terang" : "Ganti ke mode malam";
  const label = btn.querySelector(".theme-label");
  if (label) label.textContent = isDark ? "Mode terang" : "Mode malam";
}

function initTheme() {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (e) {
      // penyimpanan tidak tersedia; tema tetap berlaku untuk sesi ini
    }
  });
}

function selectEnglishVoice() {
  if (!state.ttsSupported) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!Array.isArray(voices) || voices.length === 0) return null;

  return (
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang === "en-GB") ||
    voices.find((v) => typeof v.lang === "string" && v.lang.toLowerCase().startsWith("en")) ||
    null
  );
}

function initSpeechSynthesis() {
  if (!state.ttsSupported) {
    elements.ttsNotice.textContent = "Suara tidak didukung di browser ini";
    elements.ttsNotice.hidden = false;
    return;
  }

  state.preferredVoice = selectEnglishVoice();
  if (typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", () => {
      state.preferredVoice = selectEnglishVoice();
    });
  }
}

function stopSpeaking() {
  if (state.ttsSupported) {
    window.speechSynthesis.cancel();
  }
  state.speakingKey = null;
  updateActiveSpeakingUI();
}

// key: "<id>:word" atau "<id>:example"; text: teks yang diucapkan
function speakText(key, text, rate) {
  if (!state.ttsSupported || !text) return;

  const isSame = state.speakingKey === key;
  window.speechSynthesis.cancel();

  if (isSame) {
    state.speakingKey = null;
    updateActiveSpeakingUI();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  const voice = state.preferredVoice || selectEnglishVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  } else {
    utterance.lang = "en-US";
  }
  utterance.rate = rate;

  const finish = () => {
    if (state.speakingKey === key) {
      state.speakingKey = null;
      updateActiveSpeakingUI();
    }
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  state.speakingKey = key;
  updateActiveSpeakingUI();
  window.speechSynthesis.speak(utterance);
}

function updateActiveSpeakingUI() {
  const items = elements.wordList.querySelectorAll(".word-item");
  items.forEach((li) => {
    const id = li.dataset.id;
    li.classList.toggle(
      "is-speaking",
      typeof state.speakingKey === "string" && state.speakingKey.startsWith(id + ":")
    );
  });

  const buttons = elements.wordList.querySelectorAll(".speak-btn");
  buttons.forEach((btn) => {
    const active = btn.dataset.key === state.speakingKey;
    btn.classList.toggle("is-speaking", active);
    btn.setAttribute("aria-pressed", String(active));
    const label = btn.querySelector(".speak-label");
    if (label) {
      label.textContent = active ? "Berhenti" : btn.dataset.label;
    }
    btn.setAttribute("aria-label", active ? "Hentikan suara" : btn.dataset.aria);
  });
}

async function fetchJsonWithFallback(primaryUrl, fallbackUrl) {
  const res = await fetch(primaryUrl);
  if (res.ok) {
    return res.json();
  }
  if (fallbackUrl) {
    const fallbackRes = await fetch(fallbackUrl);
    if (fallbackRes.ok) {
      return fallbackRes.json();
    }
  }
  throw new Error(`Tidak dapat memuat ${primaryUrl}`);
}

async function loadVocabulary() {
  try {
    const embedded = window.EKAMUS_DATA;
    const [part1, part2] =
      embedded && Array.isArray(embedded.part1) && Array.isArray(embedded.part2)
        ? [embedded.part1, embedded.part2]
        : await Promise.all([
            fetchJsonWithFallback(DATA_SOURCES.part1, null),
            fetchJsonWithFallback(DATA_SOURCES.part2Primary, DATA_SOURCES.part2Fallback)
          ]);

    const combined = [...part1, ...part2]
      .filter((entry) => entry && typeof entry.word === "string" && typeof entry.meaning === "string")
      .map((entry, index) => ({
        id: typeof entry.id === "number" ? entry.id : index + 1,
        word: entry.word.trim(),
        meaning: entry.meaning.trim(),
        type: typeof entry.type === "string" ? entry.type.trim() : "",
        example: typeof entry.example === "string" ? entry.example.trim() : "",
        exampleMeaning: typeof entry.exampleMeaning === "string" ? entry.exampleMeaning.trim() : ""
      }));

    state.words = combined;
    elements.errorState.hidden = true;
    applyFilters();
  } catch (err) {
    elements.resultCount.textContent = "0 kosakata";
    elements.wordList.innerHTML = "";
    elements.emptyState.hidden = true;
    elements.errorState.hidden = false;
    if (err && err.message) {
      elements.errorDetail.textContent = `Detail: ${err.message}. Pastikan file JSON ada di folder yang sama dan buka melalui local server.`;
    }
  }
}

function matchesRange(item, range) {
  if (range === "1-500") return item.id >= 1 && item.id <= 500;
  if (range === "501-1000") return item.id >= 501 && item.id <= 1000;
  return true;
}

function applyFilters() {
  const query = state.searchQuery.trim().toLowerCase();

  state.filteredWords = state.words.filter((item) => {
    if (!matchesRange(item, state.range)) return false;
    if (!query) return true;
    return (
      item.word.toLowerCase().includes(query) ||
      item.meaning.toLowerCase().includes(query) ||
      String(item.id) === query
    );
  });

  renderList();
  updateResultCount();
}

function updateResultCount() {
  const shown = state.filteredWords.length;
  const total = state.words.length;
  if (state.searchQuery.trim() || state.range !== "all") {
    elements.resultCount.textContent = `Menampilkan ${shown} dari ${total} kosakata`;
  } else {
    elements.resultCount.textContent = `Total ${total} kosakata`;
  }
}

function createSpeakerIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  poly.setAttribute("points", "11 5 6 9 2 9 2 15 6 15 11 19 11 5");

  const path1 = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path1.setAttribute("d", "M15.54 8.46a5 5 0 0 1 0 7.07");

  const path2 = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path2.setAttribute("d", "M19.07 4.93a10 10 0 0 1 0 14.14");

  svg.append(poly, path1, path2);
  return svg;
}

function createSpeakButton({ key, text, rate, label, aria, extraClass }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = extraClass ? `speak-btn ${extraClass}` : "speak-btn";
  btn.disabled = !state.ttsSupported;
  btn.dataset.key = key;
  btn.dataset.label = label;
  btn.dataset.aria = aria;
  btn.setAttribute("aria-pressed", "false");
  btn.setAttribute("aria-label", aria);
  btn.appendChild(createSpeakerIcon());

  const labelSpan = document.createElement("span");
  labelSpan.className = "speak-label";
  labelSpan.textContent = label;
  btn.appendChild(labelSpan);

  btn.addEventListener("click", () => speakText(key, text, rate));
  return btn;
}

function renderList() {
  elements.wordList.innerHTML = "";

  if (state.filteredWords.length === 0) {
    elements.wordList.hidden = true;
    elements.emptyState.hidden = false;
    return;
  }

  elements.emptyState.hidden = true;
  elements.wordList.hidden = false;

  const fragment = document.createDocumentFragment();

  for (const item of state.filteredWords) {
    const li = document.createElement("li");
    li.className = "word-item";
    li.dataset.id = String(item.id);

    const row = document.createElement("div");
    row.className = "word-row";

    const mainDiv = document.createElement("div");
    mainDiv.className = "word-main";

    const idSpan = document.createElement("span");
    idSpan.className = "word-id";
    idSpan.textContent = `#${item.id}`;

    const textsDiv = document.createElement("div");
    textsDiv.className = "word-texts";

    const wordSpan = document.createElement("span");
    wordSpan.className = "word-en";
    wordSpan.textContent = item.word;
    textsDiv.appendChild(wordSpan);

    if (item.type) {
      const typeSpan = document.createElement("span");
      typeSpan.className = "word-type";
      typeSpan.textContent = item.type;
      textsDiv.appendChild(typeSpan);
    }

    const meaningSpan = document.createElement("span");
    meaningSpan.className = "word-id-meaning";
    meaningSpan.textContent = item.meaning;
    textsDiv.appendChild(meaningSpan);

    mainDiv.append(idSpan, textsDiv);

    row.append(
      mainDiv,
      createSpeakButton({
        key: `${item.id}:word`,
        text: item.word,
        rate: 0.95,
        label: "Dengar",
        aria: `Dengarkan pengucapan ${item.word}`
      })
    );
    li.appendChild(row);

    if (item.example) {
      const exampleDiv = document.createElement("div");
      exampleDiv.className = "word-example";

      const exampleTexts = document.createElement("div");
      exampleTexts.className = "example-texts";

      const exampleEn = document.createElement("p");
      exampleEn.className = "example-en";
      exampleEn.textContent = item.example;
      exampleTexts.appendChild(exampleEn);

      if (item.exampleMeaning) {
        const exampleId = document.createElement("p");
        exampleId.className = "example-id";
        exampleId.textContent = item.exampleMeaning;
        exampleTexts.appendChild(exampleId);
      }

      exampleDiv.append(
        exampleTexts,
        createSpeakButton({
          key: `${item.id}:example`,
          text: item.example,
          rate: 0.9,
          label: "Dengar contoh",
          aria: `Dengarkan contoh kalimat untuk ${item.word}`,
          extraClass: "speak-btn-example"
        })
      );
      li.appendChild(exampleDiv);
    }

    fragment.appendChild(li);
  }

  elements.wordList.appendChild(fragment);
  updateActiveSpeakingUI();
}

function bindEvents() {
  elements.searchInput.addEventListener("input", (event) => {
    state.searchQuery = event.target.value;
    elements.clearSearchBtn.hidden = state.searchQuery.length === 0;
    applyFilters();
  });

  elements.clearSearchBtn.addEventListener("click", () => {
    state.searchQuery = "";
    elements.searchInput.value = "";
    elements.clearSearchBtn.hidden = true;
    elements.searchInput.focus();
    applyFilters();
  });

  elements.rangeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const selectedRange = tab.dataset.range;
      if (selectedRange === state.range) return;

      state.range = selectedRange;
      elements.rangeTabs.forEach((t) => {
        const isActive = t === tab;
        t.classList.toggle("is-active", isActive);
        t.setAttribute("aria-selected", String(isActive));
      });

      stopSpeaking();
      applyFilters();
    });
  });
}

initTheme();
initSpeechSynthesis();
bindEvents();
loadVocabulary();