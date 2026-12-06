"""
Собирает статичную версию сайта для Cloudflare Pages в папку `dist/`.

Запуск:  python build_static.py
Потом папку dist перетаскиваешь в Cloudflare Pages (Upload assets).

Что работает: все страницы, фото, фильтры, поиск, анимации, гараж,
«В сетап» и избранное. Регистрация и вход работают на Cloudflare: их обслуживает
functions/api/[[path]].js (Pages Functions) с базой D1 (см. README). Без него гараж хранится в браузере.
"""
import json
import os
import re
import shutil
import sqlite3

from flask import render_template, render_template_string

import app as A

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "dist")

GARAGE_PAGE = """{% extends "base.html" %}{% block title %}Мой гараж — RigHub{% endblock %}{% block content %}
<div class="container mt-4" id="garage-root">
  <noscript><p class="text-secondary">Для гаража нужен включённый JavaScript.</p></noscript>
</div>{% endblock %}"""

SCRIPTS = """
<script src="/static/js/garage-data.js"></script>
<script src="/static/js/garage.js"></script>
"""

ACCOUNT_PREFIXES = ("/dashboard", "/logout", "/clone/")


def out_path(url_path):
    """/builds -> dist/builds/index.html, / -> dist/index.html"""
    p = url_path.strip("/")
    return os.path.join(OUT, p, "index.html") if p else os.path.join(OUT, "index.html")


def fix_links(html):
    def repl(m):
        attr, url = m.group(1), m.group(2)
        if url.startswith(ACCOUNT_PREFIXES):
            return f'{attr}="/garage/"'
        # /builds?group=x -> /builds/?group=x (Cloudflare отдаёт папки со слэшем)
        if url.startswith("/") and not url.startswith("/static/") and url != "/":
            path, sep, rest = url.partition("?")
            path, hsep, frag = path.partition("#")
            if not path.endswith("/"):
                path += "/"
            url = path + (hsep + frag if hsep else "") + (sep + rest if sep else "")
        return f'{attr}="{url}"'
    html = re.sub(r'(href|action)="(/[^"]*)"', repl, html)
    # garage.js должен стоять до main.js, чтобы перехватывать кнопки первым
    return html.replace('<script src="/static/js/main.js"></script>', SCRIPTS + '<script src="/static/js/main.js"></script>')


def write_garage_data():
    """Каталог и сетапы игроков для гаража в браузере."""
    conn = A.get_db()
    cur = conn.cursor()
    products = []
    for p in A.load_products(cur):
        products.append({
            "id": p["id"], "name": p["name"], "brand": p["brand"], "category": p["category"],
            "price": p["price"], "img": A.img_filter(p["image_url"], 300),
            "fallback": A.fallback_for(p["category"]),
        })
    people = []
    for pr in A.load_people(cur):
        cur.execute("SELECT product_id FROM build_items WHERE build_id = ?", (pr["build_id"],))
        people.append({
            "slug": pr["slug"], "nickname": pr["nickname"], "accent": pr["accent_color"],
            "avatar": pr["avatar"], "initials": A.initials_filter(pr["nickname"]),
            "ids": [r["product_id"] for r in cur.fetchall()],
        })
    builds = {}
    for b in A.load_builds(cur):
        builds[b["id"]] = {"title": b["title"], "ids": [i["id"] for i in b["parts"]]}
    conn.close()
    data = json.dumps({"products": products, "people": people, "builds": builds}, ensure_ascii=False)
    with open(os.path.join(OUT, "static", "js", "garage-data.js"), "w", encoding="utf-8") as f:
        f.write("window.RIGHUB_DATA = " + data + ";\n")


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    shutil.copytree(os.path.join(ROOT, "static"), os.path.join(OUT, "static"))

    db = sqlite3.connect(A.DB_PATH)
    urls = ["/", "/catalog", "/builds", "/pros", "/cpu", "/gpu", "/login", "/register"]
    urls += [f"/catalog/{k}" for k, _, _ in A.CATEGORIES if k not in A.PARTS]
    urls += [f"/build/{r[0]}" for r in db.execute("SELECT slug FROM builds WHERE user_id IS NULL")]
    urls += [f"/pro/{r[0]}" for r in db.execute("SELECT slug FROM pro_profiles")]
    db.close()

    client = A.app.test_client()
    for url in urls:
        r = client.get(url)
        if r.status_code != 200:
            raise SystemExit(f"Ошибка {r.status_code} на {url}")
        path = out_path(url)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(fix_links(r.get_data(as_text=True)))

    with A.app.test_request_context("/garage"):
        html = render_template_string(GARAGE_PAGE)
    os.makedirs(os.path.join(OUT, "garage"))
    with open(os.path.join(OUT, "garage", "index.html"), "w", encoding="utf-8") as f:
        f.write(fix_links(html))

    write_garage_data()

    with A.app.test_request_context("/404"):
        html = render_template("404.html")
    with open(os.path.join(OUT, "404.html"), "w", encoding="utf-8") as f:
        f.write(fix_links(html))

    count = sum(len(files) for _, _, files in os.walk(OUT))
    print(f"Готово: {len(urls) + 2} страниц, {count} файлов в папке dist")
    print("Страницы собраны в dist. Cloudflare выложит их вместе с регистрацией.")


if __name__ == "__main__":
    main()
