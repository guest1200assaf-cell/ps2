/**
 * PS2 Online Bridge
 * Usage:
 *   Host:  node bridge.js host  <server-url> <room-code>
 *   Guest: node bridge.js guest <server-url> <room-code>
 *
 * Example (local):
 *   node bridge.js host  http://localhost:3000 ABC123
 *   node bridge.js guest http://localhost:3000 ABC123
 *
 * Example (Render):
 *   node bridge.js host  https://ps2-online.onrender.com ABC123
 *   node bridge.js guest https://ps2-online.onrender.com ABC123
 */

const { io } = require('socket.io-client');
const net = require('net');

const [,, role, serverUrl, roomCode] = process.argv;

if (!role || !serverUrl || !roomCode) {
  console.error('الاستخدام:');
  console.error('  node bridge.js host  <server-url> <room-code>');
  console.error('  node bridge.js guest <server-url> <room-code>');
  process.exit(1);
}

if (role !== 'host' && role !== 'guest') {
  console.error('الدور يجب أن يكون "host" أو "guest"');
  process.exit(1);
}

const PCSX2_PORT = 7777;
const code = roomCode.toUpperCase();

console.log(`\n=== PS2 Online Bridge ===`);
console.log(`الدور  : ${role === 'host' ? 'مضيف' : 'ضيف'}`);
console.log(`الغرفة : ${code}`);
console.log(`السيرفر: ${serverUrl}`);
console.log('========================\n');

const relay = io(serverUrl, { transports: ['websocket'] });

relay.on('connect', () => {
  console.log('[Bridge] متصل بالسيرفر — جاري الانضمام للـ Relay...');
  relay.emit('relay-join', { roomCode: code, role });
});

relay.on('connect_error', (err) => {
  console.error(`[Bridge] فشل الاتصال بالسيرفر: ${err.message}`);
  process.exit(1);
});

relay.on('relay-error', ({ message }) => {
  console.error(`[Bridge] خطأ من السيرفر: ${message}`);
  process.exit(1);
});

relay.on('relay-waiting', () => {
  console.log('[Bridge] في انتظار اللاعب الآخر...');
});

relay.on('relay-ready', () => {
  console.log('[Bridge] اللاعب الآخر متصل!');
  if (role === 'host') startHostBridge();
  else startGuestBridge();
});

relay.on('relay-peer-disconnected', () => {
  console.log('[Bridge] اللاعب الآخر قطع الاتصال');
  process.exit(0);
});

relay.on('disconnect', () => {
  console.log('[Bridge] انقطع الاتصال بالسيرفر');
  process.exit(0);
});

// ========== Host Mode ==========
// PCSX2 يشغّل Netplay Host على port 7777
// Bridge يتصل بـ PCSX2 ويمرر البيانات للـ Relay
function startHostBridge() {
  console.log(`[Bridge] الاتصال بـ PCSX2 على 127.0.0.1:${PCSX2_PORT}...`);
  console.log(`[Bridge] تأكد أن PCSX2 فتح Netplay > Host على المنفذ ${PCSX2_PORT}`);

  const pcsx2 = net.createConnection({ host: '127.0.0.1', port: PCSX2_PORT });
  pcsx2.setNoDelay(true);

  pcsx2.on('connect', () => {
    console.log('[Bridge] متصل بـ PCSX2 — الجسر نشط!');
  });

  pcsx2.on('data', (buf) => relay.emit('relay-data', buf));

  relay.on('relay-data', (buf) => {
    if (!pcsx2.destroyed) pcsx2.write(Buffer.from(buf));
  });

  pcsx2.on('error', (err) => {
    console.error(`[Bridge] PCSX2 غير متاح: ${err.message}`);
    console.error(`[Bridge] شغّل PCSX2 ← Netplay ← Host Game أولاً`);
    relay.disconnect();
    process.exit(1);
  });

  pcsx2.on('close', () => {
    console.log('[Bridge] PCSX2 أغلق الاتصال');
    relay.disconnect();
  });
}

// ========== Guest Mode ==========
// Bridge يستمع على port 7777 محلياً
// PCSX2 يتصل بـ 127.0.0.1:7777 كأنه يتصل بالمضيف مباشرة
// Bridge يمرر البيانات للـ Relay
function startGuestBridge() {
  let pcsx2Socket = null;
  const pending = [];

  relay.on('relay-data', (buf) => {
    const data = Buffer.from(buf);
    if (pcsx2Socket && !pcsx2Socket.destroyed) pcsx2Socket.write(data);
    else pending.push(data);
  });

  const localServer = net.createServer((client) => {
    if (pcsx2Socket) { client.destroy(); return; }

    pcsx2Socket = client;
    pcsx2Socket.setNoDelay(true);
    console.log('[Bridge] PCSX2 اتصل — الجسر نشط!');
    localServer.close();

    for (const chunk of pending) pcsx2Socket.write(chunk);
    pending.length = 0;

    pcsx2Socket.on('data', (buf) => relay.emit('relay-data', buf));

    pcsx2Socket.on('close', () => {
      console.log('[Bridge] PCSX2 أغلق الاتصال');
      relay.disconnect();
    });

    pcsx2Socket.on('error', () => pcsx2Socket.destroy());
  });

  localServer.listen(PCSX2_PORT, '127.0.0.1', () => {
    console.log(`[Bridge] يستمع على المنفذ ${PCSX2_PORT}`);
    console.log(`[Bridge] الآن افتح PCSX2 ← Netplay ← Join ← 127.0.0.1:${PCSX2_PORT}`);
  });

  localServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[Bridge] المنفذ ${PCSX2_PORT} مشغول — أغلق أي برنامج يستخدمه`);
    } else {
      console.error(`[Bridge] خطأ: ${err.message}`);
    }
    process.exit(1);
  });
}
