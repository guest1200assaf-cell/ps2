const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
  maxHttpBufferSize: 1e7, // 10 MB لبيانات اللعبة
});

app.use(express.static(path.join(__dirname, '../public')));

// ========== Lobby ==========
const rooms = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateCode() : code;
}

// ========== Relay state ==========
// roomCode -> { host: socketId, guest: socketId }
const relayPairs = new Map();

io.on('connection', (socket) => {

  // ---------- Lobby ----------
  socket.on('create-room', ({ playerName }) => {
    const roomCode = generateCode();
    rooms.set(roomCode, {
      code: roomCode,
      host: { id: socket.id, name: playerName },
      guest: null,
    });
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.role = 'lobby-host';
    socket.emit('room-created', { roomCode });
    console.log(`[Lobby] Room ${roomCode} created by ${playerName}`);
  });

  socket.on('join-room', ({ roomCode, playerName }) => {
    const code = roomCode.toUpperCase();
    const room = rooms.get(code);
    if (!room) { socket.emit('join-error', { message: 'الغرفة غير موجودة' }); return; }
    if (room.guest) { socket.emit('join-error', { message: 'الغرفة ممتلئة' }); return; }

    room.guest = { id: socket.id, name: playerName };
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.role = 'lobby-guest';

    io.to(code).emit('room-ready', { roomCode: code, host: room.host, guest: room.guest });
    console.log(`[Lobby] ${playerName} joined room ${code}`);
  });

  // ---------- Relay ----------
  socket.on('relay-join', ({ roomCode, role }) => {
    const code = roomCode.toUpperCase();
    if (!relayPairs.has(code)) relayPairs.set(code, {});
    const pair = relayPairs.get(code);

    if (pair[role]) {
      socket.emit('relay-error', { message: 'slot_taken' });
      return;
    }

    pair[role] = socket.id;
    socket.data.relayRoom = code;
    socket.data.relayRole = role;
    console.log(`[Relay] ${role} joined relay room ${code}`);

    const otherRole = role === 'host' ? 'guest' : 'host';
    const otherId = pair[otherRole];

    if (otherId) {
      socket.emit('relay-ready');
      io.to(otherId).emit('relay-ready');
      console.log(`[Relay] Room ${code} — both connected`);
    } else {
      socket.emit('relay-waiting');
    }
  });

  socket.on('relay-data', (buf) => {
    const code = socket.data.relayRoom;
    const role = socket.data.relayRole;
    if (!code || !role) return;

    const pair = relayPairs.get(code);
    if (!pair) return;

    const otherRole = role === 'host' ? 'guest' : 'host';
    const otherId = pair[otherRole];
    if (otherId) io.to(otherId).emit('relay-data', buf);
  });

  // ---------- Disconnect ----------
  socket.on('disconnect', () => {
    // Lobby cleanup
    const lobbyRoom = socket.data.roomCode;
    if (lobbyRoom && rooms.has(lobbyRoom)) {
      const room = rooms.get(lobbyRoom);
      const role = socket.data.role;
      const name = role === 'lobby-host' ? room.host?.name : room.guest?.name;
      io.to(lobbyRoom).emit('player-left', { name });
      rooms.delete(lobbyRoom);
      console.log(`[Lobby] Room ${lobbyRoom} closed`);
    }

    // Relay cleanup
    const relayRoom = socket.data.relayRoom;
    const relayRole = socket.data.relayRole;
    if (relayRoom && relayRole) {
      const pair = relayPairs.get(relayRoom);
      if (pair) {
        const otherRole = relayRole === 'host' ? 'guest' : 'host';
        const otherId = pair[otherRole];
        if (otherId) io.to(otherId).emit('relay-peer-disconnected');
        relayPairs.delete(relayRoom);
        console.log(`[Relay] Room ${relayRoom} closed`);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`[Server] Running at http://localhost:${PORT}`);
});
