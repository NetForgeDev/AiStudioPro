<div align="center">
  <img src="icons/logo.svg" alt="AiStudioPro Logo" width="88" height="88" />
  <h1>AiStudioPro</h1>
  <p dir="rtl"><strong>یک اکستنشن کروم (Manifest V3) برای ارتقای Google AI Studio با فونت فارسی دلخواه، راست‌چین هوشمند، ترمیم باگ‌های Markdown و رفع لگ چت‌های طولانی.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/License-All%20Rights%20Reserved-E53935?style=flat-square" alt="All Rights Reserved" />
    <a href="https://github.com/NetForgeDev/AiStudioPro/releases/latest">
      <img src="https://img.shields.io/badge/Download-Latest%20Release-8AB4F8?style=flat-square" alt="Latest Release" />
    </a>
  </p>

  <p><a href="README.md">English</a> · <strong>فارسی (Persian)</strong></p>
</div>

---

<div dir="rtl">

## ✨ قابلیت‌های کلیدی

### 🌐 رابط کاربری دوزبانه و تایپوگرافی هدفمند فارسی
* **رابط کاربری دوزبانه (`EN` / `FA`):** به‌صورت پیش‌فرض انگلیسی است و با یک کلیک در پاپ‌آپ یا مودال تنظیمات به فارسی (`RTL`) با فونت خوانا تغییر می‌کند.
* **انتخاب فونت از سیستم و آپلود فایل فونت:** امکان انتخاب هر فونت نصب‌شده روی سیستم (مثل `Vazirmatn`، `IRANSans`، `Dana`) یا آپلود مستقیم فایل `.woff2` / `.ttf` / `.otf`.
* **اعمال دقیق و محدود:** فونت فقط روی متن پیام‌ها، کادر نوشتن و ویرایش پیام، تایتل بالای چت (`h1.mode-title`)، صفحه `History` و منوی شناور `RECENT` اعمال می‌شود.
* **حفظ کامل کدها و آیکون‌ها:** هرگز روی باکس‌های کد Markdown، کدهای درون‌خطی، آیکون‌های Material/Google Symbols و ایموجی‌ها اعمال نمی‌شود و به‌صورت اختیاری فونت لاتین را `Google Sans / Inter` نگه می‌دارد.

### ↔️ راست‌چین هوشمند فارسی (Smart BiDi)
* **تشخیص بر اساس نسبت حروف:** جملات فارسی حتی اگر با کلمه انگلیسی (مثل `API` یا `Google`) شروع شوند همچنان راست‌چین می‌مانند.
* **بدون دست‌کاری متون انگلیسی:** متون انگلیسی و سایر زبان‌های چپ‌به‌راست کاملاً دست‌نخورده باقی می‌مانند.
* **جداسازی کدهای درون‌خطی:** کدهای `inline` وسط جملات فارسی را ایزوله می‌کند تا ترتیب کلمات و علائم به هم نریزد.

### 🧩 ترمیم خودکار Markdown
* **رندر Markdownهای طولانی خام:** وقتی AI Studio در پاسخ‌های بسیار طولانی رندر Markdown را متوقف می‌کند، متن خام به‌صورت خودکار زیبا رندر می‌شود.
* **اصلاح باکس‌های کد تودرتو (`README.md`):** با تراز کردن بکتیک‌های تودرتو، از تکه‌تکه شدن باکس‌های کپی جلوگیری می‌کند (همراه با دکمه دستی `Unify Block` در صورت نیاز).

### ⚡ بهینه‌سازی سرعت چت‌های طولانی و ناوبری
* **کادر تایپ و ویرایش بدون لگ:** باکس نوشتن پرامپت و کادر ویرایش پیام‌ها به‌صورت یکپارچه و بدون تغییر UI با ورودی ایزوله از Angular جایگزین می‌شوند تا هیچ تاخیری هنگام تایپ حس نشود.
* **قطع شمارش لحظه‌ای توکن هنگام تایپ:** درخواست‌های شبکه‌ای `CountTokens` حین تایپ مسدود می‌شوند و فقط یک‌بار پس از ارسال و یک‌بار پس از پایان پاسخ AI به‌روزرسانی می‌شوند (عالی برای اینترنت ضعیف).
* **استریم سبک کد و خواباندن پیام‌های خارج از دید:** کاهش مصرف CPU حین تولید کد و آزادسازی حافظه Layout/Paint پیام‌های دور از کادر دید بدون پرش اسکرول.
* **حالت کاهش مصرف گرافیک (GPU Saver):** قطع انیمیشن‌های بی‌نهایت درخشش/شیمر، حذف `backdrop-filter`های سنگین و جلوگیری از لایه‌سازی اضافی کارت گرافیک برای کاهش شدید مصرف GPU در حالت بیکار و فعال.
* **بسته‌شدن و کوتاه‌سازی خودکار (`Show more`):** بستن بومی باکس‌های کد طولانی (`expand_less`) یا کوتاه‌سازی با دکمه `Show more` (آخرین پاسخ AI هرگز کوتاه نمی‌شود).
* **نوار کنترل بالای صفحه و دکمه‌های روی پیام:** دکمه `Pro`، تاگل سریع `⚡`، پرش بالا/پایین کل چت، دکمه‌های جمع/باز کردن دسته‌ای کد و پیام‌ها و دکمه‌های ناوبری روی هر پیام و باکس کد.
* **بررسی هوشمند آپدیت:** بررسی دوره‌ای نسخه‌های جدید گیت‌هاب (کش ۱۲ ساعته + `ETag`) با نشانگر غیرمزاحم `Pro ↑` و بخش `About`.

---

## 📦 روش نصب

### روش ۱: نصب از صفحه Releases گیت‌هاب (پیشنهادی)
1. آخرین فایل `.zip` را از صفحه [**Releases**](https://github.com/NetForgeDev/AiStudioPro/releases/latest) دانلود و Extract کنید.
2. در مرورگر Google Chrome آدرس `chrome://extensions` را باز کنید.
3. گزینه **Developer mode** (بالا سمت راست) را روشن کنید.
4. روی **Load unpacked** بزنید و پوشه استخراج‌شده (پوشه‌ای که `manifest.json` داخلش قرار دارد) را انتخاب کنید.

### روش ۲: دریافت مستقیم سورس پروژه

</div>

```bash
git clone https://github.com/NetForgeDev/AiStudioPro.git
```

<div dir="rtl">

سپس پوشه کلون‌شده را از مسیر `chrome://extensions` → **Developer mode** → **Load unpacked** بارگذاری کنید.

---

## 🛠️ ساختار پروژه

</div>

```text
AiStudioPro/
├── manifest.json            # Chrome Extension Manifest V3 configuration
├── background.js            # System font enumeration, custom font CSS & update checker
├── shared/
│   ├── defaults.js          # Default settings & configuration schema
│   └── i18n.js              # Centralized EN/FA localization dictionary
├── content/
│   ├── page-bridge.js       # MAIN-world CountTokens shield (fetch/XHR)
│   ├── utils.js             # Storage sync, migration, helpers & toast
│   ├── bidi.js              # Smart Persian RTL detector & edit-box autosizer
│   ├── markdown.js          # Long & nested Markdown repair + jump controls
│   ├── performance.js       # Inline fast chat/edit composers, hibernation & truncation
│   ├── settings-ui.js       # Top header dock & bilingual schema-driven settings modal
│   ├── main.js              # Scoped MutationObserver & lifecycle orchestrator
│   └── styles.css           # Adaptive dark/light styles & typography rules
├── popup/                   # Extension toolbar popup UI
└── icons/                   # Custom original vector logo & extension icons
```

<div dir="rtl">

---

## 📄 لایسنس و حق نشر

**All Rights Reserved** — کپی‌رایت © ۲۰۲۶ متعلق به [NetForgeDev](https://github.com/NetForgeDev). برای مشاهده شرایط کامل به فایل [LICENSE](LICENSE) مراجعه کنید.

استفاده از این اکستنشن صرفاً برای **مصرف شخصی و غیرتجاری** مجاز است. هرگونه بازنشر، تغییر نام یا بارگذاری نسخه اصلی یا تغییریافته در Chrome Web Store، Edge Add-ons یا سایر مارکت‌ها بدون اجازه کتبی از NetForgeDev اکیداً ممنوع است. تمامی آیکون‌ها و فایل‌های پوشه `icons/` به‌صورت اختصاصی برای این پروژه طراحی شده‌اند.

</div>