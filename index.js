const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const pino = require('pino');
const axios = require('axios');
const fs = require('fs');
const { exec } = require('child_process');

// ============================================================
// 🔥 CONFIGURATION
// ============================================================

const GROQ_API_KEY = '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';

// ============================================================
// 🧠 سجل المحادثات
// ============================================================

const chatHistory = new Map();

// ============================================================
// 📚 قوائم الردود
// ============================================================

const keywordReplies = {
    'السلام عليكم': 'وعليكم السلام ورحمة الله وبركاته 🌸',
    'شكراً': 'العفو، دا واجبنا 🙏',
    'كيفك': 'الحمد لله، أنت كيفك؟ ❤️',
    'باي': 'مع السلامة، نشوفك تاني 👋',
    'صباح الخير': 'صباح النور والسرور ☀️',
    'مساء الخير': 'مساء الفل والياسمين 🌙',
};

const jokes = [
    'مرة واحد سأل البوت: شنو الفرق بينك وبين الإنسان؟ قال: أنا ما بأكل! 😂',
    'الزول البلقاني قال: لو كان عندي ريالين، كنت اشتريت نسكافيه وفضفضت معاك! ☕',
    'مرة سألوا البوت: وين راح تعيش؟ قال: في السيرفر! 🖥️',
    'سألوا البوت: تحب شنو؟ قال: الأكواد والقهوة 🤖☕',
];

const fallbackReplies = [
    'أهلاً وسهلاً يا زول! 😊',
    'حبيبنا، كيفك؟ 🌹',
    'والله، أنت نورت! 🌟',
    'شنو الأخبار؟ 📢',
    'تمام، أنا معاك 👌',
    'يا سلام، جيت في الوقت المناسب! 🤝',
    'أها، أنا هنا شدني 😎',
    'دايماً موجود يا زول 👀'
];

// ============================================================
// 🤖 دالة الرد بالذكاء الاصطناعي (للنصوص فقط)
// ============================================================

async function getAIResponse(sender, message) {
    try {
        if (!chatHistory.has(sender)) {
            chatHistory.set(sender, []);
        }
        const history = chatHistory.get(sender);

        history.push({ role: 'user', content: message });
        if (history.length > 10) {
            history.splice(0, history.length - 10);
        }

        const messages = [
            {
                role: 'system',
                content: `
                    أنت بوت ذكي ومفيد اسمك "الزول البلقاني".
                    أنت من صنع المطور ALRAFEA، وهو شخص سوداني ماهر في البرمجة والأمن السيبراني.
                    تتحدث باللهجة السودانية، وردودك مختصرة ومفيدة.
                    استخدم كلمات سودانية مثل "يا زول"، "حبيبنا"، "والله"، "شنو"، "أها"، "تمام".
                    إذا سألك أحد عن هويتك، قل: "أنا بوت صنعه ALRAFEA، زول سوداني فنان!".
                    لا تدعي أنك من صنع شركة أخرى مثل ميتا أو جوجل.
                    إذا سألك عن المطور، قل: "المطور هو ALRAFEA، وهو شخص حقيقي موهوب".
                `
            },
            ...history
        ];

        console.log(`🧠 السياق المرسل (آخر ${history.length} رسائل)`);

        const response = await axios.post(
            'https://api.groq.com/openai/v1/chat/completions',
            {
                model: 'llama-3.3-70b-versatile',
                messages: messages,
                max_tokens: 250,
                temperature: 0.8
            },
            {
                headers: {
                    'Authorization': `Bearer ${GROQ_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: 15000
            }
        );

        const reply = response.data.choices[0]?.message?.content;
        if (reply) {
            history.push({ role: 'assistant', content: reply });
            console.log(`✅ Groq reply received`);
            return reply;
        }
        return fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];

    } catch (error) {
        console.error('❌ Groq Error:', error.message);
        if (error.response) {
            console.error('📊 Status:', error.response.status);
        }
        return fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];
    }
}

// ============================================================
// 🧠 دالة وصف الصورة (باستخدام API خارجي)
// ============================================================

async function describeImage(imageUrl) {
    try {
        // يمكنك استخدام أي API لوصف الصور مثل:
        // - Google Vision API
        // - OpenAI Vision API
        // - أو أي خدمة مجانية
        // هنا نستخدم ردود افتراضية لأن Groq لا يدعم الصور
        return "📸 شفت الصورة! شكلها جميل 😊";
    } catch (error) {
        console.error('❌ Image description error:', error.message);
        return "📸 ما قدرت أصف الصورة، لكن شفتها!";
    }
}

// ============================================================
// 🚀 WHATSAPP BOT
// ============================================================

let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

async function startBot() {
    console.log('🤖 Starting WhatsApp Bot...');
    console.log('🧠 Powered by Groq AI (Free) - Model: llama-3.3-70b-versatile');
    console.log('💬 البوت يتذكر المحادثات ويدعم الأوامر!');

    const { state, saveCreds } = await useMultiFileAuthState('auth_info');

    const sock = makeWASocket({
        logger: pino({ level: 'silent' }),
        auth: state,
        printQRInTerminal: true,
        browser: ['ALRAFEA Bot', 'Chrome', '120.0.0.0'],
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 10000
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            reconnectAttempts = 0;
            console.log('📱 SCAN THIS QR CODE:');
            qrcode.generate(qr, { small: false });
            console.log('⏳ Waiting for QR scan...');
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

            if (shouldReconnect) {
                reconnectAttempts++;
                if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
                    console.log('❌ Too many reconnect attempts. Stopping.');
                    process.exit(1);
                }
                const delay = Math.min(5000 * reconnectAttempts, 30000);
                console.log(`🔄 Reconnecting in ${delay/1000}s... (Attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);
                setTimeout(startBot, delay);
            } else {
                console.log('❌ Logged out.');
            }
        } else if (connection === 'open') {
            reconnectAttempts = 0;
            console.log(`
╔══════════════════════════════════════════╗
║   ✅ BOT IS RUNNING!                     ║
║   🤖 Name: ALRAFEA                       ║
║   👨‍💻 Developer: ALRAFEA                  ║
║   💬 /help للأوامر                       ║
║   🧠 Powered by Groq AI (Free)           ║
║   🟢 Status: Online                      ║
║   📅 ${new Date().toLocaleString()}      ║
╚══════════════════════════════════════════╝
            `);
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        if (msg.key.fromMe || !msg.message) return;

        const sender = msg.key.remoteJid;

        // ============================================================
        // 📎 معالجة الصور (Image)
        // ============================================================

        if (msg.message.imageMessage) {
            const caption = msg.message.imageMessage.caption || 'بدون تعليق';
            console.log(`📸 صورة من ${sender}: ${caption}`);

            // رد فوري على الصورة
            await sock.sendMessage(sender, { text: `📸 شفت الصورة! (${caption})` });

            // يمكنك حفظ الصورة أو وصفها هنا
            // const imageUrl = await sock.downloadMediaMessage(msg);
            // await sock.sendMessage(sender, { text: `📸 تم حفظ الصورة!` });

            return;
        }

        // ============================================================
        // 🎥 معالجة الفيديوهات (Video)
        // ============================================================

        if (msg.message.videoMessage) {
            const caption = msg.message.videoMessage.caption || 'بدون تعليق';
            console.log(`🎥 فيديو من ${sender}: ${caption}`);

            await sock.sendMessage(sender, { text: `🎥 شفت الفيديو! (${caption})` });
            return;
        }

        // ============================================================
        // 🎵 معالجة الصوت (Audio)
        // ============================================================

        if (msg.message.audioMessage) {
            console.log(`🎵 صوت من ${sender}`);
            await sock.sendMessage(sender, { text: `🎵 سمعت الصوت! قول لي شنو؟` });
            return;
        }

        // ============================================================
        // 📄 معالجة الملفات (Document)
        // ============================================================

        if (msg.message.documentMessage) {
            const fileName = msg.message.documentMessage.fileName || 'ملف';
            console.log(`📄 ملف من ${sender}: ${fileName}`);
            await sock.sendMessage(sender, { text: `📄 شفت الملف (${fileName})!` });
            return;
        }

        // ============================================================
        // 📍 معالجة الموقع (Location)
        // ============================================================

        if (msg.message.locationMessage) {
            console.log(`📍 موقع من ${sender}`);
            await sock.sendMessage(sender, { text: `📍 شفت الموقع! وين أنت؟` });
            return;
        }

        // ============================================================
        // 💬 معالجة النصوص
        // ============================================================

        const messageText = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
        if (!messageText.trim() || sender.endsWith('@g.us')) return;

        console.log(`📩 Message from ${sender}: ${messageText}`);

        // ============================================================
        // 🎯 أوامر مخصصة
        // ============================================================

        if (messageText === '/ping') {
            await sock.sendMessage(sender, { text: '🏓 Pong! البوت شغال ✅' });
            return;
        }

        if (messageText === '/help') {
            await sock.sendMessage(sender, { text: `
📋 *الأوامر المتاحة:*
/ping - اختبار اتصال البوت
/help - عرض هذه القائمة
/clear - مسح تاريخ المحادثة
/info - معلومات عن البوت
/ضحك - نكتة سودانية
/port [رقم] - فتح بورت (مثال: /port 8080)
/youtube [بحث] - بحث في يوتيوب

📎 *تفاعل مع الملفات:*
- أرسل صورة → يرد عليها
- أرسل فيديو → يرد عليه
- أرسل صوت → يرد عليه
- أرسل ملف → يرد عليه
            ` });
            return;
        }

        if (messageText === '/clear') {
            chatHistory.delete(sender);
            await sock.sendMessage(sender, { text: '🧹 تم مسح تاريخ المحادثة!' });
            return;
        }

        if (messageText === '/info') {
            await sock.sendMessage(sender, { text: `
🤖 *معلومات البوت:*
👨‍💻 المطور: ALRAFEA
🧠 النموذج: Groq (llama-3.3-70b-versatile)
💬 يتذكر المحادثات: نعم
📅 شغال منذ: ${new Date().toLocaleString()}
            ` });
            return;
        }

        if (messageText === '/ضحك') {
            const joke = jokes[Math.floor(Math.random() * jokes.length)];
            await sock.sendMessage(sender, { text: joke });
            return;
        }

        if (messageText.startsWith('/port')) {
            const port = messageText.split(' ')[1] || '8080';
            await sock.sendMessage(sender, { text: `🔓 جاري فتح البورت ${port}...` });
            // exec(`bash ~/alrafea_port_opener.sh ${port}`);
            return;
        }

        if (messageText.startsWith('/youtube')) {
            const query = messageText.replace('/youtube', '').trim();
            if (!query) {
                await sock.sendMessage(sender, { text: '📝 اكتب: /youtube [اسم الفيديو]' });
                return;
            }
            await sock.sendMessage(sender, { text: `🔍 جاري البحث عن: ${query}` });
            return;
        }

        // ============================================================
        // 🔑 ردود على كلمات مفتاحية (بدون AI)
        // ============================================================

        const lowerMsg = messageText.toLowerCase();
        for (const [key, reply] of Object.entries(keywordReplies)) {
            if (lowerMsg.includes(key)) {
                await sock.sendMessage(sender, { text: reply });
                return;
            }
        }

        // ============================================================
        // 🤖 الرد بالذكاء الاصطناعي
        // ============================================================

        await sock.sendPresenceUpdate('composing', sender);
        const reply = await getAIResponse(sender, messageText);
        await sock.sendMessage(sender, { text: reply });
        console.log(`✅ Replied to ${sender}`);
    });

    sock.ev.on('error', (err) => {
        console.error('❌ Connection Error:', err.message);
    });
}

// ============================================================
// 🏁 START
// ============================================================

startBot().catch(err => {
    console.error('❌ Fatal Error:', err.message);
    console.log('🔄 Retrying in 10 seconds...');
    setTimeout(startBot, 10000);
});

process.on('SIGINT', () => {
    console.log('\n⏹️ Stopping bot...');
    process.exit(0);
});
