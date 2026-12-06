// RigHub на Cloudflare Pages: регистрация, вход и гараж в аккаунте.
// Pages Functions: этот файл обслуживает все адреса /api/* (register, login, logout, me, garage).
// Страницы сайта — статичные файлы из папки dist (собирает build_static.py).
// База — Cloudflare D1, подключается в Pages: Settings → Bindings → D1, имя переменной DB.

const SESSION_DAYS = 30;
const COOKIE = "rh_session";
const PBKDF2_ITERATIONS = 100000; // максимум, который разрешает Cloudflare Workers
const enc = new TextEncoder();

// ---------- Утилиты ----------
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));

// Сравнение строк за одинаковое время (чтобы по скорости ответа нельзя было подобрать хеш)
const safeEqual = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

// Пароль хранится не открытым текстом, а как хеш PBKDF2-SHA256 с солью
async function hashPassword(password, saltHex) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return `pbkdf2:${PBKDF2_ITERATIONS}:${toHex(salt)}:${toHex(bits)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored).split(":");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  return safeEqual(await hashPassword(password, parts[2]), stored);
}

const sha256 = async (text) => toHex(await crypto.subtle.digest("SHA-256", enc.encode(text)));

function readCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

const sessionCookie = (token, maxAge) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function readJson(request) {
  // Только JSON: обычная форма с чужого сайта так отправить не сможет (защита от CSRF)
  if (!(request.headers.get("content-type") || "").includes("application/json")) return null;
  try { return await request.json(); } catch { return null; }
}

function cleanGarage(raw) {
  // Принимаем только ожидаемую форму: { slots: {слот: id}, favs: [id] }
  const SLOTS = ["pc_build", "mouse", "keyboard", "mousepad", "headset"];
  const out = { slots: {}, favs: [] };
  if (raw && typeof raw === "object") {
    if (raw.slots && typeof raw.slots === "object") {
      for (const s of SLOTS) {
        const id = Number(raw.slots[s]);
        if (Number.isInteger(id) && id > 0) out.slots[s] = id;
      }
    }
    if (Array.isArray(raw.favs)) {
      out.favs = [...new Set(raw.favs.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
    }
  }
  return out;
}

const parseGarage = (text) => { try { return cleanGarage(JSON.parse(text)); } catch { return cleanGarage(null); } };

// ---------- Сессии ----------
async function createSession(env, userId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(token), userId, expires).run();
  return sessionCookie(token, SESSION_DAYS * 86400);
}

async function currentUser(request, env) {
  const token = readCookie(request, COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const now = Math.floor(Date.now() / 1000);
  return env.DB.prepare(`
      SELECT u.id, u.username, u.garage_json FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(await sha256(token), now).first();
}

const publicUser = (u) => ({ username: u.username, garage: parseGarage(u.garage_json) });

// ---------- Обработчики /api ----------
async function register(request, env) {
  const body = await readJson(request);
  if (!body) return json({ error: "Неверный запрос." }, 400);
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username))
    return json({ error: "Ник: от 3 до 24 символов, латиница, цифры, точка, дефис или подчёркивание." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120)
    return json({ error: "Проверь email: похоже, в нём ошибка." }, 400);
  if (password.length < 6 || password.length > 128)
    return json({ error: "Пароль должен быть от 6 до 128 символов." }, 400);

  const taken = await env.DB.prepare("SELECT username, email FROM users WHERE username = ? OR email = ?")
    .bind(username, email).first();
  if (taken) {
    return json({ error: taken.email === email ? "Этот email уже зарегистрирован." : "Этот ник уже занят." }, 409);
  }

  const garage = cleanGarage(body.garage);
  const result = await env.DB.prepare(
    "INSERT INTO users (username, email, password_hash, garage_json) VALUES (?, ?, ?, ?)")
    .bind(username, email, await hashPassword(password), JSON.stringify(garage)).run();
  const userId = result.meta.last_row_id;
  const cookie = await createSession(env, userId);
  return json({ ok: true, user: { username, garage } }, 201, { "set-cookie": cookie });
}

async function login(request, env) {
  const body = await readJson(request);
  if (!body) return json({ error: "Неверный запрос." }, 400);
  const loginInput = String(body.login || "").trim();
  const password = String(body.password || "");
  if (!loginInput || !password) return json({ error: "Введи логин и пароль." }, 400);

  const user = await env.DB.prepare(
    "SELECT id, username, password_hash, garage_json FROM users WHERE username = ? OR email = ?")
    .bind(loginInput, loginInput.toLowerCase()).first();
  // Одинаковый ответ и для «нет такого», и для «неверный пароль»
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: "Неверный логин или пароль." }, 401);
  }

  // Если в аккаунте гараж пуст, а в браузере что-то собрано, переносим это в аккаунт
  let garage = parseGarage(user.garage_json);
  const local = cleanGarage(body.garage);
  if (!Object.keys(garage.slots).length && Object.keys(local.slots).length) {
    garage = { slots: local.slots, favs: [...new Set([...garage.favs, ...local.favs])] };
    await env.DB.prepare("UPDATE users SET garage_json = ? WHERE id = ?")
      .bind(JSON.stringify(garage), user.id).run();
  }

  // Заодно чистим просроченные сессии этого пользователя
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?")
    .bind(user.id, Math.floor(Date.now() / 1000)).run();
  const cookie = await createSession(env, user.id);
  return json({ ok: true, user: { username: user.username, garage } }, 200, { "set-cookie": cookie });
}

async function logout(request, env) {
  const token = readCookie(request, COOKIE);
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  }
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}

async function me(request, env) {
  const user = await currentUser(request, env);
  return json({ user: user ? publicUser(user) : null });
}

async function saveGarage(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: "Сначала войди в аккаунт." }, 401);
  const body = await readJson(request);
  if (!body) return json({ error: "Неверный запрос." }, 400);
  const garage = cleanGarage(body);
  await env.DB.prepare("UPDATE users SET garage_json = ? WHERE id = ?")
    .bind(JSON.stringify(garage), user.id).run();
  return json({ ok: true, garage });
}

const ROUTES = {
  "POST /api/register": register,
  "POST /api/login": login,
  "POST /api/logout": logout,
  "GET /api/me": me,
  "PUT /api/garage": saveGarage,
};

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const handler = ROUTES[`${request.method} ${url.pathname.replace(/\/$/, "")}`];
  if (!handler) return json({ error: "Такого адреса нет." }, 404);
  if (!env.DB) {
    return json({ error: "База D1 не подключена: Settings → Bindings → D1, имя переменной DB, потом Redeploy." }, 500);
  }
  try {
    return await handler(request, env);
  } catch (err) {
    console.error(err);
    return json({ error: "Ошибка сервера. Попробуй ещё раз." }, 500);
  }
}
