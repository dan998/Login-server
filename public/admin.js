// admin.js (client)
const API = "";

let token = localStorage.getItem("admin_token") || null;
if (!token) {
  // if we're on the dashboard, redirect to login
  if (!location.pathname.endsWith("login.html")) location.href = "/login.html";
} else {
  // validate token
  (async ()=> {
    const res = await fetch("/admin/validate", { headers: { "x-admin-token": token } });
    if (!res.ok) {
      localStorage.removeItem("admin_token");
      location.href = "/login.html";
    }
  })();
}

// helpers
async function apiGet(path) {
  const res = await fetch(path, { headers: { "x-admin-token": token } });
  return res.json();
}
async function apiPost(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type":"application/json", "x-admin-token": token },
    body: JSON.stringify(body)
  });
  return res.json();
}

// UI wiring
document.addEventListener("DOMContentLoaded", () => {
  // tabs
  document.querySelectorAll(".tabBtn").forEach(btn=>{
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
      const id = btn.dataset.tab;
      document.getElementById(id).classList.add("active");
    });
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("admin_token");
    location.href = "/login.html";
  });

  document.getElementById("refreshBtn").addEventListener("click", loadUsers);
  document.getElementById("backupBtn").addEventListener("click", async () => {
    const j = await apiPost("/admin/backup", {});
    alert(j.file ? "Backup created: " + j.file : "Failed");
    loadBackups();
  });

  // create user modal
  document.getElementById("createUserBtn").addEventListener("click", () => openModal());
  document.getElementById("closeModalBtn").addEventListener("click", closeModal);
  document.getElementById("saveUserBtn").addEventListener("click", saveUser);
  document.getElementById("deleteUserBtn").addEventListener("click", deleteUser);

  // load initial
  loadUsers();
  loadSyncQueue();
  loadLogs();
  loadBackups();
  loadConfig();
  loadApiKeys();
  loadAnalytics();
});

// USERS
async function loadUsers() {
  const j = await apiGet("/admin/allUsers");
  const users = j.users || {};
  const list = document.getElementById("usersList");
  list.innerHTML = "";
  Object.values(users).forEach(u => {
    const div = document.createElement("div");
    div.className = "user-card";
    div.innerHTML = `
      <h3>${u.username || ""}</h3>
      <p><b>Email:</b> ${u.email || ""}</p>
      <p><b>Role:</b> ${u.role || "user"}</p>
      <p><b>Phone:</b> ${u.phone || ""}</p>
      <div style="display:flex; gap:6px; margin-top:8px;">
        <button class="editBtn" data-username="${u.username}">Edit</button>
        <button class="forceBtn" data-username="${u.username}">Force Logout</button>
      </div>
    `;
    list.appendChild(div);
  });

  document.querySelectorAll(".editBtn").forEach(b=>b.addEventListener("click", async e=>{
    const uname = e.target.dataset.username;
    const j = await apiGet(`/admin/getUser?username=${encodeURIComponent(uname)}`);
    openModal(j.user);
  }));
  document.querySelectorAll(".forceBtn").forEach(b=>b.addEventListener("click", async e=>{
    const uname = e.target.dataset.username;
    if (!confirm("Force logout " + uname + "?")) return;
    const r = await apiPost("/admin/forceLogout", { username: uname });
    alert(r.ok ? "Done" : "Failed");
  }));
}

// modal helpers
function openModal(user) {
  document.getElementById("modal").classList.remove("hidden");
  document.getElementById("m_username").value = user?.username || "";
  document.getElementById("m_email").value = user?.email || "";
  document.getElementById("m_password").value = "";
  document.getElementById("m_role").value = user?.role || "user";
  document.getElementById("m_phone").value = user?.phone || "";
  document.getElementById("m_profilePic").value = user?.profilePic || "";
  document.getElementById("deleteUserBtn").style.display = user ? "inline-block" : "none";
  document.getElementById("m_username").disabled = !!user;
}
function closeModal() {
  document.getElementById("modal").classList.add("hidden");
  document.getElementById("m_username").disabled = false;
}
async function saveUser() {
  const username = document.getElementById("m_username").value.trim();
  const email = document.getElementById("m_email").value.trim();
  const password = document.getElementById("m_password").value;
  const role = document.getElementById("m_role").value;
  const phone = document.getElementById("m_phone").value.trim();
  const profilePic = document.getElementById("m_profilePic").value;

  if (!username) return alert("username required");

  // create or update
  const existing = await apiGet(`/admin/getUser?username=${encodeURIComponent(username)}`);
  if (existing.user) {
    const r = await apiPost("/admin/updateUser", { username, data: { email, role, phone, profilePic, ...(password ? { password } : {}) } });
    alert(r.ok ? "Updated" : "Failed");
  } else {
    const r = await apiPost("/admin/createUser", { username, email, password, role, phone, profilePic });
    alert(r.ok ? "Created" : "Failed");
  }
  closeModal();
  loadUsers();
}

// delete
async function deleteUser() {
  const username = document.getElementById("m_username").value.trim();
  if (!confirm("Delete " + username + "?")) return;
  const r = await apiPost("/admin/deleteUser", { username });
  alert(r.ok ? "Deleted" : "Failed");
  closeModal();
  loadUsers();
}

// SYNC QUEUE
async function loadSyncQueue() {
  const j = await apiGet("/admin/syncQueue");
  const q = j.queue || [];
  const el = document.getElementById("syncList");
  el.innerHTML = "";
  q.forEach(item => {
    const div = document.createElement("div");
    div.style.border = "1px solid #222"; div.style.padding = "8px"; div.style.marginBottom = "6px";
    div.innerHTML = `<b>${item.time}</b> <pre style="white-space:pre-wrap">${JSON.stringify(item.data,null,2)}</pre>
      <button data-id="${item.id}" class="approveBtn">Approve</button>
      <button data-id="${item.id}" class="denyBtn">Deny</button>`;
    el.appendChild(div);
  });
  document.querySelectorAll(".approveBtn").forEach(b=>b.addEventListener("click", async e=>{
    const id = e.target.dataset.id;
    await apiPost("/admin/syncQueue/approve", { id });
    loadSyncQueue();
  }));
  document.querySelectorAll(".denyBtn").forEach(b=>b.addEventListener("click", async e=>{
    const id = e.target.dataset.id;
    await apiPost("/admin/syncQueue/deny", { id });
    loadSyncQueue();
  }));
}

// LOGS
async function loadLogs() {
  const j = await apiGet("/admin/logs");
  const logs = j.logs || [];
  const el = document.getElementById("logsList");
  el.innerHTML = logs.map(l => `<div style="border-bottom:1px solid #222;padding:6px"><b>${l.time}</b> ${l.actor} — ${l.action} <pre>${JSON.stringify(l.extra||{},null,2)}</pre></div>`).join("");
}

// Backups
async function loadBackups() {
  const j = await apiGet("/admin/backups");
  const el = document.getElementById("backupsList");
  el.innerHTML = (j.backups||[]).map(f => `<div>${f} <button onclick="restoreBackup('${f}')">Restore</button></div>`).join("");
}
async function restoreBackup(fname) {
  if (!confirm("Restore " + fname + "?")) return;
  const r = await apiPost("/admin/restore", { filename: fname });
  alert(r.ok ? "Restored" : "Failed");
}

// Config
async function loadConfig() {
  const j = await apiGet("/admin/config");
  document.getElementById("configView").textContent = JSON.stringify(j.config || {}, null, 2);
  document.getElementById("saveConfigBtn").addEventListener("click", async () => {
    const text = document.getElementById("configView").textContent;
    try {
      const cfg = JSON.parse(text);
      await apiPost("/admin/config", cfg);
      alert("Saved");
    } catch (e) { alert("Invalid JSON"); }
  });
}

// API keys
async function loadApiKeys() {
  const j = await apiGet("/admin/apiKeys");
  const el = document.getElementById("apiKeysList");
  el.innerHTML = (j.keys||[]).map(k=>`<div>${k.name} - ${k.id} <button onclick="deleteApiKey('${k.id}')">Delete</button></div>`).join("");
  document.getElementById("createApiKeyBtn").onclick = async () => {
    const name = prompt("Key name");
    if (!name) return;
    const r = await apiPost("/admin/apiKeys/create", { name });
    alert(r.key ? "Created: " + r.key.key : "Failed");
    loadApiKeys();
  };
}
async function deleteApiKey(id) {
  if (!confirm("Delete key?")) return;
  await apiPost("/admin/apiKeys/delete", { id });
  loadApiKeys();
}

// analytics
async function loadAnalytics() {
  const j = await apiGet("/admin/analytics");
  document.getElementById("analyticsView").textContent = JSON.stringify(j, null, 2);
}