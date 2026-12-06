import os
import json
import sqlite3
from functools import wraps
from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify, abort
from werkzeug.security import generate_password_hash, check_password_hash

import seed_data

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "righub_super_secret_neon_key_2026")
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "righub.db")

# Увеличьте, когда меняете схему или стартовые данные: старая база пересоздастся
# (аккаунты пользователей сохраняются, их сетапы — нет).
SCHEMA_VERSION = 3

SLOTS = ("pc_build", "mouse", "keyboard", "mousepad", "headset")

FALLBACK_IMG = {
    "pc_build": "/static/img/pc_purple.svg",
    "hardware": "/static/img/pc_orange.svg",
    "mouse": "/static/img/mouse_gpx2.svg",
    "keyboard": "/static/img/kbd_wooting.svg",
    "mousepad": "/static/img/pad_artisan.svg",
    "headset": "/static/img/headset_pro.svg",
    "cpu": "/static/img/cpu.svg",
    "gpu": "/static/img/gpu.svg",
}

# Отдельные вкладки комплектующих
PARTS = {
    "cpu": {
        "title": "ПРОЦЕССОРЫ",
        "kicker": "CPU",
        "spec_key": "CPU",
        "lead": "Актуальные процессоры AMD и Intel для игр, стримов и монтажа. Под каждым видно, в каких готовых сборках он стоит.",
        "compare": ["Ядра", "Частота", "Кэш L3", "Сокет", "TDP"],
    },
    "gpu": {
        "title": "ВИДЕОКАРТЫ",
        "kicker": "GPU",
        "spec_key": "GPU",
        "lead": "Видеокарты NVIDIA GeForce и AMD Radeon: от бюджетного 1080p до 4K на 240 Гц. Под каждой видно, в каких готовых сборках она стоит.",
        "compare": ["Память", "Ядра", "TDP", "Цель"],
    },
}

PEOPLE_IMG_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "img", "people")

GROUP_LABELS = {
    "showcase": "Медийные сборки",
    "pro": "Киберспорт",
    "streamer": "Стримеры",
    "youtube": "YouTube",
    "tier": "Бюджетные ступени",
}

PEOPLE_TYPES = {
    "esports": ("Киберспорт", "bi-trophy-fill"),
    "streamer": ("Стример", "bi-broadcast"),
    "youtube": ("YouTube", "bi-youtube"),
}

FLAGS = {"UA": "🇺🇦", "RU": "🇷🇺", "BA": "🇧🇦", "FR": "🇫🇷", "KR": "🇰🇷", "CA": "🇨🇦", "US": "🇺🇸"}


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    specs_json TEXT NOT NULL,
    image_url TEXT NOT NULL,
    badge TEXT,
    badge_color TEXT DEFAULT 'purple',
    picks_count INTEGER DEFAULT 50
);

CREATE TABLE IF NOT EXISTS builds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    slug TEXT UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    tier TEXT DEFAULT 'custom',
    build_group TEXT DEFAULT 'user',
    author TEXT,
    cover_img TEXT,
    accent_color TEXT DEFAULT '#a855f7',
    is_featured INTEGER DEFAULT 0,
    is_banner INTEGER DEFAULT 0,
    is_public INTEGER DEFAULT 1,
    total_price REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS build_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    build_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    slot_type TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pro_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    nickname TEXT NOT NULL,
    real_name TEXT,
    country TEXT,
    team_or_channel TEXT,
    type TEXT NOT NULL,
    game TEXT NOT NULL,
    tagline TEXT,
    cover_img TEXT NOT NULL,
    accent_color TEXT NOT NULL,
    settings_json TEXT NOT NULL,
    build_id INTEGER
);

CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    UNIQUE(user_id, product_id)
);
"""


def init_db():
    conn = get_db()
    cur = conn.cursor()

    version = cur.execute("PRAGMA user_version").fetchone()[0]
    if version < SCHEMA_VERSION:
        # Старая версия базы: пересоздаём каталог, сохраняя аккаунты
        cur.executescript("""
            DROP TABLE IF EXISTS products;
            DROP TABLE IF EXISTS builds;
            DROP TABLE IF EXISTS build_items;
            DROP TABLE IF EXISTS pro_profiles;
            DROP TABLE IF EXISTS favorites;
        """)
    cur.executescript(SCHEMA)

    if version < SCHEMA_VERSION:
        seed(cur)
        cur.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    conn.commit()
    conn.close()


def seed(cur):
    pid = {}
    for (key, name, brand, cat, price, specs, img, badge, color, picks) in seed_data.PRODUCTS:
        cur.execute("""
            INSERT INTO products (key, name, brand, category, price, specs_json, image_url, badge, badge_color, picks_count)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (key, name, brand, cat, price, json.dumps(specs, ensure_ascii=False), img, badge, color, picks))
        pid[key] = cur.lastrowid

    def add_build(slug, title, desc, tier, group, author, cover, accent, banner, items, user_id=None, featured=1):
        cur.execute("""
            INSERT INTO builds (user_id, slug, title, description, tier, build_group, author, cover_img,
                                accent_color, is_featured, is_banner, is_public)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        """, (user_id, slug, title, desc, tier, group, author, cover, accent, featured, banner))
        bid = cur.lastrowid
        for slot, key in items.items():
            cur.execute("INSERT INTO build_items (build_id, product_id, slot_type) VALUES (?, ?, ?)",
                        (bid, pid[key], slot))
        cur.execute("""
            UPDATE builds SET total_price = (
                SELECT COALESCE(SUM(p.price), 0) FROM build_items bi JOIN products p ON p.id = bi.product_id
                WHERE bi.build_id = ?) WHERE id = ?
        """, (bid, bid))
        return bid

    build_ids = {}
    for b in seed_data.BUILDS:
        build_ids[b["slug"]] = add_build(b["slug"], b["title"], b["description"], b["tier"], b["group"],
                                         b["author"], b["cover"], b["accent"], b["banner"], b["items"])

    group_by_type = {"esports": "pro", "streamer": "streamer", "youtube": "youtube"}
    for p in seed_data.PEOPLE:
        if p.get("build_slug"):
            bid = build_ids[p["build_slug"]]
        else:
            bid = add_build(f"setup-{p['slug']}", f"Сетап {p['nickname']}", p["tagline"],
                            "pro" if p["type"] == "esports" else "creator",
                            group_by_type[p["type"]], p["nickname"], p["cover"], p["accent"], 0, p["items"])
        cur.execute("""
            INSERT INTO pro_profiles (slug, nickname, real_name, country, team_or_channel, type, game, tagline,
                                      cover_img, accent_color, settings_json, build_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (p["slug"], p["nickname"], p["real_name"], p["country"], p["team"], p["type"], p["game"],
              p["tagline"], p["cover"], p["accent"], json.dumps(p["settings"], ensure_ascii=False), bid))

    # Демо-аккаунт
    cur.execute("SELECT id FROM users WHERE username = 'demo'")
    row = cur.fetchone()
    if row:
        demo_uid = row["id"]
    else:
        cur.execute("INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'user')",
                    ("demo", "demo@righub.gg", generate_password_hash("demo1234")))
        demo_uid = cur.lastrowid
    add_build(None, "Мой основной сетап", "Кастомный сетап в гараже RigHub", "user", "user", "demo",
              None, "#a855f7", 0, seed_data.DEMO_SETUP, user_id=demo_uid, featured=0)


# --- Хелперы шаблонов ----------------------------------------------------------

PHOTOS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "img", "photos")
PHOTO_KEYS = {url: key for key, url in seed_data.PHOTOS.items()}


@app.template_filter("img")
def img_filter(url, width=800):
    """Локальная копия фото (после download_photos.py), иначе Unsplash CDN нужного размера."""
    key = PHOTO_KEYS.get((url or "").split("?")[0])
    if key and os.path.exists(os.path.join(PHOTOS_DIR, f"{key}.jpg")):
        return f"/static/img/photos/{key}.jpg"
    if url and url.startswith("https://images.unsplash.com/"):
        return f"{url.split('?')[0]}?auto=format&fit=crop&w={width}&q=75"
    return url or ""


@app.template_global()
def fallback_for(category):
    return FALLBACK_IMG.get(category, FALLBACK_IMG["pc_build"])


@app.template_filter("initials")
def initials_filter(name):
    parts = [p for p in (name or "?").replace("-", " ").split() if p]
    if len(parts) >= 2:
        return (parts[0][0] + parts[1][0]).upper()
    return (name or "?")[:2].upper()


@app.context_processor
def inject_globals():
    return {
        "current_user": session.get("username"),
        "current_user_id": session.get("user_id"),
        "GROUP_LABELS": GROUP_LABELS,
        "PEOPLE_TYPES": PEOPLE_TYPES,
        "FLAGS": FLAGS,
        "CATEGORIES": CATEGORIES,
    }


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            flash("Войдите в аккаунт или зарегистрируйтесь, чтобы открыть свой дашборд.", "warning")
            return redirect(url_for("login"))
        return f(*args, **kwargs)
    return decorated


def get_or_create_user_build(conn, user_id):
    cur = conn.cursor()
    cur.execute("SELECT * FROM builds WHERE user_id = ? ORDER BY id DESC LIMIT 1", (user_id,))
    build = cur.fetchone()
    if not build:
        cur.execute("INSERT INTO builds (user_id, title, description, tier, total_price) "
                    "VALUES (?, 'Мой сетап', 'Личный гараж девайсов', 'user', 0)", (user_id,))
        conn.commit()
        cur.execute("SELECT * FROM builds WHERE id = ?", (cur.lastrowid,))
        build = cur.fetchone()
    return build


def recalculate_build_total(conn, build_id):
    cur = conn.cursor()
    cur.execute("""
        SELECT COALESCE(SUM(p.price), 0) AS total
        FROM build_items bi
        JOIN products p ON p.id = bi.product_id
        WHERE bi.build_id = ?
    """, (build_id,))
    total = cur.fetchone()["total"]
    cur.execute("UPDATE builds SET total_price = ? WHERE id = ?", (total, build_id))
    conn.commit()
    return total


def load_products(cur, order="id ASC"):
    cur.execute(f"SELECT * FROM products ORDER BY {order}")
    out = []
    for row in cur.fetchall():
        d = dict(row)
        d["specs"] = json.loads(d["specs_json"])
        out.append(d)
    return out


def build_items(cur, build_id):
    cur.execute("""
        SELECT bi.slot_type, p.*
        FROM build_items bi JOIN products p ON p.id = bi.product_id
        WHERE bi.build_id = ?
    """, (build_id,))
    items = []
    for r in cur.fetchall():
        d = dict(r)
        d["specs"] = json.loads(d["specs_json"])
        items.append(d)
    order = {s: i for i, s in enumerate(SLOTS)}
    items.sort(key=lambda x: order.get(x["slot_type"], 99))
    return items


def load_builds(cur, where="user_id IS NULL AND is_public = 1", params=()):
    cur.execute(f"SELECT * FROM builds WHERE {where} ORDER BY id ASC", params)
    builds = []
    for b in cur.fetchall():
        bd = dict(b)
        bd["parts"] = build_items(cur, bd["id"])
        pc = next((i for i in bd["parts"] if i["slot_type"] == "pc_build"), None)
        bd["pc"] = pc
        bd["specs"] = pc["specs"] if pc else {}
        if not bd.get("cover_img") and pc:
            bd["cover_img"] = pc["image_url"]
        bd["group_label"] = GROUP_LABELS.get(bd["build_group"], "")
        builds.append(bd)
    return builds


def load_people(cur, where="1=1", params=()):
    cur.execute(f"""
        SELECT pp.*, b.total_price, b.slug AS build_slug
        FROM pro_profiles pp LEFT JOIN builds b ON b.id = pp.build_id
        WHERE {where} ORDER BY pp.id ASC
    """, params)
    people = []
    for row in cur.fetchall():
        d = dict(row)
        d["settings"] = json.loads(d["settings_json"])
        d["type_label"], d["type_icon"] = PEOPLE_TYPES.get(d["type"], ("", "bi-person"))
        d["avatar"] = person_photo(d["slug"])
        people.append(d)
    return people


def person_photo(slug):
    """Фото человека, если оно лежит в static/img/people/<slug>.jpg|png|webp."""
    for ext in ("jpg", "jpeg", "png", "webp"):
        if os.path.exists(os.path.join(PEOPLE_IMG_DIR, f"{slug}.{ext}")):
            return f"/static/img/people/{slug}.{ext}"
    return None


def part_model(name):
    return name.replace("GeForce ", "").replace("Radeon ", "").strip()


def spec_matches(spec_value, model):
    """'RTX 5070 Ti 16GB' подходит к 'RTX 5070 Ti', но не к 'RTX 5070'."""
    if not spec_value or not spec_value.startswith(model):
        return False
    rest = spec_value[len(model):]
    if rest and not rest.startswith(" "):
        return False
    return not (rest.startswith(" Ti") or rest.startswith(" Super"))


def fav_ids_for_session(cur):
    if "user_id" not in session:
        return set()
    cur.execute("SELECT product_id FROM favorites WHERE user_id = ?", (session["user_id"],))
    return {r["product_id"] for r in cur.fetchall()}


# --- Страницы ----------------------------------------------------------------------

# Категории каталога: ключ -> (название, подпись, ссылка-эндпоинт)
CATEGORIES = [
    ("pc_build", "Сборки ПК", "Готовые системники"),
    ("mouse", "Мышки", "Беспроводные и лёгкие"),
    ("keyboard", "Клавиатуры", "Rapid Trigger и TKL"),
    ("mousepad", "Коврики", "Контроль и скорость"),
    ("headset", "Наушники", "Звук для киберспорта"),
    ("hardware", "Корпусы", "Корпуса и охлаждение"),
    ("cpu", "Процессоры", "AMD и Intel"),
    ("gpu", "Видеокарты", "GeForce и Radeon"),
]
CATEGORY_TITLES = {k: t for k, t, _ in CATEGORIES}

BUDGETS = [
    ("lt2000", "До $2 000", 0, 2000),
    ("2000-3000", "$2 000 – 3 000", 2000, 3000),
    ("3000-4000", "$3 000 – 4 000", 3000, 4000),
    ("gt4000", "От $4 000", 4000, 10 ** 6),
]

# Метки для подбора сетапа: игры и характер сборки
QUIZ_TAGS = {
    "phantom-5090": ["stream", "any", "rgb", "fps"],
    "neon-aquarium": ["stream", "any", "rgb"],
    "stream-studio-x": ["stream", "any"],
    "custom-500k": ["any", "rgb", "fps"],
    "shadow-itx": ["shooter", "moba", "quiet"],
    "snow-frost": ["shooter", "any", "rgb"],
    "nordic-wood": ["moba", "any", "quiet"],
    "blue-ice": ["shooter", "fps"],
    "arctic-budget": ["shooter", "moba"],
    "lite-starter": ["shooter", "moba", "quiet"],
    "core-competitive": ["shooter", "fps"],
}
GAME_TAG = {"Counter-Strike 2": "shooter", "Valorant": "shooter", "Fortnite": "shooter",
            "Dota 2": "moba", "League of Legends": "moba"}


def ready_tiers(all_builds):
    return sorted(
        [b for b in all_builds if b["build_group"] == "tier"]
        + [b for b in all_builds if b["slug"] in ("setup-s1mple", "setup-niko")],
        key=lambda b: b["total_price"],
    )


def compute_matches(cur, user_product_ids):
    """Совпадение личного сетапа с сетапами игроков и блогеров."""
    matches = []
    for prof in load_people(cur):
        cur.execute("SELECT product_id FROM build_items WHERE build_id = ?", (prof["build_id"],))
        pro_pids = {r["product_id"] for r in cur.fetchall()}
        overlap = len(user_product_ids & pro_pids)
        pct = int(round(overlap / len(pro_pids) * 100)) if pro_pids else 0
        matches.append({
            "nickname": prof["nickname"], "slug": prof["slug"], "type": prof["type"],
            "type_label": prof["type_label"], "accent_color": prof["accent_color"],
            "avatar": prof["avatar"], "overlap": overlap, "total": len(pro_pids), "percent": pct,
        })
    matches.sort(key=lambda m: (-m["percent"], m["nickname"].lower()))
    return matches


def user_product_ids(cur, uid):
    cur.execute("SELECT id FROM builds WHERE user_id = ? ORDER BY id DESC LIMIT 1", (uid,))
    row = cur.fetchone()
    if not row:
        return set()
    cur.execute("SELECT product_id FROM build_items WHERE build_id = ?", (row["id"],))
    return {r["product_id"] for r in cur.fetchall()}


@app.route("/")
def index():
    conn = get_db()
    cur = conn.cursor()

    all_builds = load_builds(cur)
    banners = [b for b in all_builds if b["is_banner"]]
    popular = sorted([b for b in all_builds if b["build_group"] == "showcase"],
                     key=lambda b: -(b["pc"]["picks_count"] if b["pc"] else 0))[:4]
    people = load_people(cur)
    featured_people = ([p for p in people if p["type"] == "esports"][:2]
                       + [p for p in people if p["type"] == "streamer"][:1]
                       + [p for p in people if p["type"] == "youtube"][:1])
    all_products = load_products(cur)

    cat_cover, cat_count = {}, {}
    for p in all_products:
        cat_cover.setdefault(p["category"], p["image_url"])
        cat_count[p["category"]] = cat_count.get(p["category"], 0) + 1

    budget_count = {key: sum(1 for b in all_builds if lo <= b["total_price"] < hi)
                    for key, _, lo, hi in BUDGETS}

    top_match = None
    if "user_id" in session:
        ids = user_product_ids(cur, session["user_id"])
        if ids:
            top_match = compute_matches(cur, ids)[0]
    conn.close()

    return render_template(
        "index.html",
        banners=banners,
        popular=popular,
        people=featured_people,
        people_total=len(people),
        cat_cover=cat_cover,
        cat_count=cat_count,
        budgets=BUDGETS,
        budget_count=budget_count,
        builds_count=len(all_builds),
        products_count=len(all_products),
        brands=sorted({p["brand"] for p in all_products}),
        top_match=top_match,
        example_person=next((p for p in people if p["slug"] == "donk"), people[0]),
    )


@app.route("/catalog")
@app.route("/catalog/<cat>")
def catalog(cat=None):
    if cat in PARTS:
        return redirect(url_for("parts_page", kind=cat))
    if cat and cat not in CATEGORY_TITLES:
        abort(404)
    conn = get_db()
    cur = conn.cursor()
    products = [p for p in load_products(cur) if p["category"] not in PARTS]
    fav_ids = fav_ids_for_session(cur)
    conn.close()
    counts = {}
    for p in products:
        counts[p["category"]] = counts.get(p["category"], 0) + 1
    if cat:
        products = [p for p in products if p["category"] == cat]
    brands = sorted({p["brand"] for p in products})
    return render_template("catalog.html", products=products, cat=cat, brands=brands,
                           counts=counts, fav_ids=fav_ids,
                           title=CATEGORY_TITLES.get(cat, "Весь каталог"))


@app.route("/builds")
def builds_page():
    conn = get_db()
    cur = conn.cursor()
    builds = load_builds(cur)
    people_by_build = {p["build_id"]: p for p in load_people(cur)}
    conn.close()
    for b in builds:
        b["person"] = people_by_build.get(b["id"])
    groups = [(k, v, sum(1 for b in builds if b["build_group"] == k)) for k, v in GROUP_LABELS.items()]
    return render_template("builds.html", builds=builds, groups=groups, budgets=BUDGETS,
                           ready_builds=ready_tiers(builds),
                           active_group=request.args.get("group", "all"),
                           active_budget=request.args.get("budget", "all"))


@app.route("/build/<slug>")
def build_detail(slug):
    conn = get_db()
    cur = conn.cursor()
    found = load_builds(cur, "slug = ? AND is_public = 1", (slug,))
    if not found:
        conn.close()
        abort(404)
    build = found[0]
    person = load_people(cur, "pp.build_id = ?", (build["id"],))
    similar = [b for b in load_builds(cur)
               if b["id"] != build["id"] and b["build_group"] == build["build_group"]][:3]
    conn.close()
    return render_template("build_detail.html", build=build, items=build["parts"],
                           person=person[0] if person else None, similar=similar)


@app.route("/cpu", defaults={"kind": "cpu"})
@app.route("/gpu", defaults={"kind": "gpu"})
def parts_page(kind):
    conf = PARTS[kind]
    conn = get_db()
    cur = conn.cursor()
    parts = load_products(cur, "price DESC")
    parts = [p for p in parts if p["category"] == kind]
    builds = load_builds(cur)
    fav_ids = fav_ids_for_session(cur)
    conn.close()

    for p in parts:
        model = part_model(p["name"])
        p["builds"] = [b for b in builds if spec_matches(b["specs"].get(conf["spec_key"], ""), model)]
    brands = sorted({p["brand"] for p in parts})
    return render_template("parts.html", kind=kind, conf=conf, parts=parts, brands=brands,
                           fav_ids=fav_ids, other_kind="gpu" if kind == "cpu" else "cpu")


@app.route("/pros")
def pros_page():
    conn = get_db()
    cur = conn.cursor()
    people = load_people(cur)
    conn.close()
    counts = {t: sum(1 for p in people if p["type"] == t) for t in PEOPLE_TYPES}
    return render_template("pros.html", people=people, counts=counts,
                           active_type=request.args.get("type", "all"))


@app.route("/pro/<slug>")
def pro_detail(slug):
    conn = get_db()
    cur = conn.cursor()
    found = load_people(cur, "pp.slug = ?", (slug,))
    if not found:
        conn.close()
        flash("Профиль не найден.", "danger")
        return redirect(url_for("pros_page"))
    profile = found[0]
    cur.execute("SELECT * FROM builds WHERE id = ?", (profile["build_id"],))
    build = dict(cur.fetchone())
    items = build_items(cur, build["id"])
    others = [p for p in load_people(cur, "pp.type = ? AND pp.slug != ?", (profile["type"], slug))][:4]
    conn.close()
    return render_template("pro_detail.html", profile=profile, build=build, items=items, others=others)


@app.route("/dashboard")
@login_required
def dashboard():
    conn = get_db()
    cur = conn.cursor()
    uid = session["user_id"]

    user_build = dict(get_or_create_user_build(conn, uid))

    equipped = {}
    owned_ids = set()
    for d in build_items(cur, user_build["id"]):
        equipped[d["slot_type"]] = d
        owned_ids.add(d["id"])

    all_products = load_products(cur, "price ASC")
    products_by_slot = {s: [p for p in all_products if p["category"] == s] for s in SLOTS}

    pro_matches = compute_matches(cur, owned_ids)[:8]

    cur.execute("""
        SELECT p.* FROM favorites f
        JOIN products p ON p.id = f.product_id
        WHERE f.user_id = ?
    """, (uid,))
    favorites = [dict(r) for r in cur.fetchall()]

    slot_labels = {
        "pc_build": "Системный блок",
        "mouse": "Мышь",
        "keyboard": "Клавиатура",
        "mousepad": "Коврик",
        "headset": "Наушники",
    }
    chart_labels = list(slot_labels.values())
    chart_values = [equipped[k]["price"] if k in equipped else 0 for k in slot_labels]

    conn.close()
    return render_template(
        "dashboard.html",
        user_build=user_build,
        equipped=equipped,
        products_by_slot=products_by_slot,
        pro_matches=pro_matches,
        favorites=favorites,
        chart_labels=json.dumps(chart_labels, ensure_ascii=False),
        chart_values=json.dumps(chart_values),
    )


@app.route("/clone/<int:build_id>", methods=["POST"])
@login_required
def clone_build(build_id):
    conn = get_db()
    cur = conn.cursor()
    uid = session["user_id"]

    cur.execute("SELECT * FROM builds WHERE id = ?", (build_id,))
    source = cur.fetchone()
    if not source:
        conn.close()
        flash("Сборка не найдена.", "danger")
        return redirect(url_for("index"))

    user_build = get_or_create_user_build(conn, uid)
    cur.execute("DELETE FROM build_items WHERE build_id = ?", (user_build["id"],))

    cur.execute("SELECT product_id, slot_type FROM build_items WHERE build_id = ?", (build_id,))
    for row in cur.fetchall():
        cur.execute("INSERT INTO build_items (build_id, product_id, slot_type) VALUES (?, ?, ?)",
                    (user_build["id"], row["product_id"], row["slot_type"]))

    cur.execute("UPDATE builds SET title = ? WHERE id = ?", (f"Клон: {source['title']}", user_build["id"]))
    recalculate_build_total(conn, user_build["id"])
    conn.close()

    flash(f"Сборка «{source['title']}» успешно скопирована в ваш гараж!", "success")
    return redirect(url_for("dashboard"))


@app.route("/api/setup/equip", methods=["POST"])
def api_setup_equip():
    if "user_id" not in session:
        return jsonify({"ok": False, "auth_required": True, "message": "Войдите в аккаунт, чтобы собирать сетап"}), 401

    data = request.get_json(silent=True) or {}
    product_id = data.get("product_id")
    if not product_id:
        return jsonify({"ok": False, "message": "Не указан товар"}), 400

    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM products WHERE id = ?", (product_id,))
    product = cur.fetchone()
    if not product:
        conn.close()
        return jsonify({"ok": False, "message": "Товар не найден"}), 404

    if product["category"] in PARTS:
        conn.close()
        return jsonify({"ok": False, "message": "Процессоры и видеокарты входят в сборку ПК: выберите готовую сборку с ними."}), 400

    slot = product["category"] if product["category"] in SLOTS else "pc_build"
    user_build = get_or_create_user_build(conn, session["user_id"])

    cur.execute("DELETE FROM build_items WHERE build_id = ? AND slot_type = ?", (user_build["id"], slot))
    cur.execute("INSERT INTO build_items (build_id, product_id, slot_type) VALUES (?, ?, ?)",
                (user_build["id"], product["id"], slot))
    cur.execute("UPDATE products SET picks_count = picks_count + 1 WHERE id = ?", (product["id"],))
    total = recalculate_build_total(conn, user_build["id"])
    conn.close()

    return jsonify({
        "ok": True,
        "message": f"«{product['name']}» добавлен в ваш сетап!",
        "total_price": total
    })


@app.route("/api/setup/remove", methods=["POST"])
def api_setup_remove():
    if "user_id" not in session:
        return jsonify({"ok": False}), 401
    data = request.get_json(silent=True) or {}
    slot = data.get("slot")
    conn = get_db()
    user_build = get_or_create_user_build(conn, session["user_id"])
    conn.execute("DELETE FROM build_items WHERE build_id = ? AND slot_type = ?", (user_build["id"], slot))
    total = recalculate_build_total(conn, user_build["id"])
    conn.close()
    return jsonify({"ok": True, "total_price": total})


@app.route("/api/favorite/<int:product_id>", methods=["POST"])
def api_toggle_favorite(product_id):
    if "user_id" not in session:
        return jsonify({"ok": False, "auth_required": True}), 401

    conn = get_db()
    cur = conn.cursor()
    uid = session["user_id"]
    cur.execute("SELECT id FROM favorites WHERE user_id = ? AND product_id = ?", (uid, product_id))
    existing = cur.fetchone()
    if existing:
        cur.execute("DELETE FROM favorites WHERE id = ?", (existing["id"],))
        liked = False
    else:
        cur.execute("INSERT INTO favorites (user_id, product_id) VALUES (?, ?)", (uid, product_id))
        liked = True
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "liked": liked})


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        username = request.form.get("username", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if len(username) < 3 or len(password) < 6 or "@" not in email:
            flash("Заполните все поля корректно (пароль от 4 символов).", "danger")
            return render_template("register.html")

        conn = get_db()
        cur = conn.cursor()
        try:
            cur.execute(
                "INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)",
                (username, email, generate_password_hash(password))
            )
            uid = cur.lastrowid
            conn.commit()
            get_or_create_user_build(conn, uid)
            session["user_id"] = uid
            session["username"] = username
            conn.close()
            flash(f"Добро пожаловать в RigHub, {username}!", "success")
            return redirect(url_for("dashboard"))
        except sqlite3.IntegrityError:
            conn.close()
            flash("Пользователь с таким ником или email уже существует.", "danger")

    return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        login_input = request.form.get("login_input", "").strip()
        password = request.form.get("password", "")

        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT * FROM users WHERE username = ? OR email = ?", (login_input, login_input.lower()))
        user = cur.fetchone()
        conn.close()

        if user and check_password_hash(user["password_hash"], password):
            session["user_id"] = user["id"]
            session["username"] = user["username"]
            flash(f"С возвращением, {user['username']}!", "success")
            return redirect(url_for("dashboard"))
        else:
            flash("Неверный логин/email или пароль.", "danger")

    return render_template("login.html")


@app.route("/logout")
def logout():
    session.clear()
    flash("Вы вышли из аккаунта.", "info")
    return redirect(url_for("index"))


@app.errorhandler(404)
def not_found(e):
    return render_template("404.html"), 404


init_db()

if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
