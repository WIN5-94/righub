// Гараж в браузере для статичной версии сайта (Cloudflare Pages).
// Сетап и избранное хранятся в localStorage посетителя, без регистрации.
(() => {
  const D = window.RIGHUB_DATA;
  if (!D) return;

  const KEY = "righub_garage_v1";
  const SLOTS = [
    ["pc_build", "Системный блок", "bi-pc-display"],
    ["mouse", "Мышь", "bi-mouse2"],
    ["keyboard", "Клавиатура", "bi-keyboard"],
    ["mousepad", "Коврик", "bi-aspect-ratio"],
    ["headset", "Наушники", "bi-headphones"],
  ];
  const SLOT_KEYS = SLOTS.map((s) => s[0]);
  const byId = {};
  D.products.forEach((p) => { byId[p.id] = p; });

  // ---------- Хранилище ----------
  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "{}");
      return { slots: s.slots || {}, favs: s.favs || [] };
    } catch (e) { return { slots: {}, favs: [] }; }
  };
  let state = load();
  let user = null;          // имя пользователя, если вошёл
  let apiReady = false;     // есть ли сервер /api (на Cloudflare есть, в обычной папке нет)

  // ---------- Сервер (Cloudflare Worker + D1) ----------
  const api = async (method, path, body) => {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      keepalive: true,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* не JSON */ }
    return { ok: res.ok, status: res.status, data };
  };

  let syncTimer = null;
  const syncToServer = () => {
    if (!user) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      api("PUT", "/api/garage", { slots: state.slots, favs: state.favs }).catch(() => {});
    }, 400);
  };

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* приватный режим */ }
    syncToServer();
    refreshNav();
  };

  // ---------- Утилиты ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
  const toast = (msg, warn) => {
    let box = document.getElementById("garage-toast");
    if (!box) {
      box = document.createElement("div");
      box.id = "garage-toast";
      box.className = "garage-toast";
      box.setAttribute("role", "status");
      document.body.appendChild(box);
    }
    box.classList.toggle("warn", !!warn);
    box.textContent = msg;
    box.classList.remove("show"); void box.offsetWidth; box.classList.add("show");
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove("show"), 3000);
  };
  // «Logitech G» + «G Pro X» → «Logitech G Pro X»
  const fullName = (p) => {
    const parts = p.brand.split(" ");
    const last = parts[parts.length - 1];
    return parts.length > 1 && p.name.startsWith(last + " ")
      ? parts.slice(0, -1).join(" ") + " " + p.name
      : p.brand + " " + p.name;
  };
  const owned = () => SLOT_KEYS.map((k) => state.slots[k]).filter((id) => byId[id]);
  const total = () => owned().reduce((s, id) => s + byId[id].price, 0);
  const slotFor = (p) => (SLOT_KEYS.includes(p.category) ? p.category : (p.category === "hardware" ? "pc_build" : null));

  const matches = () => {
    const mine = new Set(owned());
    return D.people.map((p) => {
      const overlap = p.ids.filter((id) => mine.has(id)).length;
      return { ...p, overlap, total: p.ids.length, percent: p.ids.length ? Math.round(overlap / p.ids.length * 100) : 0 };
    }).sort((a, b) => b.percent - a.percent || a.nickname.localeCompare(b.nickname));
  };

  // ---------- Действия ----------
  const equip = (id) => {
    const p = byId[id];
    if (!p) return;
    const slot = slotFor(p);
    if (!slot) { toast("Процессоры и видеокарты входят в сборку ПК: выбери готовую сборку с ними.", true); return; }
    state.slots[slot] = p.id;
    save();
    toast(`${fullName(p)} в твоём гараже`);
    renderGarage();
  };
  const toggleFav = (id) => {
    const i = state.favs.indexOf(id);
    if (i >= 0) state.favs.splice(i, 1); else state.favs.push(id);
    save();
    markFavs();
    toast(i >= 0 ? "Убрано из избранного" : "Добавлено в избранное");
    renderGarage();
  };
  const cloneBuild = (buildId) => {
    const b = D.builds[buildId];
    if (!b) return;
    state.slots = {};
    b.ids.forEach((id) => { const p = byId[id]; const s = p && slotFor(p); if (s) state.slots[s] = id; });
    save();
    toast(`«${b.title}» в твоём гараже`);
    setTimeout(() => { location.href = "/garage/"; }, 700);
  };

  // Перехватываем кнопки раньше обработчиков серверной версии
  document.addEventListener("click", (e) => {
    const add = e.target.closest(".btn-add-setup");
    const fav = e.target.closest(".btn-fav");
    const clone = e.target.closest("[data-clone-build]");
    if (!add && !fav && !clone) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (add) equip(Number(add.dataset.productId));
    else if (fav) toggleFav(Number(fav.dataset.productId));
    else cloneBuild(Number(clone.dataset.cloneBuild));
  }, true);

  // ---------- Сердечки и шапка ----------
  const markFavs = () => {
    document.querySelectorAll(".btn-fav").forEach((btn) => {
      const on = state.favs.includes(Number(btn.dataset.productId));
      btn.classList.toggle("liked", on);
      const icon = btn.querySelector("i");
      if (icon) icon.className = "bi " + (on ? "bi-heart-fill" : "bi-heart");
    });
  };

  const refreshNav = () => {
    const area = document.querySelector(".auth-area");
    if (!area) return;
    const n = owned().length;
    const garageBtn = `<a href="/garage/" class="btn btn-neon-purple btn-sm rounded-pill px-3"><i class="bi bi-grid-1x2-fill me-1"></i>${user ? esc(user) + " · Гараж" : "Мой гараж"}${n ? ` ${n}/5` : ""}</a>`;
    if (user) {
      area.innerHTML = garageBtn + `<button type="button" class="btn btn-outline-secondary btn-sm rounded-pill px-3" data-logout>Выйти</button>`;
    } else if (apiReady) {
      area.innerHTML = (n ? garageBtn : "") +
        `<a href="/login/" class="btn btn-outline-light btn-sm rounded-pill px-3">Войти</a>` +
        `<a href="/register/" class="btn btn-neon-red btn-sm rounded-pill px-3">Регистрация</a>`;
    } else {
      area.innerHTML = garageBtn;
    }
  };

  // ---------- Вход, регистрация, выход ----------
  const formError = (form, msg) => {
    let box = form.querySelector(".auth-error");
    if (!box) {
      box = document.createElement("div");
      box.className = "alert alert-danger auth-error py-2 small";
      box.setAttribute("role", "alert");
      form.prepend(box);
    }
    box.textContent = msg;
  };

  const bindAuthForms = () => {
    const path = location.pathname;
    const form = document.querySelector("main form");
    if (!form || !(path.startsWith("/login") || path.startsWith("/register"))) return;
    const isRegister = path.startsWith("/register");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!apiReady) {
        formError(form, "Вход и регистрация работают на сайте в Cloudflare, а не в локальной папке.");
        return;
      }
      const btn = form.querySelector("button[type=submit]");
      const val = (name) => (form.querySelector(`[name=${name}]`) || {}).value || "";
      const body = isRegister
        ? { username: val("username"), email: val("email"), password: val("password"), garage: state }
        : { login: val("login_input"), password: val("password"), garage: state };
      btn.disabled = true;
      try {
        const res = await api("POST", isRegister ? "/api/register" : "/api/login", body);
        if (!res.ok) { formError(form, res.data.error || "Что-то пошло не так. Попробуй ещё раз."); return; }
        user = res.data.user.username;
        state = { slots: res.data.user.garage.slots || {}, favs: res.data.user.garage.favs || [] };
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { /* */ }
        location.href = "/garage/";
      } catch (err) {
        formError(form, "Нет связи с сервером. Проверь интернет и попробуй ещё раз.");
      } finally {
        btn.disabled = false;
      }
    });
  };

  document.addEventListener("click", async (e) => {
    const out = e.target.closest("[data-logout]");
    if (!out) return;
    e.preventDefault();
    await api("POST", "/api/logout").catch(() => {});
    user = null;
    state = { slots: {}, favs: [] };
    try { localStorage.removeItem(KEY); } catch (err) { /* */ }
    location.href = "/";
  });

  // ---------- Блок «Сравни с про» на главной ----------
  const homeMatch = () => {
    const box = document.querySelector("[data-home-match]");
    if (!box || !owned().length) return;
    const top = matches()[0];
    const wrap = box.closest(".home-compare");
    const h = wrap && wrap.querySelector("h2");
    const p = wrap && wrap.querySelector("h2 + p");
    if (h) h.textContent = `Твой сетап больше всего похож на сетап ${top.nickname}`;
    if (p) p.textContent = `${top.overlap} из ${top.total} девайсов совпадают. Поменяй пару слотов в гараже, и совпадение вырастет.`;
    box.style.setProperty("--accent", top.accent);
    const av = box.querySelector(".person-avatar");
    if (av) av.innerHTML = top.avatar ? `<img src="${esc(top.avatar)}" alt="${esc(top.nickname)}">` : esc(top.initials);
    const num = box.querySelector(".home-match-num");
    if (num) num.textContent = `${top.percent}%`;
    const bar = box.querySelector(".home-meter span");
    if (bar) bar.style.width = `${top.percent}%`;
    const label = box.querySelector(".small");
    if (label) label.textContent = `совпадение с ${top.nickname}`;
    const btns = wrap && wrap.querySelectorAll(".btn");
    if (btns && btns.length) {
      btns[0].textContent = "Открыть гараж";
      btns[0].setAttribute("href", "/garage/");
      for (let i = 1; i < btns.length; i++) btns[i].remove();
    }
  };

  // ---------- Страница гаража ----------
  function renderGarage() {
    const root = document.getElementById("garage-root");
    if (!root) return;
    const sum = total();

    const slotsHtml = SLOTS.map(([key, title, icon]) => {
      const item = byId[state.slots[key]];
      const options = D.products.filter((p) => slotFor(p) === key)
        .sort((a, b) => a.price - b.price)
        .map((p) => `<option value="${p.id}" ${item && item.id === p.id ? "selected" : ""}>${esc(fullName(p))} ($${Math.round(p.price)})</option>`).join("");
      return `
        <div class="garage-slot">
          <div class="row align-items-center g-3">
            <div class="col-auto">
              <div class="rounded-3 bg-dark d-flex align-items-center justify-content-center overflow-hidden slot-thumb">
                ${item ? `<img src="${esc(item.img)}" alt="${esc(item.name)}" onerror="this.onerror=null;this.src='${esc(item.fallback)}';this.classList.add('is-fallback')">` : `<i class="bi ${icon} fs-2 text-secondary"></i>`}
              </div>
            </div>
            <div class="col">
              <div class="small text-info fw-semibold">${title}</div>
              ${item
                ? `<div class="h6 fw-bold text-white mb-1">${esc(fullName(item))}</div><span class="fw-bold text-warning">${money(item.price)}</span>`
                : `<div class="text-secondary small">Слот пуст: выбери девайс из списка или в каталоге</div>`}
            </div>
            <div class="col-md-4 d-flex gap-2">
              <select class="form-select form-select-sm bg-dark text-white border-secondary" data-slot="${key}" aria-label="${title}">
                <option value="">Выбрать / заменить...</option>${options}
              </select>
              ${item ? `<button class="btn btn-sm btn-outline-danger" data-clear="${key}" title="Очистить слот" aria-label="Очистить слот"><i class="bi bi-x-lg"></i></button>` : ""}
            </div>
          </div>
        </div>`;
    }).join("");

    const budgetHtml = SLOTS.map(([key, title]) => {
      const item = byId[state.slots[key]];
      const val = item ? item.price : 0;
      const pct = sum ? Math.round(val / sum * 100) : 0;
      return `<div class="g-bar"><div class="d-flex justify-content-between small mb-1"><span class="text-secondary">${title}</span><span class="text-white">${val ? money(val) : "—"}</span></div>
        <div class="progress bg-dark" style="height:8px;"><div class="progress-bar" style="width:${pct}%;background:#a855f7;"></div></div></div>`;
    }).join("");

    const matchHtml = matches().slice(0, 8).map((m) => `
      <div class="mb-3">
        <div class="d-flex justify-content-between small mb-1">
          <a href="/pro/${esc(m.slug)}/" class="text-white text-decoration-none fw-semibold">${esc(m.nickname)}</a>
          <span class="text-secondary">${m.overlap}/${m.total} · <strong class="text-white">${m.percent}%</strong></span>
        </div>
        <div class="progress bg-dark" style="height:8px;"><div class="progress-bar" style="width:${m.percent}%;background:${esc(m.accent)};"></div></div>
      </div>`).join("");

    const favs = state.favs.map((id) => byId[id]).filter(Boolean);
    const favHtml = favs.length ? `
      <div class="mt-5">
        <h2 class="h5 fw-bold brand-font mb-3 text-white">ИЗБРАННОЕ</h2>
        <div class="row g-3 row-cols-1 row-cols-sm-2 row-cols-md-4">
          ${favs.map((f) => `
            <div class="col"><div class="product-card p-3">
              <div class="fav-thumb mb-2"><img src="${esc(f.img)}" alt="${esc(f.name)}" onerror="this.onerror=null;this.src='${esc(f.fallback)}';this.classList.add('is-fallback')"></div>
              <div class="small text-secondary">${esc(f.brand)}</div>
              <div class="fw-bold text-white mb-2">${esc(f.name)}, ${money(f.price)}</div>
              <div class="d-flex gap-2">
                ${slotFor(f) ? `<button class="btn btn-sm btn-neon-purple rounded-pill flex-grow-1 btn-add-setup" data-product-id="${f.id}">В сетап</button>` : ""}
                <button class="btn btn-sm btn-outline-light rounded-pill btn-fav liked" data-product-id="${f.id}" aria-label="Убрать из избранного"><i class="bi bi-heart-fill"></i></button>
              </div>
            </div></div>`).join("")}
        </div>
      </div>` : "";

    root.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 class="h3 fw-bold brand-font text-white mb-1">${user ? "ГАРАЖ " + esc(user).toUpperCase() : "МОЙ ГАРАЖ"}</h1>
          <div class="small text-secondary">${user
            ? "Сетап сохраняется в твоём аккаунте и виден с любого устройства"
            : apiReady
              ? `Сейчас сетап хранится только в этом браузере. <a href="/register/" class="text-info">Зарегистрируйся</a> или <a href="/login/" class="text-info">войди</a>, чтобы сохранить его в аккаунте`
              : "Сетап сохраняется в этом браузере"}</div>
        </div>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <div class="px-4 py-2 rounded-pill bg-dark border border-secondary border-opacity-50">
            <span class="text-secondary small me-2">Бюджет сетапа:</span>
            <span class="fs-4 fw-bold text-white">${money(sum)}</span>
          </div>
          ${owned().length ? `<button class="btn btn-outline-secondary rounded-pill" data-reset>Очистить</button>` : ""}
        </div>
      </div>
      ${owned().length ? "" : `<div class="garage-empty mb-4">Гараж пока пуст. Выбери девайсы в слотах ниже или забери готовую сборку на странице <a href="/builds/">«Сборки»</a>.</div>`}
      <div class="row g-4">
        <div class="col-lg-8">
          <h2 class="h5 fw-bold brand-font mb-3 text-white">СЛОТЫ РАБОЧЕГО МЕСТА</h2>
          <div class="d-flex flex-column gap-3">${slotsHtml}</div>
        </div>
        <div class="col-lg-4">
          <div class="garage-slot mb-4">
            <h3 class="h6 fw-bold brand-font mb-3 text-white">РАСПРЕДЕЛЕНИЕ БЮДЖЕТА</h3>
            ${budgetHtml}
          </div>
          <div class="garage-slot">
            <h3 class="h6 fw-bold brand-font mb-3 text-white">СОВПАДЕНИЕ С PRO И БЛОГЕРАМИ</h3>
            ${matchHtml}
            <a href="/pros/" class="small text-info text-decoration-none">Все игроки и блогеры</a>
          </div>
        </div>
      </div>
      ${favHtml}`;

    root.querySelectorAll("select[data-slot]").forEach((sel) => {
      sel.addEventListener("change", () => { if (sel.value) equip(Number(sel.value)); });
    });
    root.querySelectorAll("[data-clear]").forEach((b) => b.addEventListener("click", () => {
      delete state.slots[b.dataset.clear]; save(); renderGarage();
    }));
    const reset = root.querySelector("[data-reset]");
    if (reset) reset.addEventListener("click", () => {
      state = { slots: {}, favs: state.favs }; save(); renderGarage(); toast("Гараж очищен");
    });
  }

  // ---------- Старт ----------
  const render = () => { refreshNav(); markFavs(); homeMatch(); renderGarage(); };
  render();
  bindAuthForms();

  // Узнаём у сервера, вошёл ли посетитель
  api("GET", "/api/me").then((res) => {
    if (!res.ok || !("user" in res.data)) return; // сервера нет: работаем как раньше
    apiReady = true;
    if (res.data.user) {
      user = res.data.user.username;
      const server = res.data.user.garage || { slots: {}, favs: [] };
      const serverEmpty = !Object.keys(server.slots || {}).length && !(server.favs || []).length;
      if (serverEmpty && owned().length) {
        syncToServer(); // переносим то, что собрал до входа
      } else {
        state = { slots: server.slots || {}, favs: server.favs || [] };
        try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* */ }
      }
      if (location.pathname.startsWith("/login") || location.pathname.startsWith("/register")) {
        location.href = "/garage/";
        return;
      }
    }
    render();
  }).catch(() => {});
})();
