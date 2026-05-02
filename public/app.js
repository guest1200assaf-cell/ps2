const socket = io();

let playerName = '';
let myRole = '';
let roomCode = '';

// Elements
const stepName    = document.getElementById('step-name');
const stepJoin    = document.getElementById('step-join');
const stepWaiting = document.getElementById('step-waiting');
const stepReady   = document.getElementById('step-ready');

const nameInput     = document.getElementById('player-name');
const btnCreate     = document.getElementById('btn-create');
const btnJoinToggle = document.getElementById('btn-join-toggle');
const btnJoinBack   = document.getElementById('btn-join-back');
const btnJoinConfirm= document.getElementById('btn-join-confirm');
const roomCodeInput = document.getElementById('room-code-input');
const btnCopy       = document.getElementById('btn-copy');
const btnLeave      = document.getElementById('btn-leave');
const displayCode   = document.getElementById('display-code');
const hostName      = document.getElementById('host-name');
const guestName     = document.getElementById('guest-name');
const readyHostName = document.getElementById('ready-host-name');
const readyGuestName= document.getElementById('ready-guest-name');
const setupSteps    = document.getElementById('setup-steps');
const relayStatus   = document.getElementById('relay-status');
const relayLabel    = document.getElementById('relay-label');

function showStep(el) {
  [stepName, stepJoin, stepWaiting, stepReady].forEach(s => s.classList.remove('active'));
  el.classList.add('active');
}

// Enable buttons when name is entered
nameInput.addEventListener('input', () => {
  const val = nameInput.value.trim();
  btnCreate.disabled     = val.length < 2;
  btnJoinToggle.disabled = val.length < 2;
});

nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !btnCreate.disabled) btnCreate.click();
});

roomCodeInput.addEventListener('input', () => {
  roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});

// Create room
btnCreate.addEventListener('click', () => {
  playerName = nameInput.value.trim();
  myRole = 'host';
  socket.emit('create-room', { playerName });
});

// Show join form
btnJoinToggle.addEventListener('click', () => {
  playerName = nameInput.value.trim();
  showStep(stepJoin);
  roomCodeInput.focus();
});

btnJoinBack.addEventListener('click', () => showStep(stepName));

btnJoinConfirm.addEventListener('click', () => {
  const code = roomCodeInput.value.trim();
  if (code.length !== 6) return;
  myRole = 'guest';
  socket.emit('join-room', { roomCode: code, playerName });
});

roomCodeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') btnJoinConfirm.click();
});

// Copy code
btnCopy.addEventListener('click', () => {
  navigator.clipboard.writeText(roomCode).then(() => {
    btnCopy.textContent = 'تم!';
    setTimeout(() => { btnCopy.textContent = 'نسخ'; }, 1500);
  });
});

// Leave
btnLeave.addEventListener('click', () => {
  socket.disconnect();
  location.reload();
});

// ========== Socket events ==========

socket.on('room-created', ({ roomCode: code }) => {
  roomCode = code;
  displayCode.textContent = code;
  hostName.textContent = playerName;
  guestName.textContent = 'في الانتظار...';
  showStep(stepWaiting);
});

socket.on('join-error', ({ message }) => {
  alert(message);
});

socket.on('room-ready', ({ roomCode: code, host, guest }) => {
  roomCode = code;
  readyHostName.textContent  = host.name;
  readyGuestName.textContent = guest.name;
  buildSetupSteps(code);
  showStep(stepReady);
});

socket.on('player-left', ({ name }) => {
  alert(`${name || 'اللاعب الآخر'} غادر الغرفة`);
  location.reload();
});

// ========== Setup instructions ==========

function buildSetupSteps(code) {
  const serverUrl = location.origin;

  const steps = myRole === 'host'
    ? [
        `تأكد أن PCSX2 مثبت وعندك ملف اللعبة`,
        `افتح <code>PCSX2</code> ← <code>Tools</code> ← <code>Netplay</code> ← <code>Host Game</code> (port 7777)`,
        `شغّل Bridge بالأمر:<br><code>node bridge.js host ${serverUrl} ${code}</code>`,
        `اللاعب الثاني سيتصل تلقائياً عند تشغيل Bridge الخاص به`,
        `استمتع باللعب!`,
      ]
    : [
        `تأكد أن PCSX2 مثبت وعندك نفس ملف اللعبة`,
        `شغّل Bridge أولاً بالأمر:<br><code>node bridge.js guest ${serverUrl} ${code}</code>`,
        `افتح <code>PCSX2</code> ← <code>Tools</code> ← <code>Netplay</code> ← <code>Join Game</code>`,
        `اكتب العنوان <code>127.0.0.1</code> والبورت <code>7777</code>`,
        `استمتع باللعب!`,
      ];

  setupSteps.innerHTML = '';
  steps.forEach((text, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="step-num">${i + 1}</span><span>${text}</span>`;
    setupSteps.appendChild(li);
  });

  relayLabel.textContent = `جاهز — كود غرفتك: ${code}`;
  relayStatus.classList.add('connected');
}
