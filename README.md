# RigHub — Gaming PC Builds Marketplace & Esports Setup Hub

Веб-приложение на **Python (Flask) + SQLite + Bootstrap 5 + Chart.js** с темным футуристичным дизайном, витриной сборок, каталогом девайсов, сетапами киберспортсменов, стримеров и ютуберов, регистрацией и интерактивным **Dashboard (Setup Garage)**.

## Фото без интернета

Один раз выполните `python download_photos.py`: все фото скачаются в `static/img/photos/`, и сайт будет брать их оттуда.

## Быстрый запуск

1. Откройте папку `righub` в терминале (или в VS Code).
2. Установите зависимости:
   ```bash
   pip install -r requirements.txt
   ```
3. Запустите сервер:
   ```bash
   python app.py
   ```
4. Откройте в браузере: `http://127.0.0.1:5000`

### Демо-аккаунт для быстрого входа
- **Логин / Email:** `demo` (или `demo@righub.gg`)
- **Пароль:** `demo1234`

*(База данных `righub.db` создается и наполняется реальными сборками и девайсами автоматически при первом запуске).*

## Что нового (v2)

- **Реальные фото** вместо SVG-заглушек: бесплатные снимки с [Unsplash](https://unsplash.com/license) грузятся с их CDN. Без интернета автоматически подставляются старые SVG из `static/img`.
- **Баннеры**: 7 сборок в слайдере (RTX 5090, стрим-студия, ITX, белая, деревянная и др.).
- **Страница «Сборки»** (`/builds`): все готовые сетапы, фильтр по типу, сортировка по цене, страница каждой сборки (`/build/<slug>`).
- **Страница «Игроки и блогеры»** (`/pros`): 15 профилей — киберспорт (s1mple, NiKo, donk, m0NESY, ZywOo, Yatoro, Faker), стримеры (shroud, TenZ, Ninja, Buster, evelone), YouTube (Linus Tech Tips, JayzTwoCents, Дымоход).
- Новые девайсы: Viper V3 Pro, Pulsar ZywOo, Wooting 80HE, Apex Pro TKL Gen 3, HyperX Cloud II и 6 новых ПК.

### Как поменять данные и фото
Все товары, сборки и люди лежат в `seed_data.py`. Фото — словарь `PHOTOS` (можно указать и локальный путь, например `/static/img/my_pc.jpg`).
После правок увеличьте `SCHEMA_VERSION` в `app.py` — база пересоздастся при запуске (аккаунты сохраняются, личные сетапы сбрасываются).

Настройки игроков взяты из открытых источников (prosettings.net, bo3.gg, Dexerto) на декабрь 2026 и могут меняться. Фото людей на сайте специально не используются — у профилей аватар-монограмма и фото сетапа.

## v3

- Вкладки **Процессоры** (`/cpu`) и **Видеокарты** (`/gpu`): 9 CPU (AMD Ryzen 9000, Intel Core Ultra / 14-го поколения) и 10 GPU (RTX 50/40, Radeon RX 9070). Фильтр по бренду, сортировка, таблица сравнения, у каждой модели видно, в каких сборках она стоит.
- **Фото людей**: положите файл в `static/img/people/<slug>.jpg` (список имён в `static/img/people/README.txt`). Сайт подхватит его вместо инициалов.

## Публикация: GitHub + Cloudflare Pages (с регистрацией)

Сайт на Cloudflare Pages состоит из трёх частей:
- **страницы**: статичные файлы из папки `dist`, их собирает `build_static.py`;
- **серверная часть (Pages Functions)**: `functions/api/[[path]].js` отвечает на адреса
  `/api/register`, `/api/login`, `/api/logout`, `/api/me`, `/api/garage`;
- **база D1** (SQL-база Cloudflare) с таблицами `users` и `sessions` из `cloudflare/schema.sql`.

Пароли хранятся как хеш PBKDF2-SHA256 с солью, вход держится на cookie-сессии (HttpOnly, Secure).

### 1. GitHub
Создай пустой репозиторий на github.com (без README, .gitignore и license), затем в папке проекта:
```
git init
git add -A
git commit -m "RigHub"
git branch -M main
git remote add origin https://github.com/ЛОГИН/righub.git
git push -u origin main
```

### 2. База D1
1. Cloudflare → **Storage & Databases** → **D1 SQL Database** → **Create**, имя `righub-db`.
2. В базе открой **Console**, вставь весь текст из `cloudflare/schema.sql` и нажми **Execute**.

### 3. Cloudflare Workers (основной вариант)
1. Открой базу `righub-db` и скопируй **Database ID**. Вставь его в `wrangler.jsonc`
   вместо `ВСТАВЬ_СЮДА_DATABASE_ID` (кавычки оставь) и сделай `git push`.
2. **Workers & Pages** → **Create application** → **From Git repository** → репозиторий `righub`
   (или открой уже созданный проект `righub` → **Settings** → **Build**):
   - Build command: `pip install -r requirements.txt && python build_static.py`
   - Deploy command: `npx wrangler deploy`
3. Проект → **Settings** → **Domains & Routes** → включи **workers.dev**.

### Вариант: Cloudflare Pages
Если в аккаунте доступно создание проекта Pages, код тоже подойдёт: `functions/api/[[path]].js`.
Build command тот же, Build output directory: `dist`, а базу подключить в
**Settings** → **Bindings** → **D1 database** с именем `DB`.

Демо-аккаунт: `demo` / `demo1234`. Зарегистрированных пользователей видно в D1 → righub-db → Tables → users.

### Обновление сайта
```
git add -A
git commit -m "что поменял"
git push
```
Cloudflare пересоберёт сайт сам.

Локально, через `python app.py`, сайт работает как раньше, со своей базой `righub.db`.
