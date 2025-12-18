const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");

const app = express();
const server = http.createServer(app);

// Настройка CORS для Vercel
const io = new Server(server, {
  cors: {
    origin: "*", // В продакшене заменить на ваш домен
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json());

// Хранение данных в памяти (в продакшене использовать базу данных)
const users = new Map(); // socketId -> userData
const channels = new Map(); // channelId -> channelData
const messages = new Map(); // channelId -> array of messages

// Создаём несколько начальных каналов
channels.set("general", {
  id: "general",
  name: "Общий чат",
  type: "public",
  description: "Общий канал для всех пользователей",
  createdBy: "system",
  createdAt: new Date().toISOString(),
  members: [],
});

channels.set("physics", {
  id: "physics",
  name: "Физики",
  type: "public",
  description: "Обсуждаем квантовую физику",
  createdBy: "system",
  createdAt: new Date().toISOString(),
  members: [],
});

channels.set("cats", {
  id: "cats",
  name: "Про котов",
  type: "public",
  description: "Обсуждение котов Шрёдингера",
  createdBy: "system",
  createdAt: new Date().toISOString(),
  members: [],
});

// Пример сообщений
messages.set("general", [
  {
    id: uuidv4(),
    channelId: "general",
    userId: "system",
    username: "Система",
    text: "Добро пожаловать в ШреССенджер!",
    timestamp: new Date().toISOString(),
    avatarColor: "#4cc9f0",
  },
]);

app.get("/api/channels", (req, res) => {
  res.json(Array.from(channels.values()));
});

app.post("/api/channels", (req, res) => {
  const { name, description, type, userId, username } = req.body;
  const channelId = uuidv4();

  const newChannel = {
    id: channelId,
    name,
    description,
    type: type || "public",
    createdBy: userId,
    createdByUsername: username,
    createdAt: new Date().toISOString(),
    members: [userId],
  };

  channels.set(channelId, newChannel);
  messages.set(channelId, []);

  io.emit("channel-created", newChannel);
  res.json(newChannel);
});

app.get("/api/channels/:channelId/messages", (req, res) => {
  const { channelId } = req.params;
  const channelMessages = messages.get(channelId) || [];
  res.json(channelMessages.slice(-50)); // Последние 50 сообщений
});

app.get("/api/users", (req, res) => {
  const usersArray = Array.from(users.values()).map((user) => ({
    id: user.id,
    username: user.username,
    avatarColor: user.avatarColor,
    isOnline: user.isOnline,
  }));
  res.json(usersArray);
});

// Socket.io обработчики
io.on("connection", (socket) => {
  console.log("Новое подключение:", socket.id);

  socket.on("user-connected", (userData) => {
    const user = {
      id: socket.id,
      socketId: socket.id,
      username: userData.username,
      avatarColor: userData.avatarColor || getRandomColor(),
      isOnline: true,
      joinedAt: new Date().toISOString(),
    };

    users.set(socket.id, user);

    // Приветственное сообщение
    socket.emit("welcome", {
      message: `Добро пожаловать в ШреССенджер, ${user.username}!`,
      channels: Array.from(channels.values()),
      users: Array.from(users.values()).map((u) => ({
        id: u.id,
        username: u.username,
        avatarColor: u.avatarColor,
        isOnline: u.isOnline,
      })),
    });

    // Уведомляем всех о новом пользователе
    socket.broadcast.emit("user-joined", {
      id: user.id,
      username: user.username,
      avatarColor: user.avatarColor,
      isOnline: true,
    });
  });

  socket.on("join-channel", ({ channelId, userId, username }) => {
    socket.join(channelId);

    const channel = channels.get(channelId);
    if (channel && !channel.members.includes(userId)) {
      channel.members.push(userId);
    }

    socket.emit("channel-joined", {
      channelId,
      messages: messages.get(channelId) || [],
    });

    // Уведомляем остальных в канале
    socket.to(channelId).emit("user-joined-channel", {
      channelId,
      userId,
      username,
    });
  });

  socket.on("send-message", (messageData) => {
    const { channelId, userId, username, text, avatarColor } = messageData;

    const message = {
      id: uuidv4(),
      channelId,
      userId,
      username,
      text,
      avatarColor,
      timestamp: new Date().toISOString(),
    };

    // Сохраняем сообщение
    if (!messages.has(channelId)) {
      messages.set(channelId, []);
    }
    messages.get(channelId).push(message);

    // Отправляем сообщение всем в канале
    io.to(channelId).emit("new-message", message);

    // Уведомляем о новых сообщениях в канале
    socket.broadcast.emit("channel-activity", {
      channelId,
      lastMessage: text.substring(0, 50) + (text.length > 50 ? "..." : ""),
      timestamp: message.timestamp,
    });
  });

  socket.on("create-channel", (channelData) => {
    const channelId = uuidv4();
    const newChannel = {
      id: channelId,
      ...channelData,
      createdAt: new Date().toISOString(),
      members: [channelData.createdBy],
    };

    channels.set(channelId, newChannel);
    messages.set(channelId, []);

    io.emit("channel-created", newChannel);
  });

  socket.on("disconnect", () => {
    const user = users.get(socket.id);
    if (user) {
      users.delete(socket.id);
      io.emit("user-left", user.id);
      console.log(`Пользователь отключился: ${user.username}`);
    }
  });
});

function getRandomColor() {
  const colors = [
    "#4cc9f0",
    "#4361ee",
    "#3a0ca3",
    "#7209b7",
    "#f72585",
    "#4ade80",
    "#fbbf24",
    "#f87171",
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});
