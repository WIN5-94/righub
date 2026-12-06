document.addEventListener("DOMContentLoaded", () => {
  // Toast helper
  const showToast = (msg, type = "success") => {
    let container = document.getElementById("righub-toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "righub-toast-container";
      container.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:8px;";
      document.body.appendChild(container);
    }
    const el = document.createElement("div");
    el.className = `alert alert-${type} shadow-lg mb-0 py-2 px-3 border-0`;
    el.style.cssText = "background:#1e222d;color:#fff;border-left:4px solid #a855f7 !important;border-radius:10px;font-size:0.9rem;";
    el.innerHTML = `<i class="bi bi-lightning-charge-fill text-warning me-2"></i>${msg}`;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };

  // Category strip filtering on Homepage
  const catTiles = document.querySelectorAll(".cat-tile[data-category]");
  const productCols = document.querySelectorAll(".catalog-item-col");
  const resetFilterBtn = document.getElementById("reset-category-filter");

  const applyFilters = () => {
    const activeTile = document.querySelector(".cat-tile.active");
    const selectedCat = activeTile ? activeTile.dataset.category : "all";
    const query = (document.getElementById("navbar-search")?.value || "").toLowerCase().trim();

    productCols.forEach(col => {
      const cat = col.dataset.category;
      const text = col.dataset.search.toLowerCase();
      const matchCat = selectedCat === "all" || cat === selectedCat;
      const matchSearch = !query || text.includes(query);
      col.style.display = (matchCat && matchSearch) ? "" : "none";
    });

    if (resetFilterBtn) {
      resetFilterBtn.style.display = selectedCat !== "all" ? "inline-block" : "none";
    }
  };

  catTiles.forEach(tile => {
    tile.addEventListener("click", () => {
      const wasActive = tile.classList.contains("active");
      catTiles.forEach(t => t.classList.remove("active"));
      if (!wasActive) {
        tile.classList.add("active");
      }
      applyFilters();
      document.getElementById("catalog-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  if (resetFilterBtn) {
    resetFilterBtn.addEventListener("click", () => {
      catTiles.forEach(t => t.classList.remove("active"));
      applyFilters();
    });
  }

  // Фильтры-чипы (сборки, игроки): [data-filter-scope] > .filter-chip + .filter-item
  const scopes = document.querySelectorAll("[data-filter-scope]");

  const applyScope = (scope) => {
    const active = scope.querySelector(".filter-chip.active");
    const group = (active && active.dataset.filter) || "all";
    const query = (document.getElementById("navbar-search")?.value || "").toLowerCase().trim();
    const limit = Number(scope.dataset.limit || 0);
    const budget = scope.querySelector(".budget-chip.active");
    const bMin = budget ? Number(budget.dataset.min) : 0;
    const bMax = budget ? Number(budget.dataset.max) : Infinity;
    let shown = 0;
    scope.querySelectorAll(".filter-item").forEach(item => {
      const price = Number(item.dataset.price || 0);
      const okBudget = !item.dataset.price || (price >= bMin && price < bMax);
      const okGroup = (group === "all" || item.dataset.group === group) && okBudget;
      const okSearch = !query || (item.dataset.search || "").toLowerCase().includes(query);
      let visible = okGroup && okSearch;
      if (visible && limit && !query && shown >= limit) visible = false;
      if (visible) shown++;
      item.style.display = visible ? "" : "none";
    });
    const empty = scope.querySelector(".empty-state");
    if (empty) empty.style.display = shown ? "none" : "";
  };

  scopes.forEach(scope => {
    // Фильтр по бюджету (страница сборок)
    const budgetChips = scope.querySelectorAll(".budget-chip");
    const budgetRow = scope.querySelector("[data-budget-row]");
    const initialBudget = new URLSearchParams(window.location.search).get("budget") || (budgetRow && budgetRow.dataset.initialBudget);
    if (budgetRow && initialBudget) {
      const b = scope.querySelector(`.budget-chip[data-key="${initialBudget}"]`);
      if (b) { budgetChips.forEach(c => c.classList.remove("active")); b.classList.add("active"); }
    }
    budgetChips.forEach(chip => chip.addEventListener("click", () => {
      budgetChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      applyScope(scope);
      const url = new URL(window.location);
      if (chip.dataset.key === "all") url.searchParams.delete("budget");
      else url.searchParams.set("budget", chip.dataset.key);
      history.replaceState(null, "", url);
    }));

    const chips = scope.querySelectorAll(".filter-chip:not(.budget-chip)");
    const urlParams = new URLSearchParams(window.location.search);
    const initial = urlParams.get("group") || urlParams.get("type") || scope.dataset.initial;
    if (initial && initial !== "all") {
      const target = scope.querySelector(`.filter-chip[data-filter="${initial}"]`);
      if (target) {
        chips.forEach(c => c.classList.remove("active"));
        target.classList.add("active");
      }
    }
    chips.forEach(chip => {
      chip.addEventListener("click", () => {
        chips.forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
        applyScope(scope);
        const url = new URL(window.location);
        if (scope.dataset.initial !== undefined) {
          const key = window.location.pathname.startsWith("/pros") ? "type" : "group";
          if (chip.dataset.filter === "all") url.searchParams.delete(key);
          else url.searchParams.set(key, chip.dataset.filter);
          history.replaceState(null, "", url);
        }
      });
    });
    applyScope(scope);
  });

  // Миниатюры баннеров на главной: подсветка активного слайда
  const heroEl = document.getElementById("heroCarousel");
  const thumbs = document.querySelectorAll(".hero-thumbs button");
  if (heroEl && thumbs.length) {
    heroEl.addEventListener("slide.bs.carousel", (e) => {
      thumbs.forEach((t, i) => t.classList.toggle("active", i === e.to));
    });
  }

  // Сортировка сборок по цене
  const sortSelect = document.getElementById("sort-select");
  const grid = document.getElementById("builds-grid");
  if (sortSelect && grid) {
    sortSelect.addEventListener("change", () => {
      const items = [...grid.querySelectorAll(".filter-item")];
      const mode = sortSelect.value;
      items.sort((a, b) => {
        if (mode === "price-asc") return a.dataset.price - b.dataset.price;
        if (mode === "price-desc") return b.dataset.price - a.dataset.price;
        return a.dataset.order - b.dataset.order;
      });
      items.forEach(i => grid.appendChild(i));
    });
  }

  const searchInput = document.getElementById("navbar-search");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      applyFilters();
      scopes.forEach(applyScope);
    });
    // На страницах без каталога Enter ведёт к поиску по каталогу на главной
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !productCols.length && !scopes.length) {
        window.location.href = "/?q=" + encodeURIComponent(searchInput.value) + "#catalog-section";
      }
    });
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      searchInput.value = q;
      applyFilters();
      scopes.forEach(applyScope);
    }
  }

  // Add to Setup (+) button
  document.querySelectorAll(".btn-add-setup").forEach(btn => {
    btn.addEventListener("click", async () => {
      const productId = btn.dataset.productId;
      try {
        const res = await fetch("/api/setup/equip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product_id: Number(productId) })
        });
        const data = await res.json();
        if (data.auth_required) {
          window.location.href = "/login";
          return;
        }
        if (!data.ok && data.message) {
          showToast(data.message, "warning");
        }
        if (data.ok) {
          showToast(data.message);
          if (window.location.pathname === "/dashboard") {
            setTimeout(() => window.location.reload(), 600);
          }
        }
      } catch (e) {
        console.error(e);
      }
    });
  });

  // Favorite heart button
  document.querySelectorAll(".btn-fav").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const productId = btn.dataset.productId;
      try {
        const res = await fetch(`/api/favorite/${productId}`, { method: "POST" });
        const data = await res.json();
        if (data.auth_required) {
          window.location.href = "/login";
          return;
        }
        if (data.ok) {
          btn.classList.toggle("liked", data.liked);
          const icon = btn.querySelector("i");
          if (icon) {
            icon.className = data.liked ? "bi bi-heart-fill" : "bi bi-heart";
          }
          showToast(data.liked ? "Добавлено в избранное" : "Убрано из избранного");
        }
      } catch (err) {
        console.error(err);
      }
    });
  });

  // Dashboard: Swap item from select/button
  document.querySelectorAll(".swap-select").forEach(sel => {
    sel.addEventListener("change", async () => {
      const pid = sel.value;
      if (!pid) return;
      const res = await fetch("/api/setup/equip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: Number(pid) })
      });
      const data = await res.json();
      if (data.ok) {
        window.location.reload();
      }
    });
  });

  // Dashboard: Remove slot item
  document.querySelectorAll(".btn-remove-slot").forEach(btn => {
    btn.addEventListener("click", async () => {
      const slot = btn.dataset.slot;
      const res = await fetch("/api/setup/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot })
      });
      const data = await res.json();
      if (data.ok) {
        window.location.reload();
      }
    });
  });
});
