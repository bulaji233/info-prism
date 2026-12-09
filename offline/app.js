/* ============================================================
   信息棱镜 · 线下测试主持台
   五阶段流程 / 计时 / 翻面 / 私密核查 / 投票 / 双线结算
   ============================================================ */

const EVENTS = window.PRISM_DATA.events;
const SAVE_KEY = "prism-offline-kit-v3";

const ROLE_TABLE = {
  6: { good: 1, bad: 1, neutral: 4 },
  7: { good: 2, bad: 1, neutral: 4 },
  8: { good: 2, bad: 2, neutral: 4 },
  9: { good: 2, bad: 2, neutral: 5 },
  10: { good: 3, bad: 2, neutral: 5 },
};

const STAGES = [
  { n: 1, name: "发牌与基础信息", en: "DEAL" },
  { n: 2, name: "翻面与先行核查", en: "FLIP" },
  { n: 3, name: "竞选与两轮发言", en: "SPEAK" },
  { n: 4, name: "全员私密核查", en: "CHECK" },
  { n: 5, name: "投票与双线结算", en: "VOTE" },
];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function createDefaultState() {
  return {
    eventCode: null,
    playerCount: 8,
    stage: 1,
    truthSide: "A",
    roles: [],
    flipped: [],
    preCheck: null,
    adminSeat: null,
    roundEffects: {
      1: { type: null, seat: null },
      2: { type: null, seat: null },
    },
    spoken: { 1: [], 2: [] },
    privateChecks: {},
    votes: {},
    accusations: {},
    quiz: {},
    checks: {},
    settled: false,
    result: null,
    scores: [],
  };
}

let state = createDefaultState();
let timerState = { total: 0, remaining: 0, running: false, id: null, label: "" };
let toastTimer = null;

/* ---------- 基础工具 ---------- */
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stars(level) {
  const n = Number(level) || 0;
  return "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
}

function seats() {
  return Array.from({ length: state.playerCount }, (_, i) => i + 1);
}

function getEvent() {
  return EVENTS.find((event) => event.code === state.eventCode) || null;
}

function roleOf(seat) {
  return state.roles[seat - 1] || "吃瓜群众";
}

function roleClass(role) {
  if (role === "核查员") return "role-good";
  if (role === "剪辑怪") return "role-bad";
  return "role-neutral";
}

function roleCounts() {
  return {
    good: state.roles.filter((r) => r === "核查员").length,
    bad: state.roles.filter((r) => r === "剪辑怪").length,
    neutral: state.roles.filter((r) => r === "吃瓜群众").length,
  };
}

function isFlipped(num) {
  return state.flipped.includes(String(num));
}

function flipLimit() {
  return 3;
}

const otherSide = (side) => (side === "A" ? "B" : "A");

function truthSide() {
  return state.truthSide === "B" ? "B" : "A";
}

function endingOf(side) {
  const event = getEvent();
  if (!event) return { key: side, title: "", text: "" };
  const found = (event.endings || []).find((item) => item.key === side);
  if (found) return found;
  return side === "A"
    ? { key: "A", title: event.truth_short, text: event.truth }
    : { key: "B", title: event.distort_short, text: event.distort };
}

function cardSideOf(num) {
  return isFlipped(num) ? otherSide(truthSide()) : truthSide();
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatTime(sec) {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("is-show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-show"), 2200);
}

/* ---------- 状态保存 ---------- */
function saveState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    const el = $("#saveStatus");
    if (el) {
      const now = new Date();
      el.textContent = `已自动保存 ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    }
  } catch (err) {
    /* localStorage 不可用时静默 */
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return;
    state = { ...createDefaultState(), ...saved };
    if (state.eventCode && !EVENTS.some((event) => event.code === state.eventCode)) {
      state.eventCode = null;
    }
    if (!ROLE_TABLE[state.playerCount]) state.playerCount = 8;
    if (![1, 2, 3, 4, 5].includes(state.stage)) state.stage = 1;
    if (!["A", "B"].includes(state.truthSide)) state.truthSide = "A";
    state.roundEffects = state.roundEffects || { 1: { type: null, seat: null }, 2: { type: null, seat: null } };
    state.spoken = state.spoken || { 1: [], 2: [] };
    state.checks = state.checks || {};
    state.privateChecks = state.privateChecks || {};
    state.votes = state.votes || {};
    state.accusations = state.accusations || {};
    state.quiz = state.quiz || {};
  } catch (err) {
    state = createDefaultState();
  }
}

/* ---------- 身份 ---------- */
function assignRoles(count, shuffle = false) {
  const cfg = ROLE_TABLE[count] || ROLE_TABLE[8];
  let roles = [
    ...Array(cfg.good).fill("核查员"),
    ...Array(cfg.bad).fill("剪辑怪"),
    ...Array(cfg.neutral).fill("吃瓜群众"),
  ];
  if (shuffle) roles = shuffleArray(roles);
  state.roles = roles;
}

function ensureRoles() {
  if (!Array.isArray(state.roles) || state.roles.length !== state.playerCount) {
    assignRoles(state.playerCount, false);
  }
}

function resetRoundData() {
  state.flipped = [];
  state.preCheck = null;
  state.adminSeat = null;
  state.roundEffects = { 1: { type: null, seat: null }, 2: { type: null, seat: null } };
  state.spoken = { 1: [], 2: [] };
  state.privateChecks = {};
  state.votes = {};
  state.accusations = {};
  state.quiz = {};
  state.checks = {};
  state.settled = false;
  state.result = null;
  state.scores = [];
}

/* ---------- 计时器 ---------- */
function paintTimer() {
  const displays = $$(".timer-display");
  const bars = $$(".timer-bar i");
  const labels = $$(".timer-label");
  if (!displays.length) return;
  const warning = timerState.remaining > 0 && timerState.remaining <= 10;
  const pct = timerState.total > 0 ? (timerState.remaining / timerState.total) * 100 : 0;
  displays.forEach((display) => {
    display.textContent = formatTime(timerState.remaining);
    display.classList.toggle("is-warning", warning);
  });
  bars.forEach((bar) => {
    bar.style.width = `${pct}%`;
  });
  labels.forEach((label) => {
    label.textContent = timerState.label || "TIMER / 计时";
  });
}

function stopTimer() {
  if (timerState.id) clearInterval(timerState.id);
  timerState.id = null;
  timerState.running = false;
}

function setTimer(seconds, label = "") {
  stopTimer();
  timerState.total = Number(seconds) || 0;
  timerState.remaining = Number(seconds) || 0;
  timerState.label = label;
  paintTimer();
}

function startTimer() {
  if (timerState.running || timerState.remaining <= 0) return;
  timerState.running = true;
  timerState.id = setInterval(() => {
    timerState.remaining -= 1;
    if (timerState.remaining <= 0) {
      timerState.remaining = 0;
      stopTimer();
      toast("时间到");
    }
    paintTimer();
  }, 1000);
  paintTimer();
}

function pauseTimer() {
  stopTimer();
  paintTimer();
}

function timerHTML(title, presets) {
  return `
    <div class="timer">
      <div class="timer-top">
        <div>
          <p class="timer-label">${esc(title)}</p>
          <div class="timer-display">${formatTime(timerState.remaining)}</div>
        </div>
        <div class="timer-actions">
          <button class="btn btn-small" type="button" data-action="timer-start">开始</button>
          <button class="btn btn-small" type="button" data-action="timer-pause">暂停</button>
          <button class="btn btn-small" type="button" data-action="timer-reset">归零</button>
        </div>
      </div>
      <div class="timer-bar"><i></i></div>
      <div class="timer-presets">
        ${presets.map(([label, seconds]) => `<button type="button" data-action="timer-preset" data-seconds="${seconds}" data-label="${esc(label)}">${esc(label)}</button>`).join("")}
      </div>
    </div>
  `;
}

/* ---------- 通用片段 ---------- */
function checkItem(stage, index, text) {
  const key = `${stage}-${index}`;
  const done = !!state.checks[key];
  return `
    <label class="check-item ${done ? "is-done" : ""}">
      <input type="checkbox" data-check="${key}" ${done ? "checked" : ""}>
      <span>${esc(text)}</span>
    </label>
  `;
}

function stageHead(kicker, title, desc, badge) {
  return `
    <div class="stage-head">
      <div>
        <p class="stage-kicker">${esc(kicker)}</p>
        <h1>${esc(title)}</h1>
        <p class="stage-desc">${desc}</p>
      </div>
      <span class="stage-badge">${esc(badge)}</span>
    </div>
  `;
}

function stageFooter(prev, next, hint) {
  return `
    <div class="stage-footer">
      <span class="hint">${esc(hint)}</span>
      <div class="actions">
        <button class="btn btn-outline btn-small" type="button" data-action="print">打印本阶段</button>
        ${prev ? `<button class="btn btn-outline btn-small" type="button" data-action="goto" data-stage="${prev}">← 上一阶段</button>` : ""}
        ${next ? `<button class="btn btn-ink btn-small" type="button" data-action="goto" data-stage="${next}">${next === 5 ? "进入投票结算" : "进入阶段" + "一二三四五"[next - 1]} →</button>` : ""}
      </div>
    </div>
  `;
}

function baseCardHTML([code, title, content]) {
  return `
    <article class="card">
      <div class="card-label"><span>基础卡 ${esc(code)}</span><span class="tag tag-green">公有锚点</span></div>
      <h4>${esc(title)}</h4>
      <p>${esc(content)}</p>
    </article>
  `;
}

function extraCardHTML([num, title, front, back, method]) {
  const flipped = isFlipped(num);
  const side = cardSideOf(num);
  const text = side === "A" ? front : back;
  return `
    <article class="card ${flipped ? "is-back" : ""} is-clickable" data-action="flip-card" data-num="${esc(num)}" role="button" tabindex="0" aria-label="附加卡 ${esc(num)} ${side} 面">
      <div class="card-label">
        <span>附加卡 ${esc(num)}</span>
        <span class="tag secret ${flipped ? "tag-red" : "tag-green"}">${side} 面 · ${flipped ? "已翻面" : "起始面"}</span>
      </div>
      <h4>${esc(title)}</h4>
      <p>${esc(text)}</p>
      <div class="card-foot">
        <span class="tag secret ${flipped ? "tag-red" : "tag-gold"}">${flipped ? "与起始面相反" : "双面卡"}</span>
        <span class="inline-hint secret">${flipped ? "点击翻回" : "点击翻面"}</span>
      </div>
    </article>
  `;
}

function roleTableHTML() {
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>座位</th><th>身份（秘密）</th><th>本局能力提示</th></tr></thead>
        <tbody>
          ${seats().map((seat) => {
            const role = roleOf(seat);
            const note = role === "核查员"
              ? "先行溯源 1 次 + 讨论后 1 次，共 2 次私密核查"
              : role === "剪辑怪"
                ? `合计翻恰好 ${flipLimit()} 张；讨论后 1 次假核查伪装`
                : "讨论后 1 次核查；答对 2 道追问争 MVP";
            return `<tr><td class="num">${seat}</td><td class="secret ${roleClass(role)}">${role}</td><td>${note}</td></tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function eventPickerHTML() {
  return `
    <div class="kit-cover">
      <div class="kit-cover-meta"><span>OFFLINE PLAYTEST KIT</span><span>6–10 PLAYERS / 5 STAGES</span></div>
      <img src="assets/logo-ink.png" alt="信息棱镜 THE INFO PRISM" width="1200" height="515">
      <p>课程项目《信息棱镜》· 线下游玩测试主持台</p>
    </div>
    <div class="step">
      <div class="step-head"><span class="step-num">00</span><h3>选择一个事件开始</h3></div>
      <p>每套事件包含 1 张母卡、2 张基础卡、6 张双面附加卡和 2 道核心追问。点击事件卡片即可载入；中途可随时在上方切换。</p>
      <div class="event-picker">
        ${EVENTS.map((event) => `
          <button class="event-option ${state.eventCode === event.code ? "is-active" : ""}" type="button" data-action="select-event" data-code="${event.code}">
            <span class="event-option-cover"><img src="${event.cover}" alt="" width="600" height="836" loading="lazy"></span>
            <span class="code">${event.code} / ${event.orig}</span>
            <h3>${esc(event.name)}</h3>
            <p>${esc(event.hook)}</p>
            <span class="meta">
              ${event.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}
              <span class="tag tag-gold">${stars(event.difficulty)}</span>
            </span>
          </button>
        `).join("")}
      </div>
    </div>
    ${stageFooter(null, null, "先选一套事件；选好后会自动生成 6-10 人的身份配置。")}
  `;
}

/* ---------- 阶段一 ---------- */
function stageOneHTML() {
  const event = getEvent();
  if (!event) return eventPickerHTML();
  const cfg = ROLE_TABLE[state.playerCount] || ROLE_TABLE[8];

  return `
    ${stageHead("STAGE 01 / DEAL", "发牌与亮出两个结局", "主持人公开 2 张基础信息卡，宣读结局 A、B 的表述；随后秘密随机抽取其中一个作为本局真相并记下。重玩同一事件时重新抽取。", "约 5 分钟")}
    <div class="step">
      <div class="step-head"><span class="step-num">01</span><h3>抽取事件母卡与两个结局</h3></div>
      <p>${event.code} · ${event.orig} · ${event.tags.map(esc).join(" / ")} · 推理难度 ${stars(event.difficulty)}</p>
      <div class="truth-grid">
        ${["A", "B"].map((side) => {
          const ending = endingOf(side);
          const active = truthSide() === side;
          return `
            <article class="truth-card ${active ? "is-active" : ""}">
              <div class="truth-card-head"><span>结局 ${side}</span><span class="secret ${active ? "tag-red" : ""}">${active ? "本局真相" : "可能结局"}</span></div>
              <h4>${esc(ending.title)}</h4>
              <p>${esc(ending.text)}</p>
            </article>
          `;
        }).join("")}
      </div>
      <div class="step-actions">
        <button class="btn btn-outline btn-small" type="button" data-action="random-truth">随机抽取本局真相</button>
        <button class="btn btn-outline btn-small" type="button" data-action="set-truth" data-side="A">设为结局 A</button>
        <button class="btn btn-outline btn-small" type="button" data-action="set-truth" data-side="B">设为结局 B</button>
        <button class="btn btn-outline btn-small" type="button" data-action="open-master">主持人查看母卡</button>
        <button class="btn btn-outline btn-small" type="button" data-action="random-event">随机换一个事件</button>
      </div>
      <p class="inline-hint secret">当前本局真相：结局 ${truthSide()} · 仅主持人可见；先宣读两个结局，再抽取。</p>
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">02</span><h3>公开 2 张基础信息卡</h3></div>
      <p>开局公开摆在桌面中央，成为全员公有知识，不可篡改。</p>
      <div class="card-grid">${event.base.map(baseCardHTML).join("")}</div>
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">03</span><h3>秘密分发身份牌</h3></div>
      <p>${state.playerCount} 人局：核查员 ${cfg.good} 人 · 剪辑怪 ${cfg.bad} 人 · 吃瓜群众 ${cfg.neutral} 人。分发后玩家互不知晓身份。</p>
      <div class="step-actions">
        <button class="btn btn-outline btn-small" type="button" data-action="shuffle-roles">随机洗牌身份</button>
        <span class="inline-hint">可用“主持遮罩”快速隐藏身份表</span>
      </div>
      ${roleTableHTML()}
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">04</span><h3>本阶段检查</h3></div>
      <div class="checklist">
        ${checkItem(1, 1, "母卡已抽出并由主持人留存")}
        ${checkItem(1, 2, "已宣读结局 A、B 并秘密抽取本局真相")}
        ${checkItem(1, 3, "2 张基础卡已公开")}
        ${checkItem(1, 4, "身份牌已秘密分发，玩家未公开身份")}
        ${checkItem(1, 5, "已说明本局人数与私密核查次数")}
      </div>
    </div>

    ${timerHTML("阶段一计时", [["发牌 3:00", 180], ["身份 2:00", 120]])}
    ${stageFooter(null, 2, "阶段一结束后，进入阶段二：六张附加卡摆到本局真相一侧，由剪辑怪合计翻恰好 3 张。")}
  `;
}

/* ---------- 阶段二 ---------- */
function preCheckHTML() {
  const event = getEvent();
  if (state.preCheck) {
    const tampered = state.preCheck.result === "tampered";
    return `
      <div class="result-banner secret">
        <b>${tampered ? "已被翻面" : "起始面未改"}</b>
        <span>核查卡号 ${state.preCheck.card} · 结果不公开</span>
      </div>
      <p class="inline-hint">已记录本次先行溯源。请不要向全场公布核查对象和结果。</p>
    `;
  }
  return `
    <div class="step-actions">
      <select id="precheckCard" aria-label="选择先行核查的卡号">
        ${event.extra.map(([num, title]) => `<option value="${esc(num)}">${esc(num)} 号 · ${esc(title)}</option>`).join("")}
      </select>
      <button class="btn btn-ink btn-small" type="button" data-action="precheck-open">打开私密核查</button>
    </div>
    <p class="inline-hint">核查员全局限时 2 次：本阶段先行 1 次，讨论结束后再加 1 次。</p>
  `;
}

function stageTwoHTML() {
  const event = getEvent();
  if (!event) return eventPickerHTML();
  return `
    ${stageHead("STAGE 02 / FLIP", "翻面与先行核查", "先把 6 张附加卡全部摆到本局真相一侧；剪辑怪闭眼协商后，合计翻恰好 3 张到另一面。随后全员睁眼，2 张基础卡 + 6 张附加卡一次性摆放为公有知识。", "约 9 分钟")}
    <div class="step">
      <div class="step-head"><span class="step-num">01</span><h3>展示 6 张附加信息卡</h3></div>
      <p>先全部摆到本局真相一侧（当前：结局 ${truthSide()}）。点击卡片可翻到另一面；同局合计恰好翻 ${flipLimit()} 张，其余至少 ${6 - flipLimit()} 张保持起始面作为交叉比对锚点。</p>
      <div class="card-grid">${event.extra.map(extraCardHTML).join("")}</div>
      <div class="step-actions">
        <button class="btn btn-outline btn-small" type="button" data-action="present-cards">展示给玩家</button>
        <button class="btn btn-outline btn-small" type="button" data-action="random-flip">随机翻 ${flipLimit()} 张</button>
        <button class="btn btn-outline btn-small" type="button" data-action="reset-flip">全部翻回起始面</button>
        <span class="inline-hint secret">已翻面 ${state.flipped.length} / ${flipLimit()}</span>
      </div>
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">02</span><h3>核查员【先行溯源】</h3></div>
      <p>在竞选管理员与第一轮发言开始前，核查员单独指定 1 张附加信息卡。主持人只向该核查员一人回复“起始面未改”或“已被翻面”。</p>
      ${preCheckHTML()}
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">03</span><h3>本阶段检查</h3></div>
      <div class="checklist">
        ${checkItem(2, 1, "6 张附加卡已全部展示")}
        ${checkItem(2, 2, "剪辑怪已闭眼协商并合计翻恰好 " + flipLimit() + " 张")}
        ${checkItem(2, 3, "2 基础 + 6 附加已整齐摆放为公有知识")}
        ${checkItem(2, 4, "核查员已完成先行溯源，结果未公开")}
      </div>
    </div>

    ${timerHTML("阶段二计时", [["展示 2:00", 120], ["翻面 3:00", 180], ["摆放 1:00", 60], ["先行核查 3:00", 180]])}
    ${stageFooter(1, 3, "阶段二结束后，进入阶段三：竞选管理员，进行两轮 45 秒轮流发言。")}
  `;
}

/* ---------- 阶段三 ---------- */
function effectText(round) {
  const eff = state.roundEffects[round];
  if (!eff || !eff.type || !eff.seat) return "本轮尚未发动【禁言】或【加言】。";
  return `本轮${eff.type === "mute" ? "禁言" : "加言"}：${eff.seat} 号玩家${eff.type === "mute" ? "（失去本轮发言机会）" : "（本轮额外多发言 1 次）"}。`;
}

function seatGridHTML(round) {
  const eff = state.roundEffects[round] || {};
  return `
    <div class="seat-grid">
      ${seats().map((seat) => {
        const muted = eff.type === "mute" && eff.seat === seat;
        const boosted = eff.type === "boost" && eff.seat === seat;
        const spoken = (state.spoken[round] || []).includes(seat);
        return `
          <button class="seat ${muted ? "is-muted" : ""} ${boosted ? "is-boosted" : ""} ${spoken ? "is-done" : ""}" type="button" data-action="toggle-seat" data-round="${round}" data-seat="${seat}" aria-pressed="${spoken}">
            <b>${seat}</b>
            <span>${muted ? "禁言" : boosted ? "加言" : spoken ? "已发言" : "未发言"}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function roundHTML(round) {
  return `
    <div class="step">
      <div class="step-head"><span class="step-num">0${round + 1}</span><h3>第 ${round} 轮轮流发言</h3></div>
      <p>管理员从【禁言】或【加言】中二选一发动；玩家按座位顺序发言，每人限 45 秒。第一轮聚焦“我看到了什么”，第二轮聚焦“哪里对不上”。</p>
      <div class="step-actions">
        <select id="effectSeat${round}" aria-label="选择第 ${round} 轮禁言或加言对象">
          <option value="">选择对象</option>
          ${seats().map((seat) => `<option value="${seat}">${seat} 号玩家</option>`).join("")}
        </select>
        <button class="btn btn-outline btn-small" type="button" data-action="effect" data-round="${round}" data-type="mute">禁言</button>
        <button class="btn btn-outline btn-small" type="button" data-action="effect" data-round="${round}" data-type="boost">加言</button>
        <button class="btn btn-outline btn-small" type="button" data-action="clear-effect" data-round="${round}">清除</button>
      </div>
      <p class="inline-hint">${esc(effectText(round))}</p>
      ${seatGridHTML(round)}
      ${timerHTML(`第 ${round} 轮计时`, [["本轮 6:00", 360], ["单人 0:45", 45]])}
    </div>
  `;
}

function stageThreeHTML() {
  if (!getEvent()) return eventPickerHTML();
  return `
    ${stageHead("STAGE 03 / SPEAK", "竞选管理员与两轮发言", "有意竞选者每人 15 秒自荐，全员公开举手选出 1 名管理员；平票由主持人抽签。管理员每轮发言前二选一发动【禁言】或【加言】，玩家按座位顺序进行两轮 45 秒发言。", "约 15 分钟")}
    <div class="step">
      <div class="step-head"><span class="step-num">01</span><h3>竞选本局管理员</h3></div>
      <p>自荐 15 秒 → 全员公开举手 → 平票由主持人随机抽签。管理员负责调节话语分配秩序。</p>
      <div class="step-actions">
        <select id="adminSeat" aria-label="选择管理员">
          <option value="">选择管理员</option>
          ${seats().map((seat) => `<option value="${seat}" ${state.adminSeat === seat ? "selected" : ""}>${seat} 号玩家</option>`).join("")}
        </select>
        <button class="btn btn-ink btn-small" type="button" data-action="set-admin">确认管理员</button>
        <button class="btn btn-outline btn-small" type="button" data-action="random-admin">随机抽签</button>
      </div>
      <p class="inline-hint">${state.adminSeat ? `本局管理员：${state.adminSeat} 号玩家` : "尚未选出管理员。"}</p>
    </div>

    ${roundHTML(1)}
    ${roundHTML(2)}

    <div class="step">
      <div class="step-head"><span class="step-num">04</span><h3>本阶段检查</h3></div>
      <div class="checklist">
        ${checkItem(3, 1, "管理员已选出")}
        ${checkItem(3, 2, "第一轮禁言/加言已宣布")}
        ${checkItem(3, 3, "第一轮 45 秒发言已完成")}
        ${checkItem(3, 4, "第二轮禁言/加言已宣布")}
        ${checkItem(3, 5, "第二轮 45 秒发言已完成")}
      </div>
    </div>

    ${timerHTML("阶段三计时", [["竞选 3:00", 180], ["第一轮 6:00", 360], ["第二轮 6:00", 360]])}
    ${stageFooter(2, 4, "两轮发言结束后，进入阶段四：全员单独私密核查，结果绝对保密。")}
  `;
}

/* ---------- 阶段四 ---------- */
function privateRecordsHTML() {
  const entries = Object.entries(state.privateChecks);
  if (!entries.length) return `<p class="inline-hint">还没有核查记录。</p>`;
  return `
    <div class="table-wrap secret">
      <table class="data-table">
        <thead><tr><th>座位</th><th>核查卡号</th><th>主持人回复</th></tr></thead>
        <tbody>
          ${entries.map(([seat, rec]) => `
            <tr>
              <td class="num">${seat}</td>
              <td class="num">${esc(rec.card)}</td>
              <td class="${rec.result === "tampered" ? "role-bad" : "role-good"}">${rec.result === "tampered" ? "已被翻面" : "起始面未改"}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function stageFourHTML() {
  if (!getEvent()) return eventPickerHTML();
  const done = Object.keys(state.privateChecks).length;
  return `
    ${stageHead("STAGE 04 / CHECK", "全员单独私密核查", "两轮发言全部结束后，不再公开辩论。所有玩家各自秘密指定桌面上的 1 张附加信息卡编号；主持人仅向该玩家一人回复“起始面未改”或“已被翻面”。结果绝对保密。", "约 5 分钟")}
    <div class="step">
      <div class="step-head"><span class="step-num">01</span><h3>逐位玩家单独核查</h3></div>
      <p>点击座位打开私密核查面板，确认只有该玩家本人能看到屏幕。已核查 ${done} / ${state.playerCount} 人。</p>
      <div class="seat-grid">
        ${seats().map((seat) => {
          const rec = state.privateChecks[seat];
          return `
            <button class="seat ${rec ? "is-done" : ""}" type="button" data-action="open-private" data-seat="${seat}">
              <b>${seat}</b>
              <span>${rec ? "已核查" : "待核查"}</span>
            </button>
          `;
        }).join("")}
      </div>
      <div class="step-actions">
        <button class="btn btn-outline btn-small" type="button" data-action="toggle-records">${state.showRecords ? "隐藏主持人记录" : "主持人查看记录"}</button>
      </div>
      ${state.showRecords ? privateRecordsHTML() : `<p class="inline-hint">记录默认隐藏，避免玩家看到。主持人可随时切换查看。</p>`}
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">02</span><h3>本阶段检查</h3></div>
      <div class="checklist">
        ${checkItem(4, 1, "全员已完成单独私密核查")}
        ${checkItem(4, 2, "主持人已逐一私下回复")}
        ${checkItem(4, 3, "未向全场公布任何人的查询对象和结果")}
      </div>
    </div>

    ${timerHTML("阶段四计时", [["核查 3:00", 180], ["回复 2:00", 120]])}
    ${stageFooter(3, 5, "核查完成后立即进入阶段五：匿名投票、2 道核心追问与双线结算。")}
  `;
}

/* ---------- 阶段五 ---------- */
function selectHTML(kind, seat, options, value) {
  return `
    <select data-ballot="${kind}" data-seat="${seat}" aria-label="${kind} 座位 ${seat}">
      <option value="">—</option>
      ${options.map(([val, label]) => `<option value="${esc(val)}" ${String(value) === String(val) ? "selected" : ""}>${esc(label)}</option>`).join("")}
    </select>
  `;
}

function ballotTableHTML() {
  return `
    <div class="table-wrap">
      <table class="data-table ballot-table">
        <thead>
          <tr><th>座位</th><th>本局结局</th><th>指认 1</th><th>指认 2</th><th>Q1</th><th>Q2</th></tr>
        </thead>
        <tbody>
          ${seats().map((seat) => {
            const neutral = roleOf(seat) === "吃瓜群众";
            const vote = state.votes[seat] || "";
            const acc = state.accusations[seat] || [];
            const others = seats().filter((s) => s !== seat).map((s) => [s, `${s} 号`]);
            return `
              <tr>
                <td class="num">${seat}</td>
                <td>${selectHTML("vote", seat, [["A", "结局 A"], ["B", "结局 B"]], vote)}</td>
                <td>${selectHTML("accuse1", seat, others, acc[0] || "")}</td>
                <td>${selectHTML("accuse2", seat, others, acc[1] || "")}</td>
                <td>${neutral ? `<input type="checkbox" data-quiz="q1" data-seat="${seat}" ${state.quiz[seat]?.q1 ? "checked" : ""} aria-label="座位 ${seat} 第 1 题答对">` : `<span class="inline-hint">—</span>`}</td>
                <td>${neutral ? `<input type="checkbox" data-quiz="q2" data-seat="${seat}" ${state.quiz[seat]?.q2 ? "checked" : ""} aria-label="座位 ${seat} 第 2 题答对">` : `<span class="inline-hint">—</span>`}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function resultHTML() {
  const r = state.result;
  if (!r) return "";
  const sorted = [...state.scores].sort((a, b) => b.score - a.score);
  const mvp = sorted[0];
  const abstain = state.playerCount - r.truthVotes - r.distortVotes;
  return `
    <div class="result-banner">
      <b>${r.camp === "平局" ? "平局 · 主持人裁决" : `${r.camp}获胜`}</b>
      <span>结局 ${r.truthSide} ${r.truthVotes} 票 · 另一结局 ${r.distortVotes} 票 · 未填 ${abstain} 票</span>
    </div>
    <div class="table-wrap">
      <table class="scoreboard">
        <thead>
          <tr><th>排名</th><th>座位</th><th>身份</th><th>投票</th><th>指认</th><th>追问</th><th>得分</th></tr>
        </thead>
        <tbody>
          ${sorted.map((row, i) => `
            <tr class="${row.seat === mvp.seat ? "is-mvp" : ""}">
              <td class="num">${i + 1}</td>
              <td class="num">${row.seat}</td>
              <td class="${roleClass(row.role)}">${row.role}</td>
              <td>${row.vote === r.truthSide ? `结局 ${r.truthSide}（真相）` : row.vote ? `结局 ${row.vote}` : "未填"}</td>
              <td>${row.acc.length ? `${row.acc.join(" / ")} 号${row.correctAccuse ? " ✓" : ""}` : "—"}</td>
              <td>${(row.q1 ? 1 : 0) + (row.q2 ? 1 : 0)} / 2</td>
              <td class="num total ${row.score >= 0 ? "plus" : "minus"}">${row.score > 0 ? "+" : ""}${row.score}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
    <p class="side-note">MVP：${mvp.seat} 号玩家 · ${mvp.score} 分。轻量测试版按简化口径计分：剪辑怪以“另一结局票数 + 是否被指认”结算；核查员与吃瓜群众的指认分按正确人数累计（最多 2 人）。完整规则以机制说明书为准。</p>
  `;
}

function stageFiveHTML() {
  const event = getEvent();
  if (!event) return eventPickerHTML();
  const truth = seats().filter((s) => state.votes[s] === truthSide()).length;
  const distort = seats().filter((s) => state.votes[s] && state.votes[s] !== truthSide()).length;

  return `
    ${stageHead("STAGE 05 / VOTE", "匿名投票、核心追问与双线结算", "核验完成即刻投票，不留额外扯皮时间。逐位玩家填写：① 认定的本局结局（A/B）；② 怀疑的剪辑怪 1–2 人。吃瓜群众加答 2 道核心追问。", "约 12 分钟")}
    <div class="step">
      <div class="step-head"><span class="step-num">01</span><h3>逐位记录匿名投票</h3></div>
      <p>投票对玩家匿名，主持人逐张收集后录入。结局 ${truthSide()} ${truth} 票 · 另一结局 ${distort} 票 · 未填 ${state.playerCount - truth - distort} 票。</p>
      ${ballotTableHTML()}
      <div class="step-actions">
        <button class="btn btn-outline btn-small" type="button" data-action="clear-votes">清空投票</button>
        <button class="btn btn-outline btn-small" type="button" data-action="open-master">查看母卡与 2 道追问</button>
      </div>
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">02</span><h3>双线结算</h3></div>
      <p>第一步判定阵营胜负：多数票选中本局真相（结局 ${truthSide()}）则核查员阵营获胜，多数票选中另一结局则剪辑怪阵营获胜。第二步按角色核算个人得分，评出 MVP。</p>
      <div class="step-actions">
        <button class="btn btn-red btn-small" type="button" data-action="settle">结算本局</button>
        <button class="btn btn-outline btn-small" type="button" data-action="copy-record">复制本局记录</button>
      </div>
      ${state.settled ? resultHTML() : `<p class="inline-hint">填写完投票后点击“结算本局”。</p>`}
    </div>

    <div class="step">
      <div class="step-head"><span class="step-num">03</span><h3>课程复盘</h3></div>
      <p>翻开事件母卡，将所有被翻面的附加卡翻回起始面，公布 2 道核心追问的正确答案与解析；带全员对比“起始面 / 另一面 / 私密核查如何打破盲从 / 管理员话语权”。</p>
      <div class="checklist">
        ${checkItem(5, 1, "匿名投票已统计")}
        ${checkItem(5, 2, "阵营胜负已判定")}
        ${checkItem(5, 3, "个人得分与 MVP 已核算")}
        ${checkItem(5, 4, "2 道核心追问已复盘")}
      </div>
    </div>

    ${timerHTML("阶段五计时", [["投票 3:00", 180], ["阵营 2:00", 120], ["得分 2:00", 120], ["复盘 5:00", 300]])}
    ${stageFooter(4, null, "复盘结束后可“复制本局记录”留档，或“重置本局”开始下一场。")}
  `;
}

/* ---------- 侧栏 ---------- */
function renderSidebar() {
  const event = getEvent();
  const sideEvent = $("#sideEvent");
  const sideRoles = $("#sideRoles");
  const sideStatus = $("#sideStatus");
  const cfg = ROLE_TABLE[state.playerCount] || ROLE_TABLE[8];

  sideEvent.innerHTML = `
    <h3>EVENT / 本局事件</h3>
    ${event ? `
      <img class="side-event-cover" src="${event.cover}" alt="" width="600" height="836" loading="lazy">
      <p class="side-event-code">${event.code} / ${event.orig}</p>
      <p class="side-event-name">${esc(event.name)}</p>
      <div class="side-event-meta">${event.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}<span class="tag tag-gold">${stars(event.difficulty)}</span></div>
      <p class="side-note">${esc(event.hook)}</p>
    ` : `<p class="side-note">尚未选择事件。请在上方事件下拉或阶段一的事件卡中选择一套。</p>`}
  `;

  sideRoles.innerHTML = `
    <h3>ROLES / 身份配置</h3>
    <div class="side-list">
      <div class="side-list-item"><span>玩家人数</span><b>${state.playerCount} 人</b></div>
      <div class="side-list-item"><span>核查员</span><b class="secret role-good">${cfg.good} 人</b></div>
      <div class="side-list-item"><span>剪辑怪</span><b class="secret role-bad">${cfg.bad} 人</b></div>
      <div class="side-list-item"><span>吃瓜群众</span><b class="secret role-neutral">${cfg.neutral} 人</b></div>
      <div class="side-list-item"><span>已翻面</span><b>${state.flipped.length} / ${flipLimit()} 张</b></div>
      <div class="side-list-item"><span>私密核查</span><b>${Object.keys(state.privateChecks).length} / ${state.playerCount} 人</b></div>
    </div>
    <p class="side-note secret">座位身份：${seats().map((s) => `${s} ${roleOf(s)}`).join(" · ")}</p>
    <p class="mask-hint">点击顶部“主持遮罩”可快速模糊身份与秘密信息。</p>
  `;

  sideStatus.innerHTML = `
    <h3>STATUS / 本局状态</h3>
    <div class="side-list">
      <div class="side-list-item"><span>当前阶段</span><b>${state.stage} / 5 · ${STAGES[state.stage - 1].name}</b></div>
      <div class="side-list-item"><span>管理员</span><b>${state.adminSeat ? `${state.adminSeat} 号` : "未选出"}</b></div>
      <div class="side-list-item"><span>本局真相</span><b class="secret">结局 ${truthSide()}</b></div>
      <div class="side-list-item"><span>先行核查</span><b>${state.preCheck ? `${state.preCheck.card} 号 · ${state.preCheck.result === "tampered" ? "已翻面" : "起始面"}` : "未使用"}</b></div>
      <div class="side-list-item"><span>投票</span><b>${state.settled ? `结局 ${state.result.truthSide} ${state.result.truthVotes} / 另一结局 ${state.result.distortVotes}` : "未结算"}</b></div>
      <div class="side-list-item"><span>阵营</span><b>${state.settled ? state.result.camp : "—"}</b></div>
      <div class="side-list-item"><span>MVP</span><b>${state.settled && state.scores.length ? `${[...state.scores].sort((a, b) => b.score - a.score)[0].seat} 号` : "—"}</b></div>
    </div>
    <p class="side-note">本页为线下主持台，不是单人体验版；所有投票与核查结果仅主持人可见。</p>
  `;
}

/* ---------- 渲染 ---------- */
function renderHeader() {
  const eventSelect = $("#eventSelect");
  const playerCountSelect = $("#playerCountSelect");
  if (eventSelect) {
    eventSelect.innerHTML = `<option value="">选择事件…</option>${EVENTS.map((event) => `<option value="${event.code}">${event.code} ${esc(event.name)}</option>`).join("")}`;
    eventSelect.value = state.eventCode || "";
  }
  if (playerCountSelect) {
    playerCountSelect.innerHTML = [6, 7, 8, 9, 10].map((n) => `<option value="${n}">${n} 人</option>`).join("");
    playerCountSelect.value = String(state.playerCount);
  }
  const maskBtn = $("#btnMask");
  if (maskBtn) {
    maskBtn.classList.toggle("is-on", document.querySelector(".app").classList.contains("is-masked"));
    maskBtn.setAttribute("aria-pressed", String(document.querySelector(".app").classList.contains("is-masked")));
  }
}

function renderStageNav() {
  const nav = $("#stageNav");
  if (!nav) return;
  nav.innerHTML = STAGES.map((stage) => {
    const active = state.stage === stage.n;
    const done = state.stage > stage.n;
    return `
      <button class="stage-step ${active ? "is-active" : ""} ${done ? "is-done" : ""}" type="button" data-action="goto" data-stage="${stage.n}">
        <span class="num">${done ? "✓" : stage.n}</span>
        <span class="label"><b>${stage.name}</b><span>${stage.en}</span></span>
      </button>
    `;
  }).join("");
  const activeStep = nav.querySelector(".stage-step.is-active");
  if (activeStep) {
    nav.scrollLeft = activeStep.offsetLeft - nav.clientWidth / 2 + activeStep.clientWidth / 2;
  }
}

function renderStage() {
  const panel = $("#stagePanel");
  if (!panel) return;
  const html = state.stage === 1
    ? stageOneHTML()
    : state.stage === 2
      ? stageTwoHTML()
      : state.stage === 3
        ? stageThreeHTML()
        : state.stage === 4
          ? stageFourHTML()
          : stageFiveHTML();
  panel.innerHTML = html;
  paintTimer();
}

function render() {
  ensureRoles();
  renderHeader();
  renderStageNav();
  renderStage();
  renderSidebar();
  saveState();
}

/* ---------- 弹层 ---------- */
function openModal(title, body, kicker = "HOST ONLY / 仅主持人可见") {
  const modal = $("#modal");
  $("#modalTitle").textContent = title;
  $("#modalKicker").textContent = kicker;
  $("#modalBody").innerHTML = body;
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  const modal = $("#modal");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function openMasterModal() {
  const event = getEvent();
  if (!event) {
    toast("请先选择事件");
    return;
  }
  openModal(`事件母卡 · ${event.code}`, `
    <div class="modal-warning">以下包含两个可能结局与本局真相。请勿让玩家看到屏幕；复盘时再公布。</div>
    <p><b>${esc(event.name)}</b> · ${event.orig} · ${event.tags.map(esc).join(" / ")}</p>
    <h3>谣言手法</h3><p>${esc(event.method)}</p>
    <h3>客观事实</h3><ul>${event.facts.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
    <h3>当事人主观感受</h3><ul>${event.feelings.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
    <h3>容易被放大的情绪点</h3><ul>${event.triggers.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
    <h3>两个可能结局</h3>
    ${["A", "B"].map((side) => {
      const ending = endingOf(side);
      return `<div class="modal-ending ${truthSide() === side ? "is-active" : ""}">
        <h4>结局 ${side}${truthSide() === side ? " · 本局真相" : ""}</h4>
        <p><b>${esc(ending.title)}</b></p>
        <p>${esc(ending.text)}</p>
      </div>`;
    }).join("")}
    <h3>核心追问</h3>
    <div class="modal-question"><b>Q1 · ${esc(event.q1)}</b></div>
    <div class="modal-question"><b>Q2 · ${esc(event.q2)}</b></div>
    <h3>参考解析</h3><p>${esc(event.analysis)}</p>
    <h3>核心追问选择题与答案</h3>
    ${event.quiz.map((quiz, index) => `
      <div class="modal-question">
        <b>Q${index + 1} · ${esc(quiz.q)}</b>
        ${quiz.options.map((option, i) => `<p style="margin-top:4px;padding-left:16px;color:${i === quiz.answer ? "#2e7d6b" : "#3a3b40"}">${String.fromCharCode(65 + i)}. ${esc(option)}${i === quiz.answer ? " ✓" : ""}</p>`).join("")}
        <span>解析：${esc(quiz.explain)}</span>
      </div>
    `).join("")}
  `);
}

function openHelpModal() {
  openModal("规则速查 · 五阶段", `
    <h3>阶段一 · 发牌与两个结局</h3>
    <p>主持人公开 2 张基础卡，宣读结局 A、B，秘密随机抽取其一作为本局真相；按人数秘密分发身份牌。</p>
    <h3>阶段二 · 翻面与先行核查</h3>
    <p>六张附加卡先全部摆到本局真相一侧；全体剪辑怪合计翻恰好 3 张到另一面；核查员在竞选前单独核查 1 张。</p>
    <h3>阶段三 · 竞选与两轮发言</h3>
    <p>15 秒自荐选出管理员；管理员每轮二选一发动【禁言】或【加言】；两轮各 45 秒。</p>
    <h3>阶段四 · 全员私密核查</h3>
    <p>每位玩家秘密指定 1 张附加卡；核查员累计 2 次（阶段二已用 1 次），其余玩家累计 1 次。主持人单独回复，结果不公开。</p>
    <h3>阶段五 · 投票与双线结算</h3>
    <p>匿名填写结局 A/B + 指认 1–2 名剪辑怪；吃瓜群众加答 2 道追问；先判阵营，再算个人分与 MVP。</p>
    <h3>轻量版计分口径</h3>
    <p>核查员：本局真相 +3 / 指认正确 +2 分/人 / 另一结局 -2；剪辑怪：每张另一结局票 +1，未被指认 +4，被指认 -3；吃瓜群众：本局真相 +2 / 每题 +1 / 指认正确 +2 分/人 / 另一结局 -2。完整规则以机制说明书为准。</p>
    <h3>主持提示</h3>
    <ul>
      <li>所有投票、核查、身份信息仅主持人可见，可用顶部“主持遮罩”快速隐藏。</li>
      <li>“打印本阶段”可把当前阶段说明与卡片打印出来，供线下使用。</li>
      <li>本局自动保存在浏览器本地；换设备或清缓存后不会保留。</li>
    </ul>
  `);
}

function openPresentationModal() {
  const event = getEvent();
  if (!event) return;
  openModal("附加信息卡 · 公有展示", `
    <div class="modal-warning">请将屏幕转向玩家。当前视图只展示 6 张附加卡的公开面。</div>
    <div class="presentation-grid">
      ${event.extra.map(([num, title, front, back]) => {
        const side = cardSideOf(num);
        return `
          <article class="presentation-card">
            <div class="presentation-head"><span>附加卡 ${esc(num)}</span><span>公开面</span></div>
            <h4>${esc(title)}</h4>
            <p>${esc(side === "A" ? front : back)}</p>
          </article>
        `;
      }).join("")}
    </div>
    <p class="side-note">同局合计恰好翻 ${flipLimit()} 张，其余 ${6 - flipLimit()} 张保持起始面，作为交叉比对锚点。</p>
  `, "PUBLIC VIEW / 玩家可见");
}

function openResetModal() {
  openModal("重置本局？", `
    <div class="modal-warning">所有翻面、私密核查、投票与得分记录都会被清空，事件选择也会回到初始状态。此操作不可撤销。</div>
    <div class="step-actions">
      <button class="btn btn-red" type="button" data-action="reset-confirm">确认重置</button>
      <button class="btn btn-outline" type="button" data-close>取消</button>
    </div>
  `);
}

/* ---------- 私密核查 ---------- */
function openPreCheckModal() {
  const event = getEvent();
  if (!event) return;
  openModal("核查员 · 先行溯源", `
    <div class="modal-warning">请确认只有核查员本人能看到屏幕。核查结果不公开，也不会暴露谁发起过核查。</div>
    <p>选择要核查的附加信息卡编号：</p>
    <div class="step-actions">
      <select id="precheckCard" aria-label="选择先行核查卡号">
        ${event.extra.map(([num, title]) => `<option value="${esc(num)}">${esc(num)} 号 · ${esc(title)}</option>`).join("")}
      </select>
      <button class="btn btn-ink btn-small" type="button" data-action="precheck-reveal">查看结果</button>
    </div>
    <div id="precheckResult"></div>
  `);
}

function revealPreCheck() {
  const card = $("#precheckCard")?.value;
  if (!card) return;
  const tampered = isFlipped(card);
  const result = tampered ? "tampered" : "clean";
  $("#precheckResult").innerHTML = `
    <div class="result-banner">
      <b>${tampered ? "已被翻面" : "起始面未改"}</b>
      <span>核查卡号 ${esc(card)}</span>
    </div>
    <button class="btn btn-ink btn-small" type="button" data-action="precheck-confirm" data-card="${esc(card)}" data-result="${result}">确认并记录</button>
  `;
}

function openPrivateModal(seat) {
  const event = getEvent();
  if (!event) return;
  openModal(`玩家 ${seat} · 单独私密核查`, `
    <div class="modal-warning">请确认只有玩家 ${seat} 本人能看到屏幕。主持人只回复这一位玩家，不向全场公布。</div>
    <p>选择要核查的附加信息卡编号：</p>
    <div class="step-actions">
      <select id="privateCard" aria-label="选择私密核查卡号">
        ${event.extra.map(([num, title]) => `<option value="${esc(num)}">${esc(num)} 号 · ${esc(title)}</option>`).join("")}
      </select>
      <button class="btn btn-ink btn-small" type="button" data-action="private-reveal" data-seat="${seat}">查看结果</button>
    </div>
    <div id="privateResult"></div>
  `);
}

function revealPrivate(seat) {
  const card = $("#privateCard")?.value;
  if (!card) return;
  const tampered = isFlipped(card);
  const result = tampered ? "tampered" : "clean";
  $("#privateResult").innerHTML = `
    <div class="result-banner">
      <b>${tampered ? "已被翻面" : "起始面未改"}</b>
      <span>玩家 ${seat} · 核查卡号 ${esc(card)}</span>
    </div>
    <button class="btn btn-ink btn-small" type="button" data-action="private-confirm" data-seat="${seat}" data-card="${esc(card)}" data-result="${result}">确认并记录</button>
  `;
}

/* ---------- 结算 ---------- */
function settleGame() {
  const event = getEvent();
  if (!event) return;
  const truthSideNow = truthSide();
  const truthVotes = seats().filter((seat) => state.votes[seat] === truthSideNow).length;
  const distortVotes = seats().filter((seat) => state.votes[seat] && state.votes[seat] !== truthSideNow).length;
  if (truthVotes + distortVotes === 0) {
    toast("请先填写至少一张投票");
    return;
  }
  const camp = truthVotes > distortVotes ? "核查员阵营" : distortVotes > truthVotes ? "剪辑怪阵营" : "平局";
  const badSeats = seats().filter((seat) => roleOf(seat) === "剪辑怪");

  const scores = seats().map((seat) => {
    const role = roleOf(seat);
    const vote = state.votes[seat] || "";
    const acc = state.accusations[seat] || [];
    const correctHits = acc.filter((target) => badSeats.includes(target)).length;
    const correctAccuse = correctHits > 0;
    const q1 = !!state.quiz[seat]?.q1;
    const q2 = !!state.quiz[seat]?.q2;
    let score = 0;

    if (role === "核查员") {
      if (vote === truthSideNow) score += 3;
      score += correctHits * 2;
      if (vote && vote !== truthSideNow) score -= 2;
    } else if (role === "剪辑怪") {
      score += distortVotes;
      const accusedBy = seats().filter((s) => (state.accusations[s] || []).includes(seat)).length;
      score += accusedBy === 0 ? 4 : -3;
    } else {
      if (vote === truthSideNow) score += 2;
      if (q1) score += 1;
      if (q2) score += 1;
      score += correctHits * 2;
      if (vote && vote !== truthSideNow) score -= 2;
    }
    return { seat, role, vote, acc, correctHits, correctAccuse, q1, q2, score };
  });

  state.settled = true;
  state.result = { truthSide: truthSideNow, truthVotes, distortVotes, camp };
  state.scores = scores;
  render();
  toast("已结算：向下查看阵营与个人得分");
}

function recordText() {
  const event = getEvent();
  const r = state.result;
  const sorted = state.scores.length ? [...state.scores].sort((a, b) => b.score - a.score) : [];
  return [
    "# 信息棱镜 · 线下测试记录",
    "",
    `- 事件：${event ? `${event.code} ${event.name}` : "未选择"}`,
    `- 人数：${state.playerCount} 人`,
    `- 身份：核查员 ${roleCounts().good} / 剪辑怪 ${roleCounts().bad} / 吃瓜群众 ${roleCounts().neutral}`,
    `- 翻面：${state.flipped.length ? `${[...state.flipped].sort().join("、")} 号` : "无"}`,
    `- 私密核查：${Object.keys(state.privateChecks).length} / ${state.playerCount} 人`,
    r ? `- 投票：结局 ${r.truthSide} ${r.truthVotes} / 另一结局 ${r.distortVotes}` : "- 投票：未结算",
    r ? `- 阵营：${r.camp}` : "",
    sorted.length ? `- MVP：${sorted[0].seat} 号（${sorted[0].score} 分）` : "",
    "",
    "## 个人得分",
    ...sorted.map((row) => `- ${row.seat} 号（${row.role}）：${row.score} 分（投票 ${row.vote ? `结局 ${row.vote}` : "未填"}；指认 ${row.acc.length ? `${row.acc.join("/")} 号` : "无"}；追问 ${(row.q1 ? 1 : 0) + (row.q2 ? 1 : 0)}/2）`),
  ].filter(Boolean).join("\n");
}

async function copyRecord() {
  const text = recordText();
  try {
    await navigator.clipboard.writeText(text);
    toast("本局记录已复制到剪贴板");
  } catch (err) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast("本局记录已复制到剪贴板");
    } catch (e) {
      toast("复制失败，请手动截图记录");
    }
    ta.remove();
  }
}

/* ---------- 动作 ---------- */
function gotoStage(stage) {
  const n = Number(stage);
  if (!n || n < 1 || n > 5) return;
  state.stage = n;
  render();
  $("#stagePanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function selectEvent(code) {
  if (state.eventCode && state.eventCode !== code) {
    if (!window.confirm("切换事件会重置本局进度，确定吗？")) {
      renderHeader();
      return;
    }
  }
  const hadProgress = state.flipped.length || Object.keys(state.privateChecks).length || state.settled || Object.keys(state.checks).length;
  state.eventCode = code;
  if (hadProgress) resetRoundData();
  ensureRoles();
  state.stage = 1;
  render();
  toast(`已载入 ${code}`);
}

function randomEvent() {
  const pool = EVENTS.filter((event) => event.code !== state.eventCode);
  const next = pool[Math.floor(Math.random() * pool.length)];
  if (!next) return;
  state.eventCode = next.code;
  resetRoundData();
  ensureRoles();
  state.stage = 1;
  render();
  toast(`随机事件：${next.code} ${next.name}`);
}

function flipCard(num) {
  const key = String(num);
  if (state.flipped.includes(key)) {
    state.flipped = state.flipped.filter((item) => item !== key);
  } else if (state.flipped.length >= flipLimit()) {
    toast(`最多只能翻 ${flipLimit()} 张附加卡`);
    return;
  } else {
    state.flipped = [...state.flipped, key];
  }
  render();
}

function randomFlip() {
  const event = getEvent();
  if (!event) return;
  const pool = event.extra.map(([num]) => String(num));
  state.flipped = shuffleArray(pool).slice(0, flipLimit());
  render();
  toast(`已随机翻面 ${flipLimit()} 张`);
}

function handleAction(action, el) {
  switch (action) {
    case "goto":
      gotoStage(el.dataset.stage);
      break;
    case "select-event":
      selectEvent(el.dataset.code);
      break;
    case "set-truth": {
      const side = el.dataset.side === "B" ? "B" : "A";
      state.truthSide = side;
      if (state.flipped.length || state.preCheck || state.settled) resetRoundData();
      render();
      toast(`本局真相：结局 ${side}`);
      break;
    }
    case "random-truth": {
      state.truthSide = Math.random() < 0.5 ? "A" : "B";
      if (state.flipped.length || state.preCheck || state.settled) resetRoundData();
      render();
      toast(`随机抽取：结局 ${state.truthSide}`);
      break;
    }
    case "random-event":
      randomEvent();
      break;
    case "open-master":
      openMasterModal();
      break;
    case "shuffle-roles":
      assignRoles(state.playerCount, true);
      render();
      toast("身份已随机洗牌");
      break;
    case "flip-card":
      flipCard(el.dataset.num);
      break;
    case "present-cards":
      openPresentationModal();
      break;
    case "random-flip":
      randomFlip();
      break;
    case "reset-flip":
      state.flipped = [];
      render();
      toast("已全部翻回起始面");
      break;
    case "precheck-open":
      openPreCheckModal();
      break;
    case "precheck-reveal":
      revealPreCheck();
      break;
    case "precheck-confirm":
      state.preCheck = { card: el.dataset.card, result: el.dataset.result };
      closeModal();
      render();
      toast("先行溯源已记录");
      break;
    case "set-admin": {
      const value = $("#adminSeat")?.value;
      if (!value) {
        toast("请先选择管理员");
        return;
      }
      state.adminSeat = Number(value);
      render();
      toast(`本局管理员：${value} 号`);
      break;
    }
    case "random-admin": {
      const seat = seats()[Math.floor(Math.random() * state.playerCount)];
      state.adminSeat = seat;
      render();
      toast(`抽签结果：${seat} 号管理员`);
      break;
    }
    case "effect": {
      const round = el.dataset.round;
      const type = el.dataset.type;
      const value = $(`#effectSeat${round}`)?.value;
      if (!value) {
        toast("请先选择禁言/加言对象");
        return;
      }
      state.roundEffects[round] = { type, seat: Number(value) };
      render();
      toast(`第 ${round} 轮已${type === "mute" ? "禁言" : "加言"} ${value} 号`);
      break;
    }
    case "clear-effect": {
      const round = el.dataset.round;
      state.roundEffects[round] = { type: null, seat: null };
      render();
      break;
    }
    case "toggle-seat": {
      const round = el.dataset.round;
      const seat = Number(el.dataset.seat);
      const list = state.spoken[round] || [];
      state.spoken[round] = list.includes(seat) ? list.filter((s) => s !== seat) : [...list, seat];
      render();
      break;
    }
    case "open-private":
      openPrivateModal(Number(el.dataset.seat));
      break;
    case "private-reveal":
      revealPrivate(Number(el.dataset.seat));
      break;
    case "private-confirm":
      state.privateChecks[el.dataset.seat] = { card: el.dataset.card, result: el.dataset.result };
      closeModal();
      render();
      toast(`玩家 ${el.dataset.seat} 的核查已记录`);
      break;
    case "toggle-records":
      state.showRecords = !state.showRecords;
      render();
      break;
    case "clear-votes":
      state.votes = {};
      state.accusations = {};
      state.quiz = {};
      state.settled = false;
      state.result = null;
      state.scores = [];
      render();
      toast("投票已清空");
      break;
    case "settle":
      settleGame();
      break;
    case "copy-record":
      copyRecord();
      break;
    case "timer-start":
      startTimer();
      break;
    case "timer-pause":
      pauseTimer();
      break;
    case "timer-reset":
      stopTimer();
      timerState.remaining = timerState.total;
      paintTimer();
      break;
    case "timer-preset":
      setTimer(el.dataset.seconds, el.dataset.label);
      break;
    case "print":
      window.print();
      break;
    case "reset-confirm":
      state = createDefaultState();
      stopTimer();
      timerState = { total: 0, remaining: 0, running: false, id: null, label: "" };
      closeModal();
      render();
      toast("本局已重置");
      break;
    default:
      break;
  }
}

/* ---------- 事件绑定 ---------- */
document.addEventListener("click", (event) => {
  const close = event.target.closest("[data-close]");
  if (close) {
    closeModal();
    return;
  }
  const el = event.target.closest("[data-action]");
  if (el) {
    event.preventDefault();
    handleAction(el.dataset.action, el);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    return;
  }
  if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-action]")) {
    event.preventDefault();
    event.target.click();
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;

  if (target.id === "eventSelect") {
    if (!target.value) return;
    selectEvent(target.value);
    return;
  }

  if (target.id === "playerCountSelect") {
    const next = Number(target.value);
    const hadProgress = state.flipped.length || Object.keys(state.privateChecks).length || state.settled || Object.keys(state.checks).length;
    if (hadProgress && !window.confirm("修改人数会重置本局进度，确定吗？")) {
      renderHeader();
      return;
    }
    state.playerCount = next;
    resetRoundData();
    assignRoles(next, false);
    state.stage = 1;
    render();
    toast(`已切换为 ${next} 人局`);
    return;
  }

  if (target.dataset.ballot) {
    const seat = target.dataset.seat;
    const kind = target.dataset.ballot;
    if (kind === "vote") {
      if (target.value) state.votes[seat] = target.value;
      else delete state.votes[seat];
    } else {
      const current = state.accusations[seat] || [];
      const index = kind === "accuse1" ? 0 : 1;
      const next = [...current];
      next[index] = target.value ? Number(target.value) : null;
      state.accusations[seat] = [...new Set(next.filter(Boolean))];
    }
    render();
    return;
  }

  if (target.dataset.quiz) {
    const seat = target.dataset.seat;
    const key = target.dataset.quiz;
    state.quiz[seat] = { ...(state.quiz[seat] || {}), [key]: target.checked };
    render();
    return;
  }

  if (target.dataset.check) {
    state.checks[target.dataset.check] = target.checked;
    render();
  }
});

$("#btnHelp")?.addEventListener("click", openHelpModal);
$("#btnReset")?.addEventListener("click", openResetModal);
$("#btnMask")?.addEventListener("click", () => {
  const app = $(".app");
  app.classList.toggle("is-masked");
  const on = app.classList.contains("is-masked");
  $("#btnMask").classList.toggle("is-on", on);
  $("#btnMask").setAttribute("aria-pressed", String(on));
});

/* ---------- 初始化 ---------- */
loadState();
ensureRoles();
render();
paintTimer();
