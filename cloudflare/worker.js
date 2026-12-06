// Точка входа для Cloudflare Workers.
// Страницы сайта отдаются из папки dist (собирает build_static.py),
// а адреса /api/* (регистрация, вход, гараж) обрабатывает тот же код,
// что и в Pages-версии: functions/api/[[path]].js.
import { onRequest } from "../functions/api/[[path]].js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return onRequest({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  },
};
