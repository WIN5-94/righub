// RigHub FX: анимации интерфейса.
// Всё отключается, если в системе включено «уменьшить движение».
(() => {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  document.documentElement.classList.add(reduce ? "fx-off" : "fx-on");
  if (reduce) return;

  // ---------- 1. Счётчик чисел ----------
  const fmt = (n) => Math.round(n).toLocaleString("ru-RU").replace(/ /g, " ");
  const countUp = (el, duration = 1100) => {
    const target = Number(el.dataset.count);
    if (!isFinite(target)) return;
    const prefix = el.dataset.prefix || "";
    const suffix = el.dataset.suffix || "";
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = prefix + fmt(target * eased) + suffix;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  // ---------- 2. Появление при прокрутке (лесенкой) ----------
  const revealTargets = [
    ".home-sec .home-head", ".home-cat", ".home-budget", ".home-compare",
    ".row > .col", ".page-head", ".tier-card", ".builder-showcase",
  ];
  const items = document.querySelectorAll(revealTargets.join(","));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      // задержка по позиции среди соседей: эффект лесенки
      const siblings = el.parentElement ? [...el.parentElement.children].filter(c => c.classList.contains("fx-reveal")) : [];
      const idx = Math.max(0, siblings.indexOf(el));
      el.style.transitionDelay = `${Math.min(idx, 8) * 70}ms`;
      el.classList.add("fx-in");
      el.querySelectorAll("[data-count]").forEach((c) => countUp(c));
      el.querySelectorAll(".home-meter span, .fx-meter").forEach((m) => m.classList.add("fx-fill"));
      io.unobserve(el);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  items.forEach((el) => {
    // то, что уже видно на первом экране, не прячем
    if (el.getBoundingClientRect().top < window.innerHeight * 0.85) return;
    el.classList.add("fx-reveal");
    io.observe(el);
  });

  // ---------- 3. 3D-наклон карточек с бликом ----------
  if (finePointer) {
    const tiltSel = ".build-card, .person-card, .product-card, .home-cat, .build-tile";
    document.querySelectorAll(tiltSel).forEach((card) => {
      card.classList.add("fx-tilt");
      const glare = document.createElement("span");
      glare.className = "fx-glare";
      card.appendChild(glare);
      let frame = null;
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          card.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
          card.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
          card.style.setProperty("--gx", `${x * 100}%`);
          card.style.setProperty("--gy", `${y * 100}%`);
        });
      });
      card.addEventListener("pointerleave", () => {
        cancelAnimationFrame(frame);
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      });
    });
  }

  // ---------- 4. Баннеры: текст влетает при каждой смене слайда ----------
  const hero = document.getElementById("heroCarousel");
  if (hero) {
    const animateSlide = (slide) => {
      if (!slide) return;
      slide.classList.remove("fx-slide-in");
      void slide.offsetWidth; // перезапуск анимации
      slide.classList.add("fx-slide-in");
      slide.querySelectorAll("[data-count]").forEach((c) => countUp(c, 900));
    };
    animateSlide(hero.querySelector(".carousel-item.active"));
    hero.addEventListener("slide.bs.carousel", (e) => animateSlide(e.relatedTarget));

    // лёгкий параллакс фото за курсором
    if (finePointer) {
      hero.addEventListener("pointermove", (e) => {
        const r = hero.getBoundingClientRect();
        hero.style.setProperty("--px", `${((e.clientX - r.left) / r.width - 0.5) * -18}px`);
        hero.style.setProperty("--py", `${((e.clientY - r.top) / r.height - 0.5) * -12}px`);
      });
      hero.addEventListener("pointerleave", () => {
        hero.style.setProperty("--px", "0px");
        hero.style.setProperty("--py", "0px");
      });
    }
  }

  // ---------- 5. Счётчики, которые видны сразу ----------
  document.querySelectorAll("[data-count]").forEach((el) => {
    if (el.closest(".fx-reveal") || el.closest("#heroCarousel")) return;
    if (el.getBoundingClientRect().top < window.innerHeight) countUp(el);
  });
  document.querySelectorAll(".home-meter span").forEach((m) => {
    if (!m.closest(".fx-reveal")) m.classList.add("fx-fill");
  });

  // ---------- 7. Полоса прокрутки и сжатие шапки ----------
  const bar = document.querySelector(".fx-progress");
  const nav = document.querySelector(".navbar-righub");
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
      if (nav) nav.classList.toggle("fx-shrunk", window.scrollY > 40);
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // ---------- 8. Световое пятно за курсором ----------
  const spot = document.querySelector(".fx-spotlight");
  if (spot && finePointer) {
    window.addEventListener("pointermove", (e) => {
      spot.style.setProperty("--sx", `${e.clientX}px`);
      spot.style.setProperty("--sy", `${e.clientY}px`);
      spot.classList.add("on");
    }, { passive: true });
    document.addEventListener("pointerleave", () => spot.classList.remove("on"));
  }

  // ---------- 9. Магнитные кнопки ----------
  if (finePointer) {
    document.querySelectorAll(".fx-magnet").forEach((btn) => {
      btn.addEventListener("pointermove", (e) => {
        const r = btn.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * 0.25;
        const dy = (e.clientY - (r.top + r.height / 2)) * 0.35;
        btn.style.translate = `${dx}px ${dy}px`;
      });
      btn.addEventListener("pointerleave", () => { btn.style.translate = "0 0"; });
    });
  }

  // ---------- 10. Поиск: подсказки печатаются сами ----------
  const search = document.getElementById("navbar-search");
  if (search) {
    const words = ["donk", "Wooting 60HE+", "RTX 5090", "s1mple", "Viper V3 Pro", "Ryzen 7 9800X3D", "shroud"];
    let wi = 0, ci = 0, deleting = false, timer = null;
    const base = "Поиск: ";
    const step = () => {
      if (document.activeElement === search || search.value) {
        search.placeholder = base + "donk, Wooting, RTX 5090...";
        timer = setTimeout(step, 1200);
        return;
      }
      const w = words[wi];
      ci += deleting ? -1 : 1;
      search.placeholder = base + w.slice(0, ci) + (ci % 2 ? "▍" : "");
      let delay = deleting ? 45 : 90;
      if (!deleting && ci === w.length) { deleting = true; delay = 1400; }
      else if (deleting && ci === 0) { deleting = false; wi = (wi + 1) % words.length; delay = 300; }
      timer = setTimeout(step, delay);
    };
    timer = setTimeout(step, 1500);
  }

  // ---------- 11. Плавные переходы между страницами ----------
  document.body.classList.add("fx-page-in");
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if ((a.getAttribute("href") || "").startsWith("#") || a.dataset.bsToggle) return;
    const url = new URL(a.href, location.href);
    if (a.target === "_blank" || url.origin !== location.origin || a.hasAttribute("download")) return;
    if (url.pathname === location.pathname && url.hash) return;
    e.preventDefault();
    document.body.classList.add("fx-page-out");
    setTimeout(() => { location.href = a.href; }, 220);
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) document.body.classList.remove("fx-page-out"); });

  // ---------- 6. Пульс кнопки «В сетап» после добавления ----------
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-add-setup, .btn-fav");
    if (!btn) return;
    btn.classList.remove("fx-pop");
    void btn.offsetWidth;
    btn.classList.add("fx-pop");
  });
})();
