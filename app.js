/* ============================================================
   信息棱镜 · 体验站
   单人体验逻辑 + 卡库档案
   ============================================================ */

const EVENTS = window.PRISM_DATA.events;
const PHASES = ["阅读", "核查", "追问", "投票", "结算"];
const ACCENTS = ["#59e3d3", "#a88bff", "#ff7ab6", "#ffc857", "#74e0a8", "#59e3d3", "#a88bff", "#ff7ab6"];
const BEST_KEY = "prism.best.v2";
const MAX_SCORE = 9;

const state = {
  eventIndex: null,
  flipped: [],
  phase: 0,
  checks: [],
  truthSide: "A",
  quizAnswers: [null, null],
  quizSubmitted: false,
  truthChoice: null,
  truthOrder: null,
  accused: [],
  result: null,
  best: loadBest(),
  archiveIndex: null,
  archiveTab: "master",
  revealSide: {},
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

const currentEvent = () => EVENTS[state.eventIndex];
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const otherSide = (side) => (side === "A" ? "B" : "A");
const truthSide = () => state.truthSide || "A";
const cardSide = (index) => (state.flipped.includes(index) ? otherSide(truthSide()) : truthSide());
function endingOf(side) {
  const event = currentEvent();
  if (!event) return { key: side, title: "", text: "" };
  const found = (event.endings || []).find((item) => item.key === side);
  if (found) return found;
  return side === "A"
    ? { key: "A", title: event.truth_short, text: event.truth }
    : { key: "B", title: event.distort_short, text: event.distort };
}

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY)) || {};
  } catch (error) {
    return {};
  }
}

function saveBest(code, score) {
  if (!state.best[code] || score > state.best[code]) {
    state.best[code] = score;
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(state.best));
    } catch (error) {
      /* localStorage 不可用时静默降级 */
    }
  }
}

let toastTimer = null;
function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("is-show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-show"), 2400);
}

function diffDots(n) {
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("");
}

function scrollToShell() {
  const el = $("#experienceShell");
  if (!el) return;
  el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
}

/* ---------- 初始化 ---------- */
function init() {
  renderPicker();
  renderLibrary();
  renderScoreTables();
  renderCourseGrid();
  bindNav();
  bindExperience();
  bindModal();
  bindSearch();
  $("#expCode").textContent = "CASE / —";
  $("#expName").textContent = "选择一套事件卡";
}

/* ---------- 事件选择 ---------- */
function renderPicker() {
  const view = $("#expView");
  if (!view) return;
  view.innerHTML = `
    <div class="picker">
      <div class="picker-head">
        <div>
          <h3>从 9 套事件里挑一套</h3>
          <p>每套 8 张公有卡：2 张基础卡 + 6 张附加卡。系统随机翻面 3 张，你有连续 2 次私密核查。</p>
        </div>
        <span class="mono">9 CASES / 5 MIN</span>
      </div>
      <div class="event-grid">
        ${EVENTS.map((event, index) => eventCardHTML(event, index)).join("")}
      </div>
    </div>
  `;
  renderStepper();
}

function eventCardHTML(event, index) {
  const best = state.best[event.code];
  return `
    <button class="event-card" type="button" data-start="${index}" style="--accent:${ACCENTS[index % ACCENTS.length]}">
      <div class="event-cover"><img src="${event.cover}" alt="" width="600" height="836" loading="lazy"></div>
      <div class="event-card-top">
        <span class="event-code">${event.code} / ${event.orig}</span>
        <span class="event-diff" aria-label="难度 ${event.difficulty} / 5">${diffDots(event.difficulty)}</span>
      </div>
      <h4 class="event-name">${esc(event.name)}</h4>
      <p class="event-hook">${esc(event.hook)}</p>
      <div class="event-tags">${event.tags.map((tag) => `<span>${esc(tag)}</span>`).join("")}</div>
      <div class="event-foot">
        <span class="${best ? "best" : ""}">${best ? `BEST / ${best} 分` : `${event.base.length + event.extra.length + 1} 张卡`}</span>
        <span class="go">开始 →</span>
      </div>
    </button>
  `;
}

function startEvent(index) {
  const event = EVENTS[index];
  if (!event) return;
  state.eventIndex = index;
  state.truthSide = Math.random() < 0.5 ? "A" : "B";
  state.flipped = pickFlipped();
  state.phase = 0;
  state.checks = [];
  state.quizAnswers = [null, null];
  state.quizSubmitted = false;
  state.truthChoice = null;
  state.truthOrder = null;
  state.accused = [];
  state.result = null;
  state.revealSide = {};

  $("#expCode").textContent = `${event.code} / ${event.orig}`;
  $("#expName").textContent = event.name;
  $("#expReset").hidden = false;

  renderGame();
  setTimeout(scrollToShell, 40);
}

function pickFlipped() {
  const pool = [0, 1, 2, 3, 4, 5];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3).sort((a, b) => a - b);
}

function resetToPicker() {
  state.eventIndex = null;
  state.flipped = [];
  state.phase = 0;
  state.checks = [];
  state.truthSide = "A";
  state.quizAnswers = [null, null];
  state.quizSubmitted = false;
  state.truthChoice = null;
  state.truthOrder = null;
  state.accused = [];
  state.result = null;
  state.revealSide = {};

  $("#expCode").textContent = "CASE / —";
  $("#expName").textContent = "选择一套事件卡";
  $("#expReset").hidden = true;
  renderPicker();
  setTimeout(() => {
    const el = $("#experience");
    if (el) el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  }, 30);
}

/* ---------- 游戏界面 ---------- */
function renderStepper() {
  const el = $("#expStepper");
  if (!el) return;
  if (state.eventIndex === null) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = PHASES.map((phase, index) => {
    const cls = index === state.phase ? "is-active" : index < state.phase ? "is-done" : "";
    return `<span class="stepper-item ${cls}"><span class="num">${index < state.phase ? "✓" : `0${index + 1}`}</span>${phase}</span>`;
  }).join("");
}

function gameCardHTML(event, index) {
  const [num, title, front, back] = event.extra[index];
  const side = cardSide(index);
  const shown = side === "A" ? front : back;
  const selectable = state.phase === 3;
  const accused = state.accused.includes(index);
  return `
    <article class="game-card ${selectable ? "is-selectable" : ""} ${accused ? "is-accused" : ""}"
      data-card="${index}" style="--i:${index}" tabindex="0" role="button"
      aria-label="附加卡 ${num}，${esc(title)}">
      ${selectable ? '<span class="accuse-check" aria-hidden="true"></span>' : ""}
      <div class="game-card-top">
        <span class="card-num">CARD / ${num}</span>
        <span class="card-side">${side} 面 · ${event.code}</span>
      </div>
      <h4 class="card-title">${esc(title)}</h4>
      <p class="card-preview">${esc(shown)}</p>
      <div class="card-foot">
        <span>${selectable ? "点击勾选" : "点击阅读全文"}</span>
        <span class="card-open" data-open="${index}">阅读 →</span>
      </div>
    </article>
  `;
}

function renderGame() {
  const event = currentEvent();
  if (!event) return;
  if (state.phase === 4) {
    renderResult();
    return;
  }
  const view = $("#expView");
  view.innerHTML = `
    <div class="game">
      <div class="game-body">
        <div class="table-main">
          <div class="table-label">
            <span>PUBLIC CARDS / 08 张公有卡</span>
            <span>${state.phase === 3 ? "3 张被翻面，勾选你认为最可疑的 2 张" : "点击卡片阅读全文"}</span>
          </div>
          <div class="base-row">
            ${event.base.map(([code, title, text]) => `
              <article class="base-card">
                <span class="base-label">BASE CARD ${code} · 公有锚点</span>
                <h4>${esc(title)}</h4>
                <p>${esc(text)}</p>
              </article>
            `).join("")}
          </div>
          <div class="extra-grid">
            ${event.extra.map((_, index) => gameCardHTML(event, index)).join("")}
          </div>
          <div id="phasePanel">${phasePanelHTML()}</div>
        </div>
        <aside class="game-side" id="gameSide">${sideHTML()}</aside>
      </div>
    </div>
  `;
  renderStepper();
}

function sideHTML() {
  const event = currentEvent();
  if (!event) return "";
  return `
    <div class="side-block side-event">
      <span class="side-code">${event.code} / ${event.orig}</span>
      <h4>${esc(event.name)}</h4>
      <p>${esc(event.hook)}</p>
    </div>
    <div class="side-block">
      <p class="side-label">YOUR ROLE / 你的身份</p>
      <div class="side-role">
        <span>单人改编</span>
        <b>核查员</b>
        <p>单人版把两次核查连续进行。核查结果不公开，也不会暴露你查了哪张。</p>
      </div>
    </div>
    <div class="side-block">
      <p class="side-label">CHECK / 私密核查</p>
      <div class="check-meter">
        <span class="check-dot ${state.checks.length > 0 ? "is-used" : ""}"></span>
        <span class="check-dot ${state.checks.length > 1 ? "is-used" : ""}"></span>
        <span>${state.checks.length ? `已使用 · ${state.checks.length} / 2` : "剩余 2 次"}</span>
      </div>
    </div>
    <div class="side-block">
      <p class="side-label">PROGRESS / 进度</p>
      <ul class="side-progress">
        ${PHASES.map((phase, index) => `<li class="${index === state.phase ? "is-active" : index < state.phase ? "is-done" : ""}"><i></i>${phase}</li>`).join("")}
      </ul>
    </div>
    <div class="side-block">
      <p class="side-note">6 张附加卡中恰好翻 3 张，桌面上始终至少保留 3 张起始面卡。找到它们，就能拆掉另一结局的暗示。</p>
    </div>
  `;
}

function refreshPhase() {
  const panel = $("#phasePanel");
  if (panel) panel.innerHTML = phasePanelHTML();
  const side = $("#gameSide");
  if (side) side.innerHTML = sideHTML();
  renderStepper();
}

function phasePanelHTML() {
  const event = currentEvent();
  if (!event) return "";

  if (state.phase === 0) {
    return `
      <div class="phase-panel">
        <div class="phase-head">
          <div>
            <p class="phase-kicker">STEP 01 / 阅读</p>
            <h3 class="phase-title">先把 8 张公有卡读完。</h3>
            <p class="phase-desc">2 张基础卡是全员共识的锚点；6 张附加卡中，恰好 3 张已被翻到另一面。先找彼此对不上的地方，再决定查哪一张。</p>
          </div>
        </div>
        <div class="phase-actions">
          <button class="btn btn-small" type="button" data-action="to-check">我读完了，进入私密核查</button>
          <span class="phase-note">提示：卡片右下角的“阅读”可以打开完整卡面。</span>
        </div>
      </div>
    `;
  }

  if (state.phase === 1) {
    if (state.checks.length === 0) {
      return `
        <div class="phase-panel">
          <div class="phase-head">
            <div>
              <p class="phase-kicker">STEP 02 / 私密核查</p>
              <h3 class="phase-title">你有 2 次核查。</h3>
              <p class="phase-desc">单人版把“展示后 1 次 + 讨论后 1 次”合并为连续 2 次。点击任意一张附加卡，打开后选择“核查此卡”。主持人只会告诉你：仍是起始面，或已被翻面。</p>
            </div>
          </div>
          <div class="phase-actions">
            <span class="phase-note">先想清楚：哪两张卡最可能决定整局判断？两次机会可以都用在同一张卡上吗——不可以，每张只能查一次。</span>
          </div>
        </div>
      `;
    }
    const last = state.checks[state.checks.length - 1];
    const [num, title] = event.extra[last.index];
    const remain = 2 - state.checks.length;
    return `
      <div class="phase-panel">
        <div class="phase-head">
          <div>
            <p class="phase-kicker">STEP 02 / 核查结果</p>
            <h3 class="phase-title">${last.result ? "这张卡被翻过面。" : "这张卡仍是起始面。"}</h3>
          </div>
        </div>
        <div class="check-result ${last.result ? "is-bad" : "is-ok"}">
          <span class="stamp ${last.result ? "" : "is-ok"}">${last.result ? "已被翻面" : "起始面未改"}</span>
          <p>你核查的是 <b>${num} 号卡 · ${esc(title)}</b>。${
            last.result
              ? "它现在展示的是与起始面相反的另一面，回到其他未翻面的卡，找找哪里对不上。"
              : "它可以作为对照锚点。再去看那些语气、时间线或数字对不上的卡。"
          }</p>
        </div>
        <p class="phase-note">已核查：${state.checks.map((item) => `${event.extra[item.index][0]} 号${item.result ? "（被翻面）" : "（起始面）"}`).join(" · ")}</p>
        <div class="phase-actions">
          <span class="phase-note">${remain > 0 ? `还可以再核查 ${remain} 张：点击任意未核查的附加卡继续。` : "2 次核查已用完。"}</span>
          <button class="btn btn-small" type="button" data-action="to-quiz">${remain > 0 ? "结束核查，进入核心追问" : "进入核心追问"}</button>
        </div>
      </div>
    `;
  }

  if (state.phase === 2) {
    return `
      <div class="phase-panel">
        <div class="phase-head">
          <div>
            <p class="phase-kicker">STEP 03 / 核心追问</p>
            <h3 class="phase-title">两道追问，考的不是记忆力。</h3>
            <p class="phase-desc">先分清“客观事实”和“价值判断”，再看一眼“前提”有没有被删掉。</p>
          </div>
        </div>
        <div class="quiz-grid">
          ${event.quiz.map((quiz, qIndex) => quizItemHTML(quiz, qIndex)).join("")}
        </div>
        <div class="phase-actions">
          ${
            state.quizSubmitted
              ? '<button class="btn btn-small" type="button" data-action="to-vote">进入匿名投票</button><span class="phase-note">答案已锁定。记住：追问答对，不等于本局结局一定选对。</span>'
              : '<button class="btn btn-small" type="button" data-action="submit-quiz">提交答案</button><span class="phase-note">两道题都要作答。提交后会显示解析。</span>'
          }
        </div>
      </div>
    `;
  }

  if (state.phase === 3) {
    const order = state.truthOrder || ["truth", "distort"];
    return `
      <div class="phase-panel">
        <div class="phase-head">
          <div>
            <p class="phase-kicker">STEP 04 / 匿名投票</p>
            <h3 class="phase-title">你采信哪一版？</h3>
            <p class="phase-desc">先选你采信的本局结局，再在下方 6 张卡里勾选你认为被翻面的 2 张。6 张中恰好 3 张被翻，可以少选，但至少要指认 1 张。</p>
          </div>
        </div>
        <div class="vote-grid">
          ${order.map((key) => {
            const side = key === "truth" ? truthSide() : otherSide(truthSide());
            const ending = endingOf(side);
            return `
            <button class="truth-option ${state.truthChoice === key ? "is-selected" : ""}" type="button" data-truth="${key}">
              <span class="truth-tag">结局 ${side}</span>
              <p>${esc(ending.title)}</p>
              <span class="truth-sub">${esc(ending.text)}</span>
            </button>
          `;
          }).join("")}
        </div>
        <div class="accuse-hint">
          <span>指认被翻面的卡片：<b>${state.accused.length} / 2</b></span>
          <span>${state.accused.length === 0 ? "至少选 1 张" : state.accused.length === 2 ? "已选满" : "还可以再选 " + (2 - state.accused.length) + " 张"}</span>
        </div>
        <div class="vote-actions">
          <span class="vote-status">ENDING / ${state.truthChoice ? "已选择" : "未选择"} · ACCUSE / ${state.accused.length} 张</span>
          <button class="btn btn-small" type="button" data-action="submit-vote">提交投票并结算</button>
        </div>
      </div>
    `;
  }

  return "";
}

function quizItemHTML(quiz, qIndex) {
  const selected = state.quizAnswers[qIndex];
  return `
    <div class="quiz-item">
      <p class="quiz-q"><span>Q${qIndex + 1}</span>${esc(quiz.q)}</p>
      <div class="quiz-options">
        ${quiz.options.map((option, oIndex) => {
          let cls = "";
          if (!state.quizSubmitted && selected === oIndex) cls = "is-selected";
          if (state.quizSubmitted) {
            if (oIndex === quiz.answer) cls = "is-correct";
            else if (selected === oIndex) cls = "is-wrong";
          }
          return `<button class="quiz-option ${cls}" type="button" data-quiz="${qIndex}" data-opt="${oIndex}" ${state.quizSubmitted ? "disabled" : ""}><i>${String.fromCharCode(65 + oIndex)}</i><span>${esc(option)}</span></button>`;
        }).join("")}
      </div>
      ${
        state.quizSubmitted
          ? `<p class="quiz-explain">${selected === quiz.answer ? "✓ 正确。" : `✕ 正确答案是 ${String.fromCharCode(65 + quiz.answer)}。`}${esc(quiz.explain)}</p>`
          : ""
      }
    </div>
  `;
}

/* ---------- 结算 ---------- */
function computeResult() {
  const event = currentEvent();
  const truthCorrect = state.truthChoice === "truth";
  const quizCorrect = state.quizAnswers.reduce((total, answer, index) => total + (answer === event.quiz[index].answer ? 1 : 0), 0);
  let hit = 0;
  let miss = 0;
  state.accused.forEach((index) => {
    if (state.flipped.includes(index)) hit += 1;
    else miss += 1;
  });
  const score = (truthCorrect ? 3 : -2) + quizCorrect + hit * 2;

  let title = "被带节奏";
  let text = "这一局，另一结局跑在了前面。回到起始面，再看一遍。";
  if (score >= 9) {
    title = "明辨者";
    text = "你没有被碎片带走。本局结局、追问与指认全部对齐，这就是核查者最好的状态。";
  } else if (score >= 6) {
    title = "核查员";
    text = "证据链基本闭合。还有一两个细节可以再对齐，但你已经能分辨“事实”和“被加工过的说法”。";
  } else if (score >= 3) {
    title = "吃瓜群众";
    text = "你看到了问题，但还有几张卡没对上。下次先问一句：前提呢？";
  }

  return { score, truthCorrect, quizCorrect, hit, miss, truthSide: truthSide(), title, text };
}

function renderResult() {
  const event = currentEvent();
  const result = state.result || computeResult();
  state.result = result;
  const pct = Math.max(0, Math.min(100, Math.round((result.score / MAX_SCORE) * 100)));
  const accusePoints = result.hit * 2;

  $("#expView").innerHTML = `
    <div class="result">
      <div class="result-hero">
        <div class="score-ring" style="--p:${pct}">
          <div><b>${result.score}</b><span>/ ${MAX_SCORE} 分</span></div>
        </div>
        <div class="result-verdict">
          <p class="mono">RESULT / 本局结算</p>
          <h3>${result.title}</h3>
          <p>${result.text}</p>
        </div>
      </div>

      <div class="result-breakdown">
        <div><span>本局结局（${result.truthSide}）</span><b class="${result.truthCorrect ? "plus" : "minus"}">${result.truthCorrect ? "+3" : "-2"}</b></div>
        <div><span>核心追问（2 题）</span><b class="${result.quizCorrect ? "plus" : ""}">+${result.quizCorrect}</b></div>
        <div><span>指认（命中 ${result.hit} / 误指 ${result.miss}，误指不扣分）</span><b class="plus">+${accusePoints}</b></div>
      </div>

      <section class="result-section">
        <div class="result-section-head">
          <h4>六张附加卡的真实状态</h4>
          <span>FLIPPED / 3 OF 6</span>
        </div>
        <div class="reveal-grid">
          ${event.extra.map((_, index) => revealCardHTML(event, index)).join("")}
        </div>
      </section>

      <section class="result-section">
        <div class="result-section-head">
          <h4>复盘：这一局到底在考什么</h4>
          <span>DEBRIEF</span>
        </div>
        <div class="result-analysis">
          <article>
            <h5>追问解析</h5>
            <p>${esc(event.analysis)}</p>
          </article>
          <article>
            <h5>推理提示</h5>
            <div class="hints-list">
              ${event.hints.map(([type, label, content]) => `
                <div class="hint-item">
                  <span class="hint-type">${esc(type)}</span>
                  <p><b>${esc(label)}</b><br>${esc(content)}</p>
                </div>
              `).join("")}
            </div>
          </article>
        </div>
      </section>

      <div class="result-actions">
        <button class="btn btn-small" type="button" data-action="replay">同一事件，再来一局</button>
        <button class="btn btn-small is-ghost" type="button" data-action="to-picker">换一个事件</button>
        <button class="btn btn-small is-ghost" type="button" data-action="open-archive">打开完整档案</button>
      </div>
    </div>
  `;
  renderStepper();
}

function revealCardHTML(event, index) {
  const [num, title, front, back] = event.extra[index];
  const current = cardSide(index);
  const flipped = state.flipped.includes(index);
  const side = state.revealSide[index] || "shown";
  const shownSide = side === "shown" ? current : otherSide(current);
  const text = shownSide === "A" ? front : back;
  return `
    <article class="reveal-card" data-reveal="${index}">
      <div class="reveal-card-top">
        <span>CARD / ${num} · ${event.code}</span>
        <span class="reveal-stamp ${flipped ? "" : "is-ok"}">${flipped ? "已被翻面" : "起始面未改"}</span>
      </div>
      <h5>${esc(title)}</h5>
      <p class="reveal-text">${esc(text)}</p>
      <div class="side-toggle">
        <button type="button" class="${side === "shown" ? "is-active" : ""}" data-reveal-side="${index}" data-side="shown">当时看到的（${current} 面）</button>
        <button type="button" class="${side === "other" ? "is-active" : ""}" data-reveal-side="${index}" data-side="other">另一面（${otherSide(current)} 面）</button>
      </div>
      <p class="reveal-method">双面卡：<b>A 面 / B 面</b></p>
    </article>
  `;
}

/* ---------- 状态推进 ---------- */
function goPhase(phase) {
  state.phase = phase;
  if (phase === 3 && !state.truthOrder) {
    state.truthOrder = Math.random() < 0.5 ? ["truth", "distort"] : ["distort", "truth"];
  }
  if (phase === 4 && !state.result) {
    state.result = computeResult();
    saveBest(currentEvent().code, state.result.score);
  }
  if (phase === 4) renderResult();
  else renderGame();
  setTimeout(scrollToShell, 30);
}

function selectQuiz(question, option) {
  if (state.quizSubmitted) return;
  state.quizAnswers[question] = option;
  refreshPhase();
}

function selectTruth(key) {
  if (state.phase !== 3) return;
  state.truthChoice = key;
  refreshPhase();
}

function toggleAccuse(index) {
  if (state.phase !== 3) return;
  const existing = state.accused.indexOf(index);
  if (existing >= 0) {
    state.accused.splice(existing, 1);
  } else {
    if (state.accused.length >= 2) {
      toast("最多指认 2 张，先取消一张");
      return;
    }
    state.accused.push(index);
  }
  $$("#expView [data-card]").forEach((el) => {
    el.classList.toggle("is-accused", state.accused.includes(Number(el.dataset.card)));
  });
  refreshPhase();
}

function handleAction(action) {
  switch (action) {
    case "to-check":
      goPhase(1);
      break;
    case "to-quiz":
      goPhase(2);
      break;
    case "submit-quiz":
      if (state.quizAnswers.some((answer) => answer === null)) {
        toast("两道追问都要作答");
        return;
      }
      state.quizSubmitted = true;
      refreshPhase();
      toast("答案已锁定，看看解析");
      break;
    case "to-vote":
      goPhase(3);
      break;
    case "submit-vote":
      if (!state.truthChoice) {
        toast("先选择你采信的本局结局");
        return;
      }
      if (state.accused.length === 0) {
        toast("至少指认 1 张被翻面的卡片");
        return;
      }
      goPhase(4);
      break;
    case "replay":
      startEvent(state.eventIndex);
      break;
    case "to-picker":
      resetToPicker();
      break;
    case "open-archive":
      openArchive(state.eventIndex);
      break;
    default:
      break;
  }
}

/* ---------- 阅读弹层 ---------- */
function openReader(index) {
  const event = currentEvent();
  if (!event) return;
  const [num, title, front, back] = event.extra[index];
  const side = cardSide(index);
  const text = side === "A" ? front : back;
  const flipped = state.flipped.includes(index);
  const settled = state.phase === 4;
  const already = state.checks.some((item) => item.index === index);
  const canCheck = state.phase === 1 && state.checks.length < 2 && !already;

  let meta = `<span>CASE ${event.code}</span><span>·</span><span>CARD ${num}</span><span class="reader-side-tag">${side} 面 · 附加信息卡</span>`;
  if (settled) {
    meta = `<span>CASE ${event.code}</span><span>·</span><span>CARD ${num}</span><span class="reader-side-tag ${flipped ? "is-back" : ""}">${side} 面 / ${flipped ? "已被翻面" : "起始面"}</span>`;
  }

  $("#modalContent").innerHTML = `
    <div class="reader">
      <div class="reader-head">
        <div class="reader-meta">${meta}</div>
        <h2 class="reader-title" id="modalTitle">${esc(title)}</h2>
      </div>
      <p class="reader-text">${esc(text)}</p>
      <div class="reader-actions">
        ${
          canCheck
            ? `<button class="btn btn-small" type="button" data-check="${index}">核查此卡</button><span class="reader-hint">还剩 ${2 - state.checks.length} 次核查机会，确认后不可撤销。</span>`
            : ""
        }
        ${
          state.phase === 1 && already
            ? '<span class="reader-hint">这张卡已核查过。</span>'
            : ""
        }
        ${
          state.phase === 1 && state.checks.length >= 2
            ? '<span class="reader-hint">本局 2 次核查机会已用完。</span>'
            : ""
        }
        ${settled ? `<span class="reader-stamp"><span class="reveal-stamp ${flipped ? "" : "is-ok"}">${flipped ? "已被翻面" : "起始面未改"}</span></span><span class="reader-hint">A 面 / B 面双面卡</span>` : ""}
        <button class="btn btn-small is-ghost" type="button" data-close>关闭</button>
      </div>
    </div>
  `;
  openModal();
}

function handleCheck(index) {
  if (state.phase !== 1) return;
  if (state.checks.length >= 2) {
    toast("2 次核查机会已用完");
    return;
  }
  if (state.checks.some((item) => item.index === index)) {
    toast("这张卡已经核查过了");
    return;
  }
  const result = state.flipped.includes(index);
  state.checks.push({ index, result });
  closeModal();
  refreshPhase();
  toast(result ? "核查结果：已被翻面" : "核查结果：仍是起始面");
}

/* ---------- 卡库 ---------- */
function renderLibrary() {
  const table = $("#libraryTable");
  if (!table) return;
  const query = ($("#libSearch")?.value || "").trim().toLowerCase();
  const list = EVENTS.map((event, index) => ({ event, index })).filter(({ event }) => {
    if (!query) return true;
    return [event.name, event.alias, event.hook, event.code, event.orig, ...event.tags]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  const count = $("#libCount");
  if (count) count.textContent = `${list.length} 套事件`;

  if (!list.length) {
    table.innerHTML = '<div class="library-empty">没有找到匹配的事件。试试“截图”“奖学金”或“社团”。</div>';
    return;
  }

  table.innerHTML = `
    <div class="library-head">
      <span>编号</span><span>事件</span><span>标签</span><span>难度</span><span></span>
    </div>
    ${list.map(({ event, index }) => `
      <button class="library-row" type="button" data-archive="${index}">
        <span class="lib-code">${event.code}</span>
        <span class="lib-name">${esc(event.name)}</span>
        <span class="lib-tags">${event.tags.map((tag) => `<span>${esc(tag)}</span>`).join("")}</span>
        <span class="lib-diff" aria-label="难度 ${event.difficulty} / 5">${diffDots(event.difficulty)}</span>
        <span class="lib-open" aria-hidden="true">↗</span>
      </button>
    `).join("")}
  `;
}

function openArchive(index) {
  if (index === null || index === undefined) return;
  state.archiveIndex = index;
  state.archiveTab = "master";
  $("#modalContent").innerHTML = archiveHTML();
  openModal();
}

function archiveHTML() {
  const event = EVENTS[state.archiveIndex];
  const tabs = [
    ["master", "母卡"],
    ["base", "基础卡"],
    ["extra", "附加卡"],
    ["hints", "推理提示"],
  ];
  return `
    <div class="archive">
      <div class="archive-hero">
        <figure class="archive-cover">
          <img src="${event.cover}" alt="${esc(event.name)} 事件封面" width="600" height="836">
        </figure>
        <div class="archive-head">
          <p class="archive-code">${event.code} / ${event.orig} · ${esc(event.method)}</p>
          <h2 class="archive-title" id="modalTitle">${esc(event.name)}</h2>
          <div class="archive-tags">${event.tags.map((tag) => `<span>${esc(tag)}</span>`).join("")}</div>
        </div>
      </div>
      <div class="archive-tabs" role="tablist">
        ${tabs.map(([key, label]) => `<button class="archive-tab ${state.archiveTab === key ? "is-active" : ""}" type="button" data-tab="${key}" role="tab" aria-selected="${state.archiveTab === key}">${label}</button>`).join("")}
      </div>
      <div class="archive-body">${archiveBodyHTML(event)}</div>
    </div>
  `;
}

function archiveBodyHTML(event) {
  if (state.archiveTab === "base") {
    return `
      <section class="archive-section">
        <h4>基础信息卡 / 2 张 · 开局公开，不可篡改</h4>
        <div class="archive-grid">
          ${event.base.map(([code, title, text]) => `
            <div class="archive-card">
              <div class="archive-card-head"><span>基础卡 ${code}</span><span>公有锚点</span></div>
              <h5>${esc(title)}</h5>
              <p>${esc(text)}</p>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  if (state.archiveTab === "extra") {
    return `
      <section class="archive-section">
        <h4>双面附加信息卡 / 6 张 · 每局合计恰好翻 3 张</h4>
        ${event.extra.map(([num, title, front, back, method]) => `
          <div class="archive-card" style="margin-bottom:12px">
            <div class="archive-card-head"><span>附加卡 ${num}</span><span>${esc(method)}</span></div>
            <h5>${esc(title)}</h5>
            <div class="archive-sides">
              <div class="archive-side">
                <span>A 面</span>
                <p>${esc(front)}</p>
              </div>
              <div class="archive-side is-back">
                <span>B 面</span>
                <p>${esc(back)}</p>
              </div>
            </div>
          </div>
        `).join("")}
      </section>
    `;
  }

  if (state.archiveTab === "hints") {
    return `
      <section class="archive-section">
        <h4>推理提示 / 主持人与易拉宝参考</h4>
        <div class="hints-list">
          ${event.hints.map(([type, label, content]) => `
            <div class="hint-item">
              <span class="hint-type">${esc(type)}</span>
              <p><b>${esc(label)}</b><br>${esc(content)}</p>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  return `
    <section class="archive-section">
      <h4>客观事实 / FACTS</h4>
      <div class="archive-prose"><ul>${event.facts.map((fact) => `<li>${esc(fact)}</li>`).join("")}</ul></div>
    </section>
    <section class="archive-section">
      <h4>当事人主观感受 / FEELINGS</h4>
      <div class="archive-prose"><ul>${event.feelings.map((feeling) => `<li>${esc(feeling)}</li>`).join("")}</ul></div>
    </section>
    <section class="archive-section">
      <h4>容易被放大的情绪点 / TRIGGERS</h4>
      <div class="archive-prose"><ul>${event.triggers.map((trigger) => `<li>${esc(trigger)}</li>`).join("")}</ul></div>
    </section>
    <section class="archive-section">
      <h4>两个可能结局 / TWO ENDINGS</h4>
      <div class="archive-grid">
        ${event.endings.map((ending) => `
          <div class="archive-card">
            <div class="archive-card-head"><span>结局 ${ending.key}</span><span>每局随机抽取其一</span></div>
            <h5>${esc(ending.title)}</h5>
            <p>${esc(ending.text)}</p>
          </div>
        `).join("")}
      </div>
    </section>
    <section class="archive-section">
      <h4>本局 2 个核心追问 / QUESTIONS</h4>
      <div class="archive-question">
        <h5>Q1 · ${esc(event.q1)}</h5>
      </div>
      <div class="archive-question">
        <h5>Q2 · ${esc(event.q2)}</h5>
      </div>
      <div class="archive-question" style="border-left-color:#2e7d6b;background:rgba(46,125,107,.04)">
        <h5>参考解析</h5>
        <p>${esc(event.analysis)}</p>
      </div>
    </section>
    ${courseHTML(event)}
  `;
}

function courseHTML(event) {
  const course = (window.PRISM_DATA.course_links || {})[event.code];
  if (!course) return "";
  return `
    <section class="archive-section">
      <h4>课程关联 / COURSE</h4>
      <div class="archive-prose">
        <p><b>对应章节：</b>${esc(course.chapters)}</p>
        <p><b>核心概念：</b>${esc(course.concepts)}</p>
        <p><b>课程目标：</b>${esc(course.goals)}</p>
        <p><b>关联说明：</b>${esc(course.link)}</p>
        <p><b>课堂讨论：</b>${esc(course.discussion)}</p>
      </div>
    </section>
  `;
}

/* ---------- 课程章节 ---------- */
function renderCourseGrid() {
  const el = $("#courseGrid");
  if (!el) return;
  const chapters = (window.PRISM_DATA.course_chapters || []).filter((item) => item.unit !== "绪论");
  el.innerHTML = chapters.map((item) => {
    const short = item.unit.split(" ").slice(1).join(" ") || item.unit;
    const points = String(item.concepts || "").split("；").filter(Boolean).slice(0, 3);
    return `
      <article class="course-card">
        <span class="course-num">${esc(item.unit)}</span>
        <h3>${esc(short)}</h3>
        <p class="course-q">${esc(item.question)}</p>
        <ul class="course-points">${points.map((point) => `<li>${esc(point)}</li>`).join("")}</ul>
        <div class="course-events">对应事件 <b>${esc(item.events)}</b></div>
      </article>
    `;
  }).join("");
}

/* ---------- 计分与人数 ---------- */
function renderScoreTables() {
  const scoreRows = [
    ["核查员", "最终投票选择本局真相", 3],
    ["核查员", "准确指认出一名剪辑怪（+2/人）", 2],
    ["核查员", "被误导投错另一结局", -2],
    ["剪辑怪 / 标题党", "自己翻面篡改的线索成功每误导 1 人投错", 1],
    ["剪辑怪 / 标题党", "隐藏身份至结束未被多数人识破", 4],
    ["剪辑怪 / 标题党", "投票阶段被成功指认出身份", -3],
    ["吃瓜群众", "最终投票选择本局真相", 2],
    ["吃瓜群众", "答对本局事件的【核心追问选择题】", 1],
    ["吃瓜群众", "准确指认出一名剪辑怪（+2/人）", 2],
    ["吃瓜群众", "盲目跟风投错另一结局", -2],
  ];
  const scoreTable = $("#scoreTable");
  if (scoreTable) {
    scoreTable.innerHTML = scoreRows.map(([role, item, points]) => `
      <div class="score-row">
        <span class="score-role">${esc(role)}</span>
        <span class="score-item">${esc(item)}</span>
        <span class="score-points ${points > 0 ? "plus" : "minus"}">${points > 0 ? "+" : ""}${points}</span>
      </div>
    `).join("");
  }

  const playerRows = [
    ["6 人", "1", "1", "4", "3 张"],
    ["7 人", "2", "1", "4", "3 张"],
    ["8 人", "2", "2", "4", "3 张"],
    ["9 人", "2", "2", "5", "3 张"],
    ["10 人", "3", "2", "5", "3 张"],
  ];
  const playerTable = $("#playerTable");
  if (playerTable) {
    playerTable.innerHTML = `
      <div class="player-row"><span>人数</span><span>核查</span><span>剪辑</span><span>吃瓜</span><span>翻面</span></div>
      ${playerRows.map(([players, check, clip, crowd, flip]) => `
        <div class="player-row"><b>${players}</b><span>${check}</span><span>${clip}</span><span>${crowd}</span><span>${flip}</span></div>
      `).join("")}
    `;
  }
}

/* ---------- 交互绑定 ---------- */
function bindExperience() {
  const view = $("#expView");
  if (!view) return;

  view.addEventListener("click", (event) => {
    const start = event.target.closest("[data-start]");
    if (start) {
      startEvent(Number(start.dataset.start));
      return;
    }

    const open = event.target.closest("[data-open]");
    if (open) {
      openReader(Number(open.dataset.open));
      return;
    }

    const card = event.target.closest("[data-card]");
    if (card) {
      const index = Number(card.dataset.card);
      if (state.phase === 3) toggleAccuse(index);
      else openReader(index);
      return;
    }

    const action = event.target.closest("[data-action]");
    if (action) {
      handleAction(action.dataset.action);
      return;
    }

    const quiz = event.target.closest("[data-quiz]");
    if (quiz) {
      selectQuiz(Number(quiz.dataset.quiz), Number(quiz.dataset.opt));
      return;
    }

    const truth = event.target.closest("[data-truth]");
    if (truth) {
      selectTruth(truth.dataset.truth);
      return;
    }

    const revealSide = event.target.closest("[data-reveal-side]");
    if (revealSide) {
      const index = Number(revealSide.dataset.revealSide);
      state.revealSide[index] = revealSide.dataset.side;
      const cardEl = revealSide.closest("[data-reveal]");
      if (cardEl) {
        const eventData = currentEvent();
        const [num, title, front, back, method] = eventData.extra[index];
        const flipped = state.flipped.includes(index);
        const side = state.revealSide[index] || "shown";
        const text = side === "shown" ? (flipped ? back : front) : (flipped ? front : back);
        const textEl = $(".reveal-text", cardEl);
        if (textEl) textEl.textContent = text;
        $$("[data-reveal-side]", cardEl).forEach((btn) => {
          btn.classList.toggle("is-active", btn.dataset.side === side);
        });
      }
      return;
    }
  });

  view.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest("[data-card]");
    if (!card) return;
    event.preventDefault();
    const index = Number(card.dataset.card);
    if (state.phase === 3) toggleAccuse(index);
    else openReader(index);
  });

  const reset = $("#expReset");
  if (reset) reset.addEventListener("click", resetToPicker);
}

function bindSearch() {
  const input = $("#libSearch");
  if (input) input.addEventListener("input", renderLibrary);

  const table = $("#libraryTable");
  if (table) {
    table.addEventListener("click", (event) => {
      const row = event.target.closest("[data-archive]");
      if (row) openArchive(Number(row.dataset.archive));
    });
  }
}

function bindNav() {
  const nav = $("#siteNav");
  const menu = $("#navMenu");
  const mobile = $("#mobileMenu");

  window.addEventListener(
    "scroll",
    () => {
      if (nav) nav.classList.toggle("is-scrolled", window.scrollY > 24);
    },
    { passive: true }
  );

  if (menu && mobile) {
    menu.addEventListener("click", () => {
      const open = !mobile.classList.contains("is-open");
      mobile.classList.toggle("is-open", open);
      menu.setAttribute("aria-expanded", String(open));
      mobile.setAttribute("aria-hidden", String(!open));
    });
    $$("a", mobile).forEach((link) => {
      link.addEventListener("click", () => {
        mobile.classList.remove("is-open");
        menu.setAttribute("aria-expanded", "false");
        mobile.setAttribute("aria-hidden", "true");
      });
    });
  }

  const navLinks = $$(".nav-links a");
  const sectionIds = ["manifesto", "course", "how", "roles", "experience", "library", "score"];
  const linkMap = new Map();
  navLinks.forEach((link) => {
    const id = link.getAttribute("href")?.replace("#", "");
    if (id) linkMap.set(id, link);
  });

  const updateActive = () => {
    const threshold = window.scrollY + 150;
    let current = null;
    sectionIds.forEach((id) => {
      const section = document.getElementById(id);
      if (section && section.offsetTop <= threshold) current = id;
    });
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 24) {
      current = sectionIds[sectionIds.length - 1];
    }
    linkMap.forEach((link, id) => link.classList.toggle("is-active", id === current));
  };

  window.addEventListener("scroll", updateActive, { passive: true });
  updateActive();
}

function bindModal() {
  const modal = $("#modal");
  if (!modal) return;

  modal.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) {
      closeModal();
      return;
    }
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      state.archiveTab = tab.dataset.tab;
      $("#modalContent").innerHTML = archiveHTML();
      return;
    }
    const check = event.target.closest("[data-check]");
    if (check) {
      handleCheck(Number(check.dataset.check));
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!modal.classList.contains("is-open")) return;
    if (event.key === "Escape") {
      closeModal();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = $$(
      'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])',
      modal
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

let lastFocused = null;
function openModal() {
  const modal = $("#modal");
  if (!modal) return;
  lastFocused = document.activeElement;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  setTimeout(() => $(".modal-close", modal)?.focus(), 60);
}

function closeModal() {
  const modal = $("#modal");
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
}

init();
