const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const pino = require('pino');
const axios = require('axios');
const fs = require('fs');
const FormData = require('form-data');
const path = require('path');

// ============================================================
// 🔥 CONFIGURATION
// ============================================================

const GROQ_API_KEY = process.env.GROQ_API_KEY || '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';
const BOT_NAME = process.env.BOT_NAME || 'الزول البلقاني';
const MAX_HISTORY = 10;
const PRIVACY_MODE = true;

// ============================================================
// 📁 مجلد مؤقت للصوتيات
// ============================================================

const TEMP_DIR = './temp_audio';
if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR);
}

// ============================================================
// 🧠 سجل المحادثات
// ============================================================

const chatHistory = new Map();

// ============================================================
// 🤖 دالة الرد بالذكاء الاصطناعي
// ============================================================

const fallbackReplies = [
    'أهلاً وسهلاً يا زول! 😊',
    'حبيبنا، كيفك؟ 🌹',
    'والله، أنت نورت! 🌟',
    'شنو الأخبار؟ 📢',
    'تمام، أنا معاك 👌',
    'يا سلام، جيت في الوقت المناسب! 🤝'
];

async function getAIResponse(sender, message) {
    try {
        if (!chatHistory.has(sender)) {
            chatHistory.set(sender, []);
        }
        const history = chatHistory.get(sender);

        history.push({ role: 'user', content: message });
        if (history.length > MAX_HISTORY) {
            history.splice(0, history.length - MAX_HISTORY);
        }

        const messages = [
            {
                role: 'system',
                content: `
                    أنت بوت ذكي ومفيد اسمك "${BOT_NAME}".
                    أنت من صنع المطور ALRAFEA.
                    تتحدث باللهجة السودانية، وردودك مختصرة ومفيدة.
                    إذا سألك أحد عن هويتك، قل: "أنا بوت صنعه ALRAFEA".
                    لا تدعي أنك من صنع شركة أخرى.
                    هذه محادثة خاصة، لن يراها أحد غيرك.
                `
            },
            ...history
        ];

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
            return reply;
        }
        return fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];

    } catch (error) {
        console.error('❌ Groq Error:', error.message);
        return fallbackReplies[Math.floor(Math.random() * fallbackReplies.length)];
    }
}

// ============================================================
// 🎙️ تحويل الصوت إلى نص (Groq Whisper)
// ============================================================

async function transcribeAudio(filePath) {
    try {
        const form = new FormData();
        form.append('file', fs.createReadStream(filePath));
        form.append('model', 'whisper-large-v3');
        form.append('language', 'ar');

        const response = await axios.post(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            form,
            {
                headers: {
                    'Authorization': `Bearer ${GROQ_API_KEY}`,
                    ...form.getHeaders()
                },
                timeout: 30000
            }
        );

        return response.data.text?.trim() || null;
    } catch (error) {
        console.error('❌ Whisper Error:', error.response?.data || error.message);
        return null;
    }
}

// ============================================================
// 🚀 WHATSAPP BOT
// ============================================================

let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

async function startBot() {
    console.log(`🤖 Starting ${BOT_NAME}...`);
    console.log(`🔒 Privacy Mode: ${PRIVACY_MODE ? 'ON' : 'OFF'}`);
    console.log(`💬 Max history: ${MAX_HISTORY} messages`);

    const { state, saveCreds } = await useMultiFileAuthState('auth_info');

    const sock = makeWASocket({
        logger: pino({ level: 'silent' }),
        auth: state,
        printQRInTerminal: false,
        browser: [`${BOT_NAME} Bot`, 'Chrome', '120.0.0.0'],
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
            console.log(`✅ ${BOT_NAME} is running!`);
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        if (msg.key.fromMe || !msg.message) return;

        const sender = msg.key.remoteJid;

        // ============================================================
        // 📎 معالجة الملفات
        // ============================================================

        if (msg.message.imageMessage) {
            const caption = msg.message.imageMessage.caption || 'بدون تعليق';
            console.log(`📸 صورة من ${sender}: ${caption}`);
            await sock.sendMessage(sender, { text: `📸 شفت الصورة! (${caption})` });
            return;
        }

        if (msg.message.videoMessage) {
            const caption = msg.message.videoMessage.caption || 'بدون تعليق';
            console.log(`🎥 فيديو من ${sender}: ${caption}`);
            await sock.sendMessage(sender, { text: `🎥 شفت الفيديو! (${caption})` });
            return;
        }

        // ============================================================
        // 🎙️ معالجة الصوت (تحويل إلى نص والرد بالذكاء الاصطناعي)
        // ============================================================

        if (msg.message.audioMessage) {
            console.log(`🎵 صوت من ${sender}`);
            await sock.sendPresenceUpdate('recording', sender);

            const filePath = path.join(TEMP_DIR, `${Date.now()}.ogg`);

            try {
                const stream = await downloadContentFromMessage(msg.message.audioMessage, 'audio');
                const writeStream = fs.createWriteStream(filePath);

                for await (const chunk of stream) {
                    writeStream.write(chunk);
                }
                writeStream.end();

                await new Promise((resolve, reject) => {
                    writeStream.on('finish', resolve);
                    writeStream.on('error', reject);
                });

                const transcript = await transcribeAudio(filePath);
                fs.unlink(filePath, () => {});

                if (!transcript) {
                    await sock.sendMessage(sender, { text: '🎵 ما قدرت أفهم الصوت، ممكن تكتب لي كلام بدلاً منه؟' });
                    return;
                }

                console.log(`📝 نص محول: ${transcript}`);
                await sock.sendPresenceUpdate('composing', sender);

                const reply = await getAIResponse(sender, transcript);
                await sock.sendMessage(sender, { text: `🎙️ سمعتك تقول: "${transcript}"\n\n${reply}` });

                if (PRIVACY_MODE) {
                    chatHistory.delete(sender);
                }
            } catch (error) {
                console.error('❌ Audio Processing Error:', error.message);
                if (fs.existsSync(filePath)) {
                    fs.unlink(filePath, () => {});
                }
                await sock.sendMessage(sender, { text: '🎵 حصل خطأ وأنا بحاول أفهم الصوت، جرب تاني أو اكتب لي.' });
            }
            return;
        }

        if (msg.message.documentMessage) {
            const fileName = msg.message.documentMessage.fileName || 'ملف';
            console.log(`📄 ملف من ${sender}: ${fileName}`);
            await sock.sendMessage(sender, { text: `📄 شفت الملف (${fileName})!` });
            return;
        }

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

🎙️ *ميزة الصوت:*
أرسل رسالة صوتية وسيحولها البوت إلى نص ويرد عليها بالذكاء الاصطناعي.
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
🎙️ يدعم الصوتيات: نعم
            ` });
            return;
        }

        const jokes = [
            'مرة واحد سأل البوت: شنو الفرق بينك وبين الإنسان؟ قال: أنا ما بأكل! 😂',
            'الزول البلقاني قال: لو كان عندي ريالين، كنت اشتريت نسكافيه وفضفضت معاك! ☕',
            'مرة سألوا البوت: وين راح تعيش؟ قال: في السيرفر! 🖥️'
        ];

        if (messageText === '/ضحك') {
            const joke = jokes[Math.floor(Math.random() * jokes.length)];
            await sock.sendMessage(sender, { text: joke });
            return;
        }

        // ============================================================
        // 🔑 ردود على كلمات مفتاحية (بدون AI)
        // ============================================================

        const keywordReplies = {
            'السلام عليكم': 'وعليكم السلام ورحمة الله وبركاته 🌸',
            'شكراً': 'العفو، دا واجبنا 🙏',
            'كيفك': 'الحمد لله، أنت كيفك؟ ❤️',
            'باي': 'مع السلامة، نشوفك تاني 👋',
            'صباح الخير': 'صباح النور والسرور ☀️'
        };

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

        if (PRIVACY_MODE) {
            chatHistory.delete(sender);
            console.log(`🧹 History cleared for ${sender}`);
        }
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
});     // 💬 معالجة النصوص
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
