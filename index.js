import "dotenv/config";
import express from "express";

const app = express();
app.use(express.json());

const {
  PORT = 3000,
  ZALO_BOT_TOKEN,
  ZALO_WEBHOOK_SECRET,
  GEMINI_API_KEY,
  GEMINI_MODEL = "gemini-2.5-flash",
} = process.env;

const ZALO_API_BASE = `https://bot-api.zaloplatforms.com/bot${ZALO_BOT_TOKEN}`;

app.get("/", (_req, res) => {
  res.status(200).send("Zalo AI Bot is running");
});

async function askGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Bạn là trợ lý AI trên Zalo cho người Việt, trả lời ngắn gọn, tự nhiên, dễ đọc.\nCâu hỏi: ${prompt}`,
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  return (
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim() || "Mình chưa có câu trả lời."
  );
}

async function sendZaloMessage(chatId, text) {
  const chunks = text.match(/[\s\S]{1,1800}/g) || [text];
  for (const chunk of chunks) {
    const res = await fetch(`${ZALO_API_BASE}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: chunk }),
    });
    if (!res.ok) {
      console.error("sendMessage lỗi:", res.status, await res.text());
    }
  }
}

app.post("/webhook/zalo", async (req, res) => {
  if (ZALO_WEBHOOK_SECRET) {
    const headerSecret = req.get("X-Bot-Api-Secret-Token");
    if (headerSecret !== ZALO_WEBHOOK_SECRET) {
      return res.status(401).json({ ok: false, error: "Invalid secret" });
    }
  }

  res.status(200).json({ ok: true });
  console.log("Webhook payload:", JSON.stringify(req.body));

  try {
    const payload = req.body?.result ?? req.body;
    const eventName = payload?.event_name || req.body?.event_name;
    const message = payload?.message || payload;

    const text = message?.text?.trim();
    const chatId = message?.chat?.id ?? message?.from?.id;

    if (!text || !chatId) return;
    if (eventName && eventName !== "message.text.received") return;

    const reply = await askGemini(text);
    await sendZaloMessage(chatId, reply);
  } catch (err) {
    console.error("Lỗi xử lý webhook:", err);
  }
});

app.listen(PORT, () => {
  console.log(`Server chạy ở cổng ${PORT}`);
});
