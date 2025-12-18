class SchrodingerMessenger {
  constructor() {
    this.socket = null;
    this.currentUser = null;
    this.currentChannel = null;
    this.channels = [];
    this.users = [];
    this.contacts = [];

    this.init();
  }

  init() {
    this.bindEvents();
    this.loadContacts();

    // Показать модальное окно входа
    this.showModal("login-modal");
  }

  bindEvents() {
    // Вкладки
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const tab = e.target.dataset.tab;
        this.switchTab(tab);
      });
    });

    // Вход
    document
      .getElementById("login-btn")
      .addEventListener("click", () => this.login());
    document
      .getElementById("login-username")
      .addEventListener("keypress", (e) => {
        if (e.key === "Enter") this.login();
      });

    // Выбор цвета
    document.querySelectorAll(".color-option").forEach((option) => {
      option.addEventListener("click", (e) => {
        document
          .querySelectorAll(".color-option")
          .forEach((o) => o.classList.remove("selected"));
        e.target.classList.add("selected");
      });
    });

    // Создание канала
    document
      .getElementById("create-channel-btn")
      .addEventListener("click", () => this.createChannel());

    // Отправка сообщения
    document
      .getElementById("send-button")
      .addEventListener("click", () => this.sendMessage());
    document
      .getElementById("message-input")
      .addEventListener("keypress", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          this.sendMessage();
        }
      });

    // Обновление каналов
    document
      .getElementById("refresh-channels")
      .addEventListener("click", () => this.loadChannels());

    // Добавление контакта
    document
      .getElementById("add-contact")
      .addEventListener("click", () => this.showModal("add-contact-modal"));
    document
      .getElementById("confirm-add-contact")
      .addEventListener("click", () => this.addContact());

    // Закрытие модальных окон по клику вне окна
    document.querySelectorAll(".modal-overlay").forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) {
          this.closeModal(modal.id);
        }
      });
    });
  }

  connectSocket() {
    // Используем URL Vercel при деплое, локальный при разработке
    const backendUrl =
      window.location.hostname === "localhost"
        ? "http://localhost:3001"
        : window.location.origin;

    this.socket = io(backendUrl);

    this.socket.on("connect", () => {
      console.log("Подключено к серверу");
      this.socket.emit("user-connected", {
        username: this.currentUser.username,
        avatarColor: this.currentUser.avatarColor,
      });
    });

    this.socket.on("welcome", (data) => {
      console.log("Добро пожаловать:", data);
      this.channels = data.channels;
      this.users = data.users;
      this.renderChannels();
      this.renderUsers();
      this.updateOnlineCount();

      this.closeModal("login-modal");
      document.getElementById("user-status").textContent = "В сети";
      document.getElementById("user-status").className = "user-status online";
    });

    this.socket.on("new-message", (message) => {
      if (message.channelId === this.currentChannel?.id) {
        this.addMessageToChat(message, message.userId === this.currentUser?.id);
      }

      // Обновить индикатор активности канала
      const channelItem = document.querySelector(
        `[data-channel-id="${message.channelId}"]`
      );
      if (channelItem) {
        const lastMsgElement = channelItem.querySelector(".last-message");
        if (lastMsgElement) {
          lastMsgElement.textContent =
            message.text.substring(0, 30) +
            (message.text.length > 30 ? "..." : "");
        }
      }
    });

    this.socket.on("user-joined", (user) => {
      this.users.push(user);
      this.renderUsers();
      this.updateOnlineCount();
      this.showNotification(`${user.username} присоединился к чату`);
    });

    this.socket.on("user-left", (userId) => {
      this.users = this.users.filter((u) => u.id !== userId);
      this.renderUsers();
      this.updateOnlineCount();
    });

    this.socket.on("channel-created", (channel) => {
      this.channels.push(channel);
      this.renderChannels();
    });

    this.socket.on("channel-activity", (data) => {
      // Можно добавить уведомление о новом сообщении в другом канале
    });

    this.socket.on("user-joined-channel", (data) => {
      if (data.channelId === this.currentChannel?.id) {
        this.showNotification(`${data.username} присоединился к каналу`);
      }
    });

    this.socket.on("disconnect", () => {
      document.getElementById("user-status").textContent = "Отключено";
      document.getElementById("user-status").className = "user-status offline";
    });
  }

  login() {
    const usernameInput = document.getElementById("login-username");
    const username = usernameInput.value.trim();

    if (!username) {
      alert("Введите имя пользователя");
      return;
    }

    const selectedColor =
      document.querySelector(".color-option.selected")?.dataset.color ||
      "#4cc9f0";

    this.currentUser = {
      id: Date.now().toString(),
      username: username,
      avatarColor: selectedColor,
    };

    // Обновить профиль
    document.getElementById("username").textContent = username;
    document.getElementById("user-avatar").textContent = username
      .charAt(0)
      .toUpperCase();
    document.getElementById("user-avatar").style.background = selectedColor;

    // Подключиться к серверу
    this.connectSocket();
  }

  switchTab(tabName) {
    // Обновить активные вкладки
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });

    document.querySelectorAll(".tab-content").forEach((content) => {
      content.classList.toggle("active", content.id === `${tabName}-tab`);
    });

    if (tabName === "channels") {
      this.loadChannels();
    } else if (tabName === "contacts") {
      this.renderContacts();
    }
  }

  loadChannels() {
    if (!this.socket) return;

    fetch("/api/channels")
      .then((response) => response.json())
      .then((channels) => {
        this.channels = channels;
        this.renderChannels();
      })
      .catch((error) => {
        console.error("Ошибка загрузки каналов:", error);
        // Использовать данные из сокета
        this.renderChannels();
      });
  }

  renderChannels() {
    const container = document.getElementById("channels-list");
    if (!container) return;

    container.innerHTML = this.channels
      .map(
        (channel) => `
            <div class="channel-item ${
              this.currentChannel?.id === channel.id ? "active" : ""
            }" 
                 data-channel-id="${
                   channel.id
                 }" onclick="messenger.joinChannel('${channel.id}')">
                <i class="fas fa-hashtag channel-icon"></i>
                <div class="channel-info">
                    <h4>${channel.name}</h4>
                    <p>${channel.description || "Без описания"}</p>
                    <div class="last-message" style="font-size: 11px; color: #94a3b8; margin-top: 2px;">
                        ${channel.members?.length || 0} участников
                    </div>
                </div>
            </div>
        `
      )
      .join("");
  }

  renderUsers() {
    const container = document.getElementById("contacts-list");
    if (!container) return;

    const onlineUsers = this.users.filter((u) => u.isOnline);
    const offlineUsers = this.contacts.filter(
      (contact) => !onlineUsers.some((u) => u.username === contact.username)
    );

    container.innerHTML = `
            <div style="margin-bottom: 15px;">
                <h4 style="color: var(--text-secondary); font-size: 12px; margin-bottom: 8px;">Онлайн (${
                  onlineUsers.length
                })</h4>
                ${onlineUsers
                  .map(
                    (user) => `
                    <div class="contact-item" onclick="messenger.startPrivateChat('${
                      user.id
                    }')">
                        <div class="contact-avatar" style="background-color: ${
                          user.avatarColor
                        }">
                            ${user.username.charAt(0).toUpperCase()}
                        </div>
                        <div class="contact-info">
                            <div class="contact-name">${user.username}</div>
                            <div class="contact-status">
                                <span class="status-dot online"></span>
                                В сети
                            </div>
                        </div>
                    </div>
                `
                  )
                  .join("")}
            </div>
            ${
              offlineUsers.length > 0
                ? `
                <div>
                    <h4 style="color: var(--text-secondary); font-size: 12px; margin-bottom: 8px;">Оффлайн (${
                      offlineUsers.length
                    })</h4>
                    ${offlineUsers
                      .map(
                        (contact) => `
                        <div class="contact-item">
                            <div class="contact-avatar" style="background-color: #475569">
                                ${contact.username.charAt(0).toUpperCase()}
                            </div>
                            <div class="contact-info">
                                <div class="contact-name">${
                                  contact.username
                                }</div>
                                <div class="contact-status">
                                    <span class="status-dot offline"></span>
                                    Не в сети
                                </div>
                            </div>
                        </div>
                    `
                      )
                      .join("")}
                </div>
            `
                : ""
            }
        `;
  }

  renderContacts() {
    const container = document.getElementById("contacts-list");
    if (!container) return;

    container.innerHTML = this.contacts
      .map(
        (contact) => `
            <div class="contact-item">
                <div class="contact-avatar" style="background-color: #475569">
                    ${contact.username.charAt(0).toUpperCase()}
                </div>
                <div class="contact-info">
                    <div class="contact-name">${contact.username}</div>
                    <div class="contact-status">
                        <span class="status-dot ${
                          contact.isOnline ? "online" : "offline"
                        }"></span>
                        ${contact.isOnline ? "В сети" : "Не в сети"}
                    </div>
                </div>
            </div>
        `
      )
      .join("");
  }

  joinChannel(channelId) {
    const channel = this.channels.find((c) => c.id === channelId);
    if (!channel) return;

    this.currentChannel = channel;

    // Обновить UI
    document.getElementById("current-channel").textContent = channel.name;
    document.getElementById("channel-desc").textContent =
      channel.description || "";
    document.querySelectorAll(".channel-item").forEach((item) => {
      item.classList.toggle("active", item.dataset.channelId === channelId);
    });

    // Показать поле ввода
    document.getElementById("message-input-area").style.display = "block";
    document.getElementById("message-input").disabled = false;
    document.getElementById("send-button").disabled = false;

    // Очистить чат
    const messagesContainer = document.getElementById("messages-container");
    messagesContainer.innerHTML = "";

    // Загрузить сообщения
    if (this.socket) {
      this.socket.emit("join-channel", {
        channelId: channelId,
        userId: this.currentUser.id,
        username: this.currentUser.username,
      });

      // Запросить историю сообщений
      fetch(`/api/channels/${channelId}/messages`)
        .then((response) => response.json())
        .then((messages) => {
          messages.forEach((msg) => {
            this.addMessageToChat(msg, msg.userId === this.currentUser.id);
          });
          this.scrollToBottom();
        })
        .catch((error) => {
          console.error("Ошибка загрузки сообщений:", error);
        });
    }
  }

  createChannel() {
    const name = document.getElementById("channel-name").value.trim();
    const description = document.getElementById("channel-desc").value.trim();
    const type = document.getElementById("channel-type").value;

    if (!name) {
      alert("Введите название канала");
      return;
    }

    if (this.socket) {
      this.socket.emit("create-channel", {
        name,
        description,
        type,
        createdBy: this.currentUser.id,
        createdByUsername: this.currentUser.username,
      });

      // Очистить форму
      document.getElementById("channel-name").value = "";
      document.getElementById("channel-desc").value = "";

      this.showNotification(`Канал "${name}" создан!`);
      this.switchTab("channels");
    }
  }

  sendMessage() {
    const input = document.getElementById("message-input");
    const text = input.value.trim();

    if (!text || !this.currentChannel || !this.socket) return;

    this.socket.emit("send-message", {
      channelId: this.currentChannel.id,
      userId: this.currentUser.id,
      username: this.currentUser.username,
      text: text,
      avatarColor: this.currentUser.avatarColor,
    });

    input.value = "";
    input.focus();
  }

  addMessageToChat(message, isSentByMe = false) {
    const container = document.getElementById("messages-container");

    // Скрыть приветственное сообщение
    const welcomeMsg = document.getElementById("welcome-message");
    if (welcomeMsg) {
      welcomeMsg.style.display = "none";
    }

    const messageElement = document.createElement("div");
    messageElement.className = `message ${isSentByMe ? "sent" : "received"}`;
    messageElement.innerHTML = `
            <div class="message-header">
                <div class="message-avatar" style="background-color: ${
                  message.avatarColor || "#4cc9f0"
                }">
                    ${message.username.charAt(0).toUpperCase()}
                </div>
                <div class="message-sender">${message.username}</div>
            </div>
            <div class="message-text">${this.escapeHtml(message.text)}</div>
            <div class="message-time">${this.formatTime(
              message.timestamp
            )}</div>
        `;

    container.appendChild(messageElement);
    this.scrollToBottom();
  }

  addContact() {
    const username = document.getElementById("contact-username").value.trim();

    if (!username) {
      alert("Введите имя пользователя");
      return;
    }

    if (this.contacts.some((c) => c.username === username)) {
      alert("Этот пользователь уже в контактах");
      return;
    }

    this.contacts.push({
      username: username,
      addedAt: new Date().toISOString(),
    });

    this.saveContacts();
    this.closeModal("add-contact-modal");
    this.showNotification(`${username} добавлен в контакты`);
    this.switchTab("contacts");
  }

  startPrivateChat(userId) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return;

    // Создать приватный канал (можно реализовать позже)
    alert(`Начать приватный чат с ${user.username}`);
  }

  updateOnlineCount() {
    const onlineCount = this.users.filter((u) => u.isOnline).length;
    document.getElementById("online-count").textContent = onlineCount;
  }

  showModal(modalId) {
    document.getElementById(modalId).style.display = "flex";
  }

  closeModal(modalId) {
    document.getElementById(modalId).style.display = "none";
  }

  showNotification(message) {
    // Простое уведомление (можно улучшить)
    console.log("Уведомление:", message);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("ШреССенджер", {
        body: message,
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="%234cc9f0"/></svg>',
      });
    }
  }

  loadContacts() {
    const saved = localStorage.getItem("schrodinger-contacts");
    if (saved) {
      this.contacts = JSON.parse(saved);
    }
  }

  saveContacts() {
    localStorage.setItem("schrodinger-contacts", JSON.stringify(this.contacts));
  }

  scrollToBottom() {
    const container = document.getElementById("messages-container");
    container.scrollTop = container.scrollHeight;
  }

  escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}

// Глобальные функции для вызова из HTML
function closeModal(modalId) {
  if (window.messenger) {
    window.messenger.closeModal(modalId);
  }
}

// Инициализация приложения
window.addEventListener("DOMContentLoaded", () => {
  window.messenger = new SchrodingerMessenger();

  // Запросить разрешение на уведомления
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
});
