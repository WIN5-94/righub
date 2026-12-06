"""
Скачивает все фото сайта в static/img/photos/, чтобы они работали без интернета.
Запуск: python download_photos.py   (нужен интернет, один раз)
"""
import os
import urllib.request

import seed_data

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static", "img", "photos")
os.makedirs(DIR, exist_ok=True)

ok = fail = 0
for key, url in seed_data.PHOTOS.items():
    path = os.path.join(DIR, f"{key}.jpg")
    if os.path.exists(path) and os.path.getsize(path) > 0:
        ok += 1
        continue
    try:
        req = urllib.request.Request(f"{url}?auto=format&fit=crop&w=1400&q=75&fm=jpg",
                                     headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as r, open(path, "wb") as f:
            f.write(r.read())
        ok += 1
        print("✓", key)
    except Exception as e:
        fail += 1
        print("✗", key, "-", e)

print(f"\nГотово: {ok} фото в static/img/photos, ошибок: {fail}")
