
// ユーザーがリクエストしたデフォルトの身内ネタリスト
const initialSentences = [
  { text: "お前ら頭悪いなあ！！！", romaji: "omaera atamawarui naa!!!" },
  { text: "飯がまずくなるだろ！！", romaji: "meshi ga mazukunarudaro!!" },
  { text: "リテラのお友達", romaji: "ritera no otomodachi" },
  { text: "それじゃあ授業はじめよぉう", romaji: "sorejaa jugyou hajimeyou" },
  { text: "ごめんトラブルバスター行ってた", romaji: "gomen toraburubasutaa itteta" },
  { text: "みんな今日のテスト、これ？これ？それとも、これ？え、まさかこれの人はいないよね？", romaji: "minna kyounotesuto, kore? kore? soretomo, kore? e, masaka korenohitohainaiyone?" },
  { text: "はいじゃあ場合分けします", romaji: "hai jaa baaiwakeshimasu" },
  { text: "これ割と間違えやすいので気をつけて", romaji: "kore warito machigaeyasuinode kiwotukete" },
  { text: "多読レッスンリテラ", romaji: "tadoku ressun ritera" }
];

// LocalStorage からロードするか、初回は initialSentences を使う（全ての文章をユーザーが管理可能に）
let sentencePool = JSON.parse(localStorage.getItem('sunrise_pool_v8')) || initialSentences;

let selectedMode = 'time'; // 'time' or 'endless'
let gameActive = false;
let score = 0;
let combo = 0;
let maxCombo = 0;
let timeLeft = 60.0;
let timerInterval = null;
let totalKeyCount = 0;
let errorKeyCount = 0;
let keyStats = {};
let currentSentence = null;
let currentRomajiTarget = "";
let currentRomajiTyped = "";

// 編集機能のステート
let editingIndex = -1;

// --- モード選択 ---
function selectMode(mode) {
  selectedMode = mode;
  document.querySelectorAll('.mode-card').forEach(card => card.classList.remove('selected'));
  document.getElementById(`card-${mode}`).classList.add('selected');
}

// --- モーダル・編集ロジック ---
function openCustomModal() {
  renderCustomList();
  document.getElementById('customModal').classList.add('open');
}
function closeCustomModal() {
  document.getElementById('customModal').classList.remove('open');
  cancelEdit();
}

function editCustomSentence(index) {
  const item = sentencePool[index];
  document.getElementById('inputCustomText').value = item.text;
  document.getElementById('inputCustomRomaji').value = item.romaji;
  editingIndex = index;
  
  const btnSubmit = document.getElementById('btnSubmitCustom');
  btnSubmit.innerHTML = "📝 この内容で更新する";
  btnSubmit.style.background = "linear-gradient(135deg, #108981 0%, #059669 100%)";
  
  document.getElementById('btnCancelEdit').style.display = "block";
}

function cancelEdit() {
  document.getElementById('inputCustomText').value = '';
  document.getElementById('inputCustomRomaji').value = '';
  editingIndex = -1;
  
  const btnSubmit = document.getElementById('btnSubmitCustom');
  btnSubmit.innerHTML = "リストに追加する";
  btnSubmit.style.background = "linear-gradient(135deg, var(--accent) 0%, #FF8A00 100%)";
  
  document.getElementById('btnCancelEdit').style.display = "none";
}

function saveCustomSentence() {
  const text = document.getElementById('inputCustomText').value.trim();
  const romaji = document.getElementById('inputCustomRomaji').value.trim();
  
  if (!text || !romaji) {
    alert('「表示テキスト」と「よみがなローマ字」の両方を入力してください！');
    return;
  }
  
  if (editingIndex >= 0) {
    sentencePool[editingIndex] = { text, romaji };
  } else {
    sentencePool.push({ text, romaji });
  }
  
  localStorage.setItem('sunrise_pool_v8', JSON.stringify(sentencePool));
  cancelEdit();
  renderCustomList();
}

function deleteCustomSentence(index) {
  if (confirm("この例文を削除してもよろしいですか？")) {
    sentencePool.splice(index, 1);
    localStorage.setItem('sunrise_pool_v8', JSON.stringify(sentencePool));
    renderCustomList();
  }
}

function renderCustomList() {
  const container = document.getElementById('customListContainer');
  if (sentencePool.length === 0) {
    container.innerHTML = '<div style="color:var(--text-sub); font-size:12px; text-align:center; padding:15px;">登録されている例文はありません。<br>新しく追加してください。</div>';
    return;
  }
  container.innerHTML = sentencePool.map((item, idx) => `
    <div class="custom-item-row">
      <div class="custom-item-info">
        <b>${item.text}</b>
        <small>${item.romaji}</small>
      </div>
      <div class="item-actions">
        <button class="btn-edit-item" onclick="editCustomSentence(${idx})">編集</button>
        <button class="btn-delete-item" onclick="deleteCustomSentence(${idx})">削除</button>
      </div>
    </div>
  `).join('');
}


// --- 究極のバグ回避・UX向上ロジック ---
// 入力してほしい「純粋なアルファベットと数字」だけを抽出し、
// 全角英数字は半角に変換、スペースや記号は「打たなくていいように」すべて除去する
function normalizeTargetRomaji(str) {
  // 1. 全角英数字・記号を半角に変換
  let s = str.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  // 2. スペース、読点、ピリオド、感嘆符、疑問符、ハイフンなどの記号を完全に除去
  // (タイピングゲームのターゲットとしては英数字のみを残すのが最もストレスフリー)
  s = s.replace(/[^a-zA-Z0-9]/g, '');
  return s.toLowerCase();
}

// --- ゲームロジック ---
function startGame() {
  if (sentencePool.length === 0) {
    alert("例文リストが空です。⚙️例文マネージャーから文章を追加してください！");
    return;
  }

  document.getElementById('screen-title').classList.remove('active');
  document.getElementById('screen-result').classList.remove('active');
  document.getElementById('screen-game').classList.add('active');
  
  score = 0; combo = 0; maxCombo = 0; timeLeft = 60.0;
  totalKeyCount = 0; errorKeyCount = 0; keyStats = {};
  updateStatsUI();
  
  const guideSetting = document.getElementById('guideToggle').value;
  const vk = document.getElementById('virtualKeyboard');
  if (guideSetting === 'on') {
    vk.style.display = 'flex';
  } else {
    vk.style.display = 'none';
  }
  
  gameActive = true;
  nextSentence();
  
  clearInterval(timerInterval);
  
  if (selectedMode === 'time') {
    timerInterval = setInterval(() => {
      timeLeft -= 0.1;
      if (timeLeft <= 0) {
        timeLeft = 0;
        endGame();
      }
      updateTimeAndWpm();
    }, 100);
  } else {
    // Endless mode
    document.getElementById('ui-time').textContent = "∞";
    let elapsedSec = 0;
    timerInterval = setInterval(() => {
      elapsedSec += 0.1;
      let elapsedMin = elapsedSec / 60;
      let wpm = elapsedMin > 0 ? Math.round((totalKeyCount / 5) / elapsedMin) : 0;
      document.getElementById('ui-wpm').textContent = wpm;
    }, 100);
  }
  
  initCanvas();
}

function updateTimeAndWpm() {
  document.getElementById('ui-time').textContent = timeLeft.toFixed(1) + 's';
  let elapsedMin = (60.0 - timeLeft) / 60;
  let wpm = elapsedMin > 0 ? Math.round((totalKeyCount / 5) / elapsedMin) : 0;
  document.getElementById('ui-wpm').textContent = wpm;
}

function nextSentence() {
  const item = sentencePool[Math.floor(Math.random() * sentencePool.length)];
  currentSentence = item.text;
  // ここで空白や記号を自動で除去した「打つべき文字」だけを抽出
  currentRomajiTarget = normalizeTargetRomaji(item.romaji);
  currentRomajiTyped = "";
  renderSentenceUI();
}

function renderSentenceUI() {
  document.getElementById('sentenceDisplay').textContent = currentSentence;
  let remaining = currentRomajiTarget.slice(currentRomajiTyped.length);
  let rHtml = `<span class="typed-romaji">${currentRomajiTyped}</span>${remaining}`;
  document.getElementById('romajiDisplay').innerHTML = rHtml;
}

// --- 入力ハンドリング ---
window.addEventListener('keydown', (e) => {
  if (!gameActive) return;
  // スペースキーで画面がスクロールするのを防ぐ
  if (e.key === " ") e.preventDefault(); 
  handleInput(e.key.toLowerCase());
});

document.querySelectorAll('.k-key').forEach(btn => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!gameActive) return;
    const key = btn.getAttribute('data-key');
    handleInput(key);
    btn.classList.add('active');
    setTimeout(() => btn.classList.remove('active'), 100);
  });
});

function highlightVirtualKey(char) {
  const el = document.querySelector(`.k-key[data-key="${char}"]`);
  if (el) {
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 100);
  }
}

function handleInput(key) {
  // 打つ対象は英数字のみなので、英数字以外の入力は無視する
  const validPattern = /^[a-z0-9]$/;
  if (validPattern.test(key) && key.length === 1) {
    highlightVirtualKey(key);
    totalKeyCount++;
    checkTyping(key);
  }
}

function checkTyping(char) {
  let expected = currentRomajiTarget[currentRomajiTyped.length];
  
  if (char === expected) {
    currentRomajiTyped += char;
    score += (combo >= 30 ? 200 : 100);
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    updateStatsUI();
    
    if (currentRomajiTyped === currentRomajiTarget) {
      score += 500;
      nextSentence();
    } else {
      renderSentenceUI();
    }
  } else {
    // ミスタイプ
    errorKeyCount++;
    keyStats[expected] = (keyStats[expected] || 0) + 1;
    combo = 0;
    updateStatsUI();
    
    // エラー時の視覚的フィードバック（赤ハイライト）
    let remaining = currentRomajiTarget.slice(currentRomajiTyped.length);
    let rHtml = `<span class="typed-romaji">${currentRomajiTyped}</span><span class="error-romaji">${remaining[0]}</span>${remaining.slice(1)}`;
    document.getElementById('romajiDisplay').innerHTML = rHtml;
    
    // 画面シェイク
    const box = document.getElementById('typingBox');
    box.style.transform = 'translateX(-12px)';
    setTimeout(() => box.style.transform = 'translateX(10px)', 40);
    setTimeout(() => box.style.transform = 'translateX(0)', 80);
  }
}

function updateStatsUI() {
  document.getElementById('ui-score').textContent = String(score).padStart(6, '0');
  document.getElementById('ui-combo').textContent = combo;
  const feverBadge = document.getElementById('feverBadge');
  if (combo >= 30) {
    feverBadge.classList.add('active');
  } else {
    feverBadge.classList.remove('active');
  }
}

function endGame() {
  gameActive = false;
  clearInterval(timerInterval);
  document.getElementById('screen-game').classList.remove('active');
  document.getElementById('screen-result').classList.add('active');
  
  document.getElementById('resScore').textContent = score;
  document.getElementById('resCombo').textContent = maxCombo;
  
  let accuracy = totalKeyCount > 0 ? Math.max(0, Math.round(((totalKeyCount - errorKeyCount) / totalKeyCount) * 100)) : 0;
  document.getElementById('resAccuracy').textContent = accuracy + '%';
  
  let finalWpm = Math.round((totalKeyCount / 5) / (selectedMode === 'time' ? 1.0 : (totalKeyCount/5)/100 || 1.0)); // endlessの場合のWPM計算はアバウトなので表示のみ合わせる
  if (selectedMode === 'time') {
    document.getElementById('resWpm').textContent = finalWpm;
  } else {
    document.getElementById('resWpm').textContent = document.getElementById('ui-wpm').textContent;
  }
  
  let rank = "S+";
  if (score < 2000) rank = "C";
  else if (score < 5000) rank = "B";
  else if (score < 10000) rank = "A";
  else if (score < 18000) rank = "S";
  document.getElementById('resRank').textContent = rank;
  
  renderWeakKeys();
}

function renderWeakKeys() {
  const sorted = Object.entries(keyStats).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const container = document.getElementById('weakKeysList');
  if (sorted.length === 0) {
    container.innerHTML = '<span class="weak-tag" style="background:#F0FDF4; border-color:#86EFAC; color:#15803D;">パーフェクト！ミスなし✨</span>';
    return;
  }
  container.innerHTML = sorted.map(([k, count]) => {
    return `<span class="weak-tag">「${k.toUpperCase()}」 (${count}回)</span>`;
  }).join('');
}

function returnToTitle() {
  document.getElementById('screen-result').classList.remove('active');
  document.getElementById('screen-title').classList.add('active');
}

// --- Background Canvas Animation ---
function initCanvas() {
  const canvas = document.getElementById('bgCanvas');
  const ctx = canvas.getContext('2d');
  
  const resizeCanvas = () => {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
  };
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  
  let particles = [];
  for (let i = 0; i < 40; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      speed: 1 + Math.random() * 3,
      size: 1 + Math.random() * 2
    });
  }
  
  function animate() {
    if (!gameActive) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#38BDF8';
    
    particles.forEach(p => {
      p.x -= p.speed * (combo >= 30 ? 2 : 1);
      if (p.x < 0) p.x = canvas.width;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    
    requestAnimationFrame(animate);
  }
  animate();
}
