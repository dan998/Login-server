// ================= SUPER ADMIN PANEL (CJS) =================
const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");
const bcrypt = require("bcryptjs"); // ✅ bcryptjs works on Termux/Android

const app = express();
const PORT = 3000;

// ---------- DATA DIRS & FILES ----------
const DATA_DIR = path.join(__dirname, "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const USERS_FILE = path.join(DATA_DIR, "users.json");
const MASTER_FILE = path.join(DATA_DIR, "master-users.json");
const LOGS_FILE = path.join(DATA_DIR, "logs.json");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const API_KEYS_FILE = path.join(DATA_DIR, "api_keys.json");
const SYNC_QUEUE_FILE = path.join(DATA_DIR, "sync-queue.json");
const BACKUPS_DIR = path.join(__dirname, "backups");
if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR);

// ---------- HELPER FUNCTIONS ----------
function readJSON(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, "utf8");
    return JSON.parse(raw || "null") || fallback;
  } catch (e) {
    console.error("readJSON error", file, e);
    return fallback;
  }
}

function writeJSON(file, data) {
  try {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
    return true;
  } catch (e) {
    console.error("writeJSON error", file, e);
    return false;
  }
}

// ensure baseline files
if (!fs.existsSync(USERS_FILE)) writeJSON(USERS_FILE, {});
if (!fs.existsSync(MASTER_FILE)) writeJSON(MASTER_FILE, {});
if (!fs.existsSync(LOGS_FILE)) writeJSON(LOGS_FILE, []);
if (!fs.existsSync(CONFIG_FILE)) writeJSON(CONFIG_FILE, { systemStatus: "enabled" });
if (!fs.existsSync(API_KEYS_FILE)) writeJSON(API_KEYS_FILE, []);
if (!fs.existsSync(SYNC_QUEUE_FILE)) writeJSON(SYNC_QUEUE_FILE, []);

// ---------- IN-MEMORY SESSIONS ----------
const SESSIONS = {};

// ---------- LOGGING ----------
function appendLog(action, actor = "system", extra = {}) {
  const logs = readJSON(LOGS_FILE, []);
  const entry = { id: uuidv4(), time: new Date().toISOString(), action, actor, extra };
  logs.unshift(entry);
  writeJSON(LOGS_FILE, logs);
  return entry;
}

// ---------- BOOTSTRAP SUPER ADMIN ----------
function ensureAdmin() {
  const users = readJSON(USERS_FILE, {});
  if (!users.admin) {
    const adminObj = {
      username: "admin",
      email: "admin@example.com",
      passwordHash: bcrypt.hashSync("admin123", 10),
      role: "super-admin",
      profilePic: "",
      loginHistory: []
    };
    users.admin = adminObj;
    writeJSON(USERS_FILE, users);
    appendLog("bootstrap_admin", "system", { username: "admin" });
  }
}
ensureAdmin();

// ---------- MIDDLEWARE ----------
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------- AUTH HELPERS ----------
function createSession(username) {
  const token = uuidv4();
  SESSIONS[token] = { username, created: Date.now() };
  return token;
}

function authMiddleware(req, res, next) {
  const token = req.headers["x-admin-token"] || req.query.token;
  if (!token || !SESSIONS[token]) return res.status(401).json({ error: "unauthenticated" });
  req.adminUser = SESSIONS[token].username;
  next();
}

function requireRole(minRoles = ["admin", "super-admin"]) {
  return (req, res, next) => {
    const users = readJSON(USERS_FILE, {});
    const actor = req.adminUser;
    if (!actor || !users[actor]) return res.status(403).json({ error: "forbidden" });
    const role = users[actor].role || "user";
    const order = ["user","moderator","admin","super-admin"];
    function rank(r) { return order.indexOf(r) >= 0 ? order.indexOf(r) : 0; }
    const allowed = minRoles.some(r => rank(role) >= rank(r));
    if (!allowed) return res.status(403).json({ error: "insufficient_role" });
    next();
  };
}

// ---------- ROUTES ----------

// Admin login
app.post("/admin/login", (req, res) => {
  const { username, password } = req.body || {};
  const users = readJSON(USERS_FILE, {});
  const u = users[username];
  if (!u) return res.status(401).json({ error: "invalid" });
  const ok = u.passwordHash ? bcrypt.compareSync(password, u.passwordHash) : (u.password === password);
  if (!ok) return res.status(401).json({ error: "invalid" });
  const role = u.role || "user";
  if (!["admin","super-admin"].includes(role)) return res.status(403).json({ error: "not_admin" });
  const token = createSession(username);
  appendLog("admin_login", username, { ip: req.ip });
  res.json({ token, username, role });
});

// Validate token
app.get("/admin/validate", authMiddleware, (req, res) => {
  res.json({ ok: true, user: req.adminUser });
});

// Create user
app.post("/admin/createUser", authMiddleware, requireRole(["admin","super-admin"]), (req,res) => {
  const { username, password, ...rest } = req.body || {};
  if (!username) return res.status(400).json({ error: "username required" });
  const users = readJSON(USERS_FILE, {});
  if (users[username]) return res.status(400).json({ error: "exists" });
  const passwordHash = bcrypt.hashSync(password || "changeme", 10);
  users[username] = { ...rest, username, passwordHash, loginHistory: [], role: rest.role || "user" };
  writeJSON(USERS_FILE, users);
  appendLog("create_user", req.adminUser, { username });
  res.json({ ok: true, user: users[username] });
});

// ---------- PUBLIC SYNC ENDPOINTS ----------
app.get("/getUser", (req,res) => {
  const username = req.query.username;
  const master = readJSON(MASTER_FILE, {});
  const users = readJSON(USERS_FILE, {});
  res.json({ user: master[username] || users[username] || null });
});

app.post("/updateUser", (req,res) => {
  const { username, data } = req.body || {};
  if (!username || !data) return res.status(400).json({ error: "bad_request" });
  const master = readJSON(MASTER_FILE, {});
  master[username] = { ...(master[username] || {}), ...data };
  writeJSON(MASTER_FILE, master);
  const users = readJSON(USERS_FILE, {});
  users[username] = master[username];
  writeJSON(USERS_FILE, users);
  appendLog("client_update", "client", { username });
  res.json({ user: master[username] });
});

// Serve UI
app.get("/", (req,res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ---------- START SERVER ----------
app.listen(PORT, () => {
  console.log(`Admin server running at http://localhost:${PORT}`);
});