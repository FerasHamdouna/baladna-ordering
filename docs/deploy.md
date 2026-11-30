# نشر بلدنا (إنتاج)

الويب على **Vercel**، الـ API على **Render** (free، Frankfurt)، القاعدة على **Neon** (Frankfurt)، الصور والإيصالات على **Cloudinary**.
كل الحسابات والمفاتيح إنت بتعملها وبتلصقها بنفسك، وما في ولا سر بينحط بالـ repo.

## 1. Neon (القاعدة)
1. اعمل project جديد، Region: **Frankfurt (eu-central-1)**، Postgres 17.
2. انسخ الـ connection string **المباشر** (مش pooled)، وتأكد إن آخره `?sslmode=require`.

## 2. Cloudinary (الصور والإيصالات)
1. اعمل حساب مجاني.
2. من Dashboard انسخ **API environment variable**، شكله `cloudinary://<key>:<secret>@<cloud>`.

## 3. Render (الـ API)
1. New → **Blueprint** → اختار الـ repo. رح يقرأ `render.yaml` لحاله.
2. عبّي القيم المطلوبة:
   - `DATABASE_URL` = رابط Neon
   - `CLOUDINARY_URL` = رابط Cloudinary
   - `CORS_ORIGIN` = رابط Vercel (بتعبّيه بعد الخطوة 4، مثلاً `https://baladna.vercel.app`)
3. `RECEIPT_URL_SECRET` و `STAFF_SESSION_SECRET` بيتولّدوا لحالهم.
4. أول ما يشتغل بيطبّق الـ migrations لحاله. جرّب `https://<api>.onrender.com/health`.

## 4. Vercel (الويب)
1. Add New Project → نفس الـ repo → **Root Directory: `apps/web`**.
2. Environment Variable: `NEXT_PUBLIC_API_URL` = رابط Render (بدون `/` بالآخر).
3. Deploy، وبعدين ارجع لـ Render وحط رابط Vercel بـ `CORS_ORIGIN`.

## 5. البيانات الأولى (مرة وحدة، من جهازك)
بملف `apps/api/.env` مؤقتاً حط `DATABASE_URL` تبع Neon (أو مرّره بالـ terminal)، وبعدين:

```powershell
npm run db:migrate -w @baladna/api
```
```powershell
npm run db:seed -w @baladna/api
```
```powershell
npm run staff:create-admin -w @baladna/api
```

- `staff:create-admin` بيعمل حساب المالك برمز سري إلك لحالك.
- **ممنوع** `db:seed:staff` أو `db:seed:demo` على Neon: هدول رموز تطوير مكشوفة (1111/2222/9999) وبيانات وهمية.
- رجّع `DATABASE_URL` المحلي بعدها.

## 6. منع Render من النوم
Render المجاني بينام بعد 15 دقيقة بدون زيارات. اعمل حساب على **cron-job.org** (أو UptimeRobot) يعمل GET على `https://<api>.onrender.com/health` كل 10 دقايق.

## 7. فحص من الجوال
- طلب من المنيو بيوصل للكاشير والمطبخ لايف.
- رفع إيصال الدفع بيظهر عند الكاشير.
- صورة صنف من الأدمن بتضل موجودة بعد Manual Deploy → Restart على Render.
