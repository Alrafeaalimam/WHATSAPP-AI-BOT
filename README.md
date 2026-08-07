# 🤖 WhatsApp AI Bot – " الزول البلقاني بساعدو"

بوت واتساب ذكي يتحدث باللهجة السودانية، ويعمل 24/7 على السحابة.

---

## ✨ المميزات

- 🧠 **ذكاء اصطناعي**: Groq API (نموذج `llama-3.3-70b-versatile`)
- 💬 **يتذكر المحادثات**: يحتفظ بآخر 10 رسائل لكل مستخدم
- 🔒 **وضع الخصوصية**: يمسح تاريخ المحادثة بعد كل رد
- 🛠️ **أوامر مخصصة**: `/ping`, `/help`, `/clear`, `/info`, `/ضحك`
- 📎 **يدعم الملفات**: صور، فيديوهات، صوت، وملفات
- ☁️ **يعمل 24/7**: يمكن تشغيله على Render أو أي سيرفر سحابي

---

## 🚀 طريقة التثبيت والتشغيل

```bash
# 1. استنساخ المستودع
git clone https://github.com/Alrafeaalimam/WHATSAPP-AI-BOT.git
cd WHATSAPP-AI-BOT

# 2. تثبيت المكتبات
npm install

# 3. إنشاء ملف .env
echo "GROQ_API_KEY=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" > .env
echo "BOT_NAME=الزول البلقاني" >> .env

# 4. تشغيل البوت
node index.js
