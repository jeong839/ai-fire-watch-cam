// FireWatch 360 - AI IoT 스마트 화재 감시 홈캠 앱 로직
const STORAGE_KEY = "firewatch360_config_v1";
const LOGS_KEY = "firewatch360_local_logs_v1";

const DEFAULT_CONFIG = {
  esp32Url: "http://172.30.1.77:81/stream",
  nodemcuUrl: "http://172.30.1.80",
  supabaseUrl: "",
  supabaseKey: "",
};

const state = {
  config: loadConfig(),
  demoMode: true,
  pan: 180,        // 0 ~ 360도 (전선 꼬임 방지 왕복 제한)
  tilt: 90,        // 20 ~ 160도 (SG90 안전 가동 범위)
  patrol: false,
  patrolDir: 1,
  alarmActive: false,
  lastLoggedAlarm: false,
  sensors: {
    flame: false,
    gas: 142,
    temp: 24.2,
    humi: 48,
  },
  supabase: null,
  localLogs: loadLocalLogs(),
};

const el = {
  brandDot: document.getElementById("brandDot"),
  connectionSubtitle: document.getElementById("connectionSubtitle"),
  modeToggleBtn: document.getElementById("modeToggleBtn"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  settingsModal: document.getElementById("settingsModal"),
  settingsForm: document.getElementById("settingsForm"),
  resetSettingsBtn: document.getElementById("resetSettingsBtn"),
  esp32UrlInput: document.getElementById("esp32UrlInput"),
  nodemcuUrlInput: document.getElementById("nodemcuUrlInput"),
  supabaseUrlInput: document.getElementById("supabaseUrlInput"),
  supabaseKeyInput: document.getElementById("supabaseKeyInput"),

  statusBanner: document.getElementById("statusBanner"),
  statusBadge: document.getElementById("statusBadge"),
  statusText: document.getElementById("statusText"),
  bannerMuteBtn: document.getElementById("bannerMuteBtn"),

  esp32Stream: document.getElementById("esp32Stream"),
  demoCanvas: document.getElementById("demoCanvas"),
  livePill: document.getElementById("livePill"),
  hudTime: document.getElementById("hudTime"),
  hudAngle: document.getElementById("hudAngle"),
  hudAiLabel: document.getElementById("hudAiLabel"),

  patrolToggle: document.getElementById("patrolToggle"),
  panValue: document.getElementById("panValue"),
  tiltValue: document.getElementById("tiltValue"),
  panBar: document.getElementById("panBar"),
  tiltBar: document.getElementById("tiltBar"),

  flameCard: document.getElementById("flameCard"),
  gasCard: document.getElementById("gasCard"),
  tempCard: document.getElementById("tempCard"),
  flameVal: document.getElementById("flameVal"),
  gasVal: document.getElementById("gasVal"),
  gasBar: document.getElementById("gasBar"),
  tempVal: document.getElementById("tempVal"),
  humiVal: document.getElementById("humiVal"),

  muteBuzzerBtn: document.getElementById("muteBuzzerBtn"),
  testAlarmBtn: document.getElementById("testAlarmBtn"),
  call119Btn: document.getElementById("call119Btn"),
  emergencyModal: document.getElementById("emergencyModal"),
  cancel119Btn: document.getElementById("cancel119Btn"),

  dbStatusText: document.getElementById("dbStatusText"),
  refreshLogsBtn: document.getElementById("refreshLogsBtn"),
  logList: document.getElementById("logList"),
  toast: document.getElementById("toast"),
};

function loadConfig() {
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

function loadLocalLogs() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOGS_KEY) || "[]");
    if (saved.length > 0) return saved;
  } catch {}
  return [
    {
      level: "info",
      message: "FireWatch 360 시스템 초기화 완료",
      gas_ppm: 140,
      temp_c: 24.1,
      pan_angle: 180,
      created_at: new Date().toISOString(),
    },
  ];
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add("hidden"), 2400);
}

// ---------- Supabase 연동 ----------
function initSupabase() {
  const { supabaseUrl, supabaseKey } = state.config;
  if (supabaseUrl && supabaseKey && window.supabase) {
    try {
      state.supabase = window.supabase.createClient(supabaseUrl, supabaseKey);
      el.dbStatusText.textContent = "Supabase 실시간 DB 연동됨 (fire_logs)";
      fetchLogs();
      return;
    } catch (err) {
      console.error("Supabase init error:", err);
    }
  }
  state.supabase = null;
  el.dbStatusText.textContent = "Supabase 미연동 · 브라우저 로컬 기록 표시 중";
  renderLogs(state.localLogs);
}

async function addLog(level, message) {
  const entry = {
    level,
    message,
    flame_detected: state.sensors.flame,
    gas_ppm: Math.round(state.sensors.gas),
    temp_c: Number(state.sensors.temp.toFixed(1)),
    humi_pct: Math.round(state.sensors.humi),
    pan_angle: state.pan,
    tilt_angle: state.tilt,
    created_at: new Date().toISOString(),
  };

  state.localLogs.unshift(entry);
  state.localLogs = state.localLogs.slice(0, 20);
  localStorage.setItem(LOGS_KEY, JSON.stringify(state.localLogs));

  if (state.supabase) {
    const { error } = await state.supabase.from("fire_logs").insert([
      {
        level: entry.level,
        message: entry.message,
        flame_detected: entry.flame_detected,
        gas_ppm: entry.gas_ppm,
        temp_c: entry.temp_c,
        humi_pct: entry.humi_pct,
        pan_angle: entry.pan_angle,
        tilt_angle: entry.tilt_angle,
      },
    ]);
    if (error) {
      showToast("Supabase 저장 오류 (로컬에 임시 저장됨)");
    } else {
      await fetchLogs();
      return;
    }
  }
  renderLogs(state.localLogs);
}

async function fetchLogs() {
  if (!state.supabase) {
    renderLogs(state.localLogs);
    return;
  }
  const { data, error } = await state.supabase
    .from("fire_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    el.dbStatusText.textContent = "Supabase 조회 실패 · 설정/SQL 확인 필요";
    renderLogs(state.localLogs);
    return;
  }
  renderLogs(data || []);
}

function renderLogs(logs) {
  el.logList.innerHTML = "";
  if (!logs.length) {
    el.logList.innerHTML = `<li class="log-item"><span class="log-meta">아직 기록된 이벤트가 없습니다.</span></li>`;
    return;
  }
  for (const item of logs) {
    const li = document.createElement("li");
    li.className = "log-item";
    const labelMap = { danger: "화재", warning: "주의", info: "제어" };
    const badge = labelMap[item.level] || "로그";
    const timeStr = new Date(item.created_at).toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    li.innerHTML = `
      <div>
        <div><span class="log-pill ${item.level || "info"}">${badge}</span><strong>${item.message}</strong></div>
        <div class="log-meta">가스 ${item.gas_ppm ?? "-"}ppm · 온도 ${item.temp_c ?? "-"}°C · 각도 ${item.pan_angle ?? "-"}°</div>
      </div>
      <span class="log-time">${timeStr}</span>
    `;
    el.logList.appendChild(li);
  }
}

// ---------- 하드웨어(NodeMCU / ESP32-CAM) 제어 ----------
async function sendNodeMcuCommand(path) {
  if (state.demoMode || !state.config.nodemcuUrl) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    await fetch(`${state.config.nodemcuUrl.replace(/\/$/, "")}${path}`, {
      signal: controller.signal,
    });
  } catch {
    showToast("NodeMCU 응답 없음 (Wi-Fi / IP 확인)");
  } finally {
    clearTimeout(timer);
  }
}

async function pollNodeMcuStatus() {
  if (state.demoMode || !state.config.nodemcuUrl) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch(`${state.config.nodemcuUrl.replace(/\/$/, "")}/status`, {
      signal: controller.signal,
    });
    if (!res.ok) return;
    const data = await res.json();
    state.sensors = {
      flame: Boolean(data.flame),
      gas: Number(data.gas ?? 0),
      temp: Number(data.temp ?? 0),
      humi: Number(data.humi ?? 0),
    };
    state.alarmActive = Boolean(data.alarm);
    if (typeof data.pan === "number" && typeof data.tilt === "number") {
      updateAngles(data.pan, data.tilt, false);
    }
    renderSensors();

    if (state.alarmActive && !state.lastLoggedAlarm) {
      state.lastLoggedAlarm = true;
      playBeep();
      addLog("danger", "실제 하드웨어 화재 센서 경보 감지!");
    } else if (!state.alarmActive) {
      state.lastLoggedAlarm = false;
    }
  } catch {
    // 오프라인 시 UI 유지
  } finally {
    clearTimeout(timer);
  }
}

function updateAngles(pan, tilt, sendHardware = true) {
  state.pan = Math.max(0, Math.min(360, pan));
  state.tilt = Math.max(20, Math.min(160, tilt));

  el.panValue.textContent = `${state.pan}°`;
  el.tiltValue.textContent = `${state.tilt}°`;
  el.panBar.style.width = `${(state.pan / 360) * 100}%`;
  el.tiltBar.style.width = `${(state.tilt / 180) * 100}%`;
  el.hudAngle.textContent = `PAN ${state.pan}° · TILT ${state.tilt}°`;

  if (sendHardware) {
    sendNodeMcuCommand(`/move?pan=${state.pan}&tilt=${state.tilt}`);
  }
}

function applyModeUI() {
  if (state.demoMode) {
    el.modeToggleBtn.textContent = "데모 모드";
    el.connectionSubtitle.textContent = "데모 시뮬레이션 모드";
    el.livePill.innerHTML = `<span class="live-dot"></span>DEMO LIVE`;
    el.esp32Stream.classList.add("hidden");
    el.demoCanvas.classList.remove("hidden");
  } else {
    el.modeToggleBtn.textContent = "실기기 연동";
    el.connectionSubtitle.textContent = `ESP32-CAM · ${state.config.esp32Url}`;
    el.livePill.innerHTML = `<span class="live-dot"></span>ESP32 LIVE`;
    el.esp32Stream.src = state.config.esp32Url;
    el.esp32Stream.classList.remove("hidden");
    el.demoCanvas.classList.add("hidden");
    pollNodeMcuStatus();
  }
}

// ---------- 센서 & 경보 UI ----------
function renderSensors() {
  const { flame, gas, temp, humi } = state.sensors;

  el.flameVal.textContent = flame ? "화염 감지!" : "안전";
  el.flameCard.classList.toggle("alert", flame);

  el.gasVal.textContent = Math.round(gas);
  const gasPct = Math.min(100, (gas / 800) * 100);
  el.gasBar.style.width = `${gasPct}%`;
  el.gasBar.style.background = gas >= 450 ? "#ef4444" : gas >= 260 ? "#f59e0b" : "#22c55e";
  el.gasCard.classList.toggle("alert", gas >= 450);

  el.tempVal.textContent = temp.toFixed(1);
  el.tempCard.classList.toggle("alert", temp >= 50);
  el.humiVal.textContent = Math.round(humi);

  if (state.alarmActive || flame || gas >= 450 || temp >= 50) {
    el.statusBanner.className = "status-banner danger";
    el.statusBadge.textContent = "🚨 화재 경보 발생!";
    el.statusText.textContent = "화재 지점 조준 고정 · 현장 부저 및 빨간 LED 작동 중";
    el.bannerMuteBtn.classList.remove("hidden");
    el.hudAiLabel.textContent = "AI 감지: 🔥 화염/연기 경보";
    el.brandDot.style.background = "#ef4444";
  } else if (gas >= 260 || temp >= 38) {
    el.statusBanner.className = "status-banner warning";
    el.statusBadge.textContent = "⚠️ 주의 단계";
    el.statusText.textContent = "가스 또는 온도 상승 감지 · 화면을 확인하세요";
    el.bannerMuteBtn.classList.add("hidden");
    el.hudAiLabel.textContent = "AI 감지: 주의 관찰";
    el.brandDot.style.background = "#f59e0b";
  } else {
    el.statusBanner.className = "status-banner normal";
    el.statusBadge.textContent = "정상 감시 중";
    el.statusText.textContent = state.patrol
      ? "360° 왕복 자동 순찰 및 3중 센서 감시 중"
      : "모든 센서 정상 · 사각지대 순찰 대기";
    el.bannerMuteBtn.classList.add("hidden");
    el.hudAiLabel.textContent = "AI 감지: 정상";
    el.brandDot.style.background = "#22c55e";
  }
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.18);
  } catch {}
}

function triggerFireSimulation() {
  state.alarmActive = true;
  state.patrol = false;
  el.patrolToggle.checked = false;
  state.sensors = { flame: true, gas: 560, temp: 56.8, humi: 31 };
  renderSensors();
  playBeep();
  addLog("danger", "화재 감지 시뮬레이션 경보 발생 (불꽃 + 가스 급증)");
  showToast("화재 경보 시뮬레이션이 시작되었습니다");
}

function muteAlarm() {
  state.alarmActive = false;
  state.lastLoggedAlarm = false;
  if (state.demoMode) {
    state.sensors = { flame: false, gas: 145, temp: 24.4, humi: 48 };
  }
  renderSensors();
  sendNodeMcuCommand("/buzzer?off=1");
  addLog("info", "사용자가 현장 부저 경보를 해제함");
  showToast("현장 부저 및 경보를 해제했습니다");
}

// ---------- 데모 카메라 캔버스 렌더링 ----------
function startDemoCanvas() {
  const ctx = el.demoCanvas.getContext("2d");
  let tick = 0;

  function draw() {
    tick += 1;
    const w = el.demoCanvas.width;
    const h = el.demoCanvas.height;

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, w, h);

    const shiftX = ((state.pan - 180) / 180) * 120;
    const shiftY = ((state.tilt - 90) / 90) * 50;

    ctx.strokeStyle = "rgba(59, 130, 246, 0.16)";
    ctx.lineWidth = 1;
    for (let x = -160; x <= w + 160; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x - shiftX, 0);
      ctx.lineTo(x - shiftX, h);
      ctx.stroke();
    }
    for (let y = -80; y <= h + 80; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y - shiftY);
      ctx.lineTo(w, y - shiftY);
      ctx.stroke();
    }

    const boxX = w * 0.5 - shiftX;
    const boxY = h * 0.58 - shiftY;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.strokeRect(boxX - 90, boxY - 40, 180, 90);
    ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
    ctx.font = "12px sans-serif";
    ctx.fillText("MINI ROOM SET (ZONE A)", boxX - 72, boxY - 48);

    if (state.alarmActive) {
      const pulse = 0.5 + 0.5 * Math.sin(tick * 0.2);
      const grad = ctx.createRadialGradient(boxX, boxY, 8, boxX, boxY, 72);
      grad.addColorStop(0, `rgba(255, 220, 80, ${0.85})`);
      grad.addColorStop(0.5, `rgba(239, 68, 68, ${0.55 + pulse * 0.25})`);
      grad.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(boxX, boxY, 72, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(boxX - 58, boxY - 52, 116, 104);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(boxX - 58, boxY - 72, 116, 20);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText("FIRE 97.4%", boxX - 42, boxY - 58);
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 14, h / 2);
    ctx.lineTo(w / 2 + 14, h / 2);
    ctx.moveTo(w / 2, h / 2 - 14);
    ctx.lineTo(w / 2, h / 2 + 14);
    ctx.stroke();

    requestAnimationFrame(draw);
  }
  draw();
}

// ---------- 이벤트 바인딩 ----------
document.querySelectorAll(".dpad-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const dir = btn.dataset.dir;
    state.patrol = false;
    el.patrolToggle.checked = false;
    if (dir === "left") updateAngles(state.pan - 30, state.tilt);
    if (dir === "right") updateAngles(state.pan + 30, state.tilt);
    if (dir === "up") updateAngles(state.pan, state.tilt + 15);
    if (dir === "down") updateAngles(state.pan, state.tilt - 15);
    if (dir === "home") updateAngles(180, 90);
  });
});

document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.patrol = false;
    el.patrolToggle.checked = false;
    updateAngles(Number(btn.dataset.pan), state.tilt);
  });
});

el.patrolToggle.addEventListener("change", () => {
  state.patrol = el.patrolToggle.checked;
  sendNodeMcuCommand(`/patrol?on=${state.patrol ? 1 : 0}`);
  renderSensors();
  showToast(state.patrol ? "자동 순찰 시작 (0°↔360° 왕복)" : "자동 순찰 정지");
});

el.modeToggleBtn.addEventListener("click", () => {
  state.demoMode = !state.demoMode;
  applyModeUI();
  showToast(state.demoMode ? "데모 모드로 전환됨" : "실제 ESP32-CAM & NodeMCU 연동 모드");
});

el.testAlarmBtn.addEventListener("click", triggerFireSimulation);
el.muteBuzzerBtn.addEventListener("click", muteAlarm);
el.bannerMuteBtn.addEventListener("click", muteAlarm);

el.call119Btn.addEventListener("click", () => el.emergencyModal.classList.remove("hidden"));
el.cancel119Btn.addEventListener("click", () => el.emergencyModal.classList.add("hidden"));

el.openSettingsBtn.addEventListener("click", () => {
  el.esp32UrlInput.value = state.config.esp32Url;
  el.nodemcuUrlInput.value = state.config.nodemcuUrl;
  el.supabaseUrlInput.value = state.config.supabaseUrl;
  el.supabaseKeyInput.value = state.config.supabaseKey;
  el.settingsModal.classList.remove("hidden");
});

el.closeSettingsBtn.addEventListener("click", () => el.settingsModal.classList.add("hidden"));

el.settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  state.config = {
    esp32Url: el.esp32UrlInput.value.trim() || DEFAULT_CONFIG.esp32Url,
    nodemcuUrl: el.nodemcuUrlInput.value.trim() || DEFAULT_CONFIG.nodemcuUrl,
    supabaseUrl: el.supabaseUrlInput.value.trim(),
    supabaseKey: el.supabaseKeyInput.value.trim(),
  };
  saveConfig(state.config);
  el.settingsModal.classList.add("hidden");
  applyModeUI();
  initSupabase();
  showToast("설정이 저장되었습니다");
});

el.resetSettingsBtn.addEventListener("click", () => {
  state.config = { ...DEFAULT_CONFIG };
  saveConfig(state.config);
  el.settingsModal.classList.add("hidden");
  applyModeUI();
  initSupabase();
  showToast("기본 설정으로 초기화되었습니다");
});

el.refreshLogsBtn.addEventListener("click", () => {
  fetchLogs();
  showToast("로그를 새로고침했습니다");
});

// 주기적 업데이트
setInterval(() => {
  el.hudTime.textContent = new Date().toLocaleTimeString("ko-KR", { hour12: false });

  if (state.demoMode && state.patrol && !state.alarmActive) {
    let nextPan = state.pan + state.patrolDir * 15;
    if (nextPan >= 360) {
      nextPan = 360;
      state.patrolDir = -1;
    } else if (nextPan <= 0) {
      nextPan = 0;
      state.patrolDir = 1;
    }
    updateAngles(nextPan, state.tilt, false);
  }
}, 1000);

setInterval(() => {
  if (state.demoMode) {
    if (!state.alarmActive) {
      state.sensors.gas = Math.max(110, Math.min(180, state.sensors.gas + (Math.random() * 10 - 5)));
      state.sensors.temp = Math.max(22.5, Math.min(26.5, state.sensors.temp + (Math.random() * 0.4 - 0.2)));
      renderSensors();
    }
  } else {
    pollNodeMcuStatus();
  }
}, 2000);

// 초기 실행
updateAngles(180, 90, false);
applyModeUI();
renderSensors();
initSupabase();
startDemoCanvas();
