# Zouma Desktop

نسخة الديسكتوب (Electron). بتشتغل من غير نت على قاعدة بيانات SQLite على الجهاز، وبتتزامن مع نفس Firestore بتاع الموقع.

## النشر والتحديث التلقائي

أي تعديل جوه `desktop/` يوصل لفرع `main` بيشغّل `.github/workflows/desktop-release.yml`:
اختبارات، بعدها ملف تثبيت جديد في GitHub Releases. البرنامج بيشوف التحديث عند الفتح وكل ساعة، وينزّله لوحده.

رقم النسخة بيتحسب لوحده (`0.2.<رقم التشغيل>`)، فمفيش حاجة تتغير بالإيد في `package.json`.

`appId` في `package.json` لازم يفضل زي ما هو، وإلا التحديث هيتثبت كبرنامج تاني جنب القديم.

## التشغيل للتطوير

```
npm install
npm test
npm run build
```

`npm run electron` بيفتح البرنامج على `http://localhost:3000` (شغّل `npm start` الأول). ده بيتصل بـ Firestore الحقيقي.
