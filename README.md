# منفذ السلامة — Car Wash Inventory

نظام إدارة مخزون مغسلة السيارات: مركبات، قطع غيار، عمليات بشروط موافقات
متعددة المستويات، محادثات، ملاحظات، وتقارير — تطبيق Expo (Web/Android/iOS)
مع خادم tRPC + SQLite عبر عميل libSQL.

## المتطلبات

- Node.js 22+
- pnpm 9 (`corepack enable`)
- لا حاجة إلى خادم قاعدة بيانات؛ تُنشأ SQLite محلياً في `data.db`

## البدء السريع

```bash
pnpm install
cp .env.example .env    # ثم عبّئ القيم (JWT_SECRET, DATABASE_URL, ...)
pnpm dev                # خادم API (3000) + Metro/Expo (8081) معاً
```

الخادم **يرفض الإقلاع** إذا كان `JWT_SECRET` أو `DATABASE_URL` مفقوداً —
انسخ `.env.example` وعبّئه أولاً. بعد تثبيت الاعتماديات، شغّل `pnpm db:push`
لإنشاء الجداول في قاعدة SQLite المحلية (المتغير `data.db` مستثنى من Git).

## الأوامر

| الأمر                               | الوظيفة                               |
| ----------------------------------- | ------------------------------------- |
| `pnpm dev`                          | تشغيل التطوير (خادم + واجهة)          |
| `pnpm check`                        | فحص TypeScript                        |
| `pnpm lint`                         | ESLint                                |
| `pnpm format` / `pnpm format:check` | تنسيق Prettier / فحصه                 |
| `pnpm test`                         | اختبارات Vitest                       |
| `pnpm test:coverage`                | الاختبارات مع تغطية الكود             |
| `pnpm build` + `pnpm start`         | بناء الخادم (dist/index.mjs) وتشغيله  |
| `pnpm db:push`                      | توليد وتطبيق migrations (drizzle-kit) |
| `pnpm android` / `pnpm ios`         | تشغيل التطبيق على جهاز/محاكي          |

## البنية

```
app/                 شاشات Expo Router
  (tabs)/            شريط التبويبات (محمي بـ RouteGuard)
components/          مكونات مشتركة
hooks/               خطافات React (use-auth ...)
lib/                 عميل tRPC، المصادقة، خدمات المزامنة/التقارير
server/              خادم Express + tRPC
  routers.ts         كل إجراءات API (protectedProcedure افتراضياً)
  db.ts              استعلامات Drizzle
  _core/             المصادقة (JWT/CORS/OAuth) والإعدادات
drizzle/             schema + migrations (SQLite/libSQL)
shared/              أنواع وثوابت مشتركة بين الطرفين
__tests__/           اختبارات Vitest (حقيقية — لا اختبارات placeholder)
docs/                توثيق مرجعي قديم وتقارير
```

## المصادقة والصلاحيات

- الجلسات: JWT موقّع بـ `JWT_SECRET` في كوكي `app_session_id` (أو Bearer).
- الإجراءات المحمية ترفض غير المصادق (`UNAUTHORIZED`).
- إدارة السجلات والموافقات تتطلب دور `admin` (`FORBIDDEN`).
- الموافقة النهائية تُحدّث حالة العملية وتخصم/يُضاف المخزون **مرة واحدة فقط**
  (انتقال ذرّي يمنع التطبيق المزدوج).
- CORS بقائمة سماح صارمة (`server/_core/cors.ts`) — لا يُعكس أي origin.

## الاختبارات والCI

- `pnpm test` — اختبارات وحدة حقيقية: تفويض الراوتر، جلسات JWT، قائمة CORS.
- GitHub Actions: فحص TypeScript + lint + تنسيق + اختبارات بالتغطية،
  بناء الخادم، رفع تغطية إلى Codecov.

## التوثيق

- [`docs/`](docs/) — أدلة الإعداد، سيناريوهات الاختبار، تقارير الأداء
  والاختبارات القديمة (مرجعية).
- [`design.md`](design.md) — قرارات التصميم.
- [`todo.md`](todo.md) — قائمة المهام.
