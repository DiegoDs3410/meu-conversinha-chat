const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, "public")));

// ─── Data Stores ─────────────────────────────────────────────────────────────
/**
 * connectedUsers  Map<socketId, UserObject>
 * UserObject: { id, nickname, gender, preference, room, state, partnerId }
 * state: 'idle' | 'waiting' | 'chatting'
 * room:  'casual' | '18plus'
 */
const connectedUsers = new Map();

/**
 * waitingQueues: keyed by room type.
 * Each entry is an array of UserObjects waiting to be matched.
 */
const waitingQueues = { casual: [], "18plus": [] };

/**
 * activeRooms  Map<roomId, { userA: socketId, userB: socketId }>
 */
const activeRooms = new Map();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function broadcastOnlineCount() {
  io.emit("online_count", connectedUsers.size);
}

/** True if A wants B's gender AND B wants A's gender. */
function isCompatible(a, b) {
  return (
    (a.preference === "both" || a.preference === b.gender) &&
    (b.preference === "both" || b.preference === a.gender)
  );
}

/** Remove user from any waiting queue. */
function removeFromQueue(socketId) {
  for (const q of Object.values(waitingQueues)) {
    const idx = q.findIndex((u) => u.id === socketId);
    if (idx !== -1) { q.splice(idx, 1); return; }
  }
}

/** Find and remove a compatible candidate from the queue. */
function findMatch(user) {
  const queue = waitingQueues[user.room];
  for (let i = 0; i < queue.length; i++) {
    if (queue[i].id !== user.id && isCompatible(user, queue[i])) {
      return queue.splice(i, 1)[0];
    }
  }
  return null;
}

/** Wire two users into a private Socket.io room. */
function createMatch(userA, userB) {
  const roomId = "r_" + crypto.randomBytes(6).toString("hex");

  userA.state = "chatting"; userA.partnerId = userB.id;
  userB.state = "chatting"; userB.partnerId = userA.id;
  activeRooms.set(roomId, { userA: userA.id, userB: userB.id });

  const sockA = io.sockets.sockets.get(userA.id);
  const sockB = io.sockets.sockets.get(userB.id);
  sockA?.join(roomId);
  sockB?.join(roomId);

  sockA?.emit("match_found", { roomId, partnerGender: userB.gender });
  sockB?.emit("match_found", { roomId, partnerGender: userA.gender });

  console.log(`✅ Match [${userA.nickname}] ↔ [${userB.nickname}]  room: ${roomId}`);
}

/** Add user to queue or immediately match. */
function enqueueUser(user) {
  removeFromQueue(user.id);
  user.state = "waiting";
  user.partnerId = null;

  const match = findMatch(user);
  if (match) {
    createMatch(user, match);
  } else {
    waitingQueues[user.room].push(user);
    io.sockets.sockets.get(user.id)?.emit("waiting");
  }
}

/** Separate a user from their partner. Notifies the partner socket. */
function separatePair(leaverId, roomId) {
  const room = activeRooms.get(roomId);
  if (!room) return;
  activeRooms.delete(roomId);

  const partnerId = room.userA === leaverId ? room.userB : room.userA;
  const partner   = connectedUsers.get(partnerId);
  const partSock  = io.sockets.sockets.get(partnerId);

  if (partner) { partner.state = "idle"; partner.partnerId = null; }
  partSock?.leave(roomId);
  partSock?.emit("partner_left");
}

// ─── Socket Events ───────────────────────────────────────────────────────────

io.on("connection", (socket) => {
  // Send current count before registering so the new user sees it
  socket.emit("online_count", connectedUsers.size);

  // 1. Profile setup → enter queue
  socket.on("set_profile", ({ nickname, gender, preference, room }) => {
    if (!["M", "F"].includes(gender))             return;
    if (!["M", "F", "both"].includes(preference)) return;
    if (!["casual", "18plus"].includes(room))      return;

    const user = {
      id:         socket.id,
      nickname:   String(nickname || "Anônimo").trim().slice(0, 24),
      gender, preference, room,
      state:      "idle",
      partnerId:  null,
    };
    connectedUsers.set(socket.id, user);
    broadcastOnlineCount();
    enqueueUser(user);
  });

  // 2. Skip current partner → re-enter queue
  socket.on("next", ({ roomId }) => {
    const user = connectedUsers.get(socket.id);
    if (!user) return;
    socket.leave(roomId);
    separatePair(socket.id, roomId);
    enqueueUser(user);
  });

  // 3. Go back to profile screen
  socket.on("leave_queue", () => {
    removeFromQueue(socket.id);
    const user = connectedUsers.get(socket.id);
    if (user) user.state = "idle";
  });

  // 4. Chat message (routed only to the private room)
  socket.on("chat_message", ({ roomId, text }) => {
    const user = connectedUsers.get(socket.id);
    if (!user || user.state !== "chatting") return;
    const clean = String(text).trim().slice(0, 500);
    if (!clean) return;
    socket.to(roomId).emit("chat_message", { text: clean, timestamp: Date.now() });
  });

  // 5. Typing indicator
  socket.on("typing", ({ roomId, isTyping }) => {
    socket.to(roomId).emit("partner_typing", { isTyping });
  });

  // 6. Disconnect
  socket.on("disconnect", () => {
    const user = connectedUsers.get(socket.id);
    if (user) {
      removeFromQueue(socket.id);
      if (user.state === "chatting") {
        for (const [roomId, r] of activeRooms.entries()) {
          if (r.userA === socket.id || r.userB === socket.id) {
            separatePair(socket.id, roomId);
            break;
          }
        }
      }
      connectedUsers.delete(socket.id);
      broadcastOnlineCount();
    }
  });
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`🚀  Servidor rodando → http://localhost:${PORT}`)
);
