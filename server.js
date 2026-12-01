const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN ||
  "9217316048:AAFZb1D83CAZUIju_3SuXIDydmDAQx7hiAU";
const CHAT_ID = process.env.TELEGRAM_CHAT_ID || "8480696169";

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

// Stores application status in memory ("pending" | "approved" | "rejected" | "declined")
const applications = new Map();

function normalizeDecision(action) {
  const normalized = String(action || "").toLowerCase();
  if (normalized === "approve" || normalized === "approved") return "approved";
  if (normalized === "decline" || normalized === "declined") return "declined";
  return "rejected";
}

app.post("/api/submit-application", async (req, res) => {
  try {
    const { fullName, phone, amount, term } = req.body || {};
    const requestId = `ECO-${Date.now()}`;

    applications.set(requestId, {
      status: "pending",
      fullName,
      phone,
      amount,
      term,
      updatedAt: Date.now(),
    });

    const text = [
      "<b>ECO CASH LOANS - New Application</b>",
      `<b>ID:</b> <code>${requestId}</code>`,
      `<b>Name:</b> ${fullName || "N/A"}`,
      `<b>Phone:</b> ${phone || "N/A"}`,
      `<b>Amount:</b> ${amount || "N/A"}`,
      `<b>Term:</b> ${term || "N/A"}`,
    ].join("\n");

    const tgRes = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: CHAT_ID,
          text,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [
                { text: "Approve", callback_data: `approve:${requestId}` },
                { text: "Reject", callback_data: `reject:${requestId}` },
                { text: "Decline", callback_data: `decline:${requestId}` },
              ],
            ],
          },
        }),
      }
    );

    const tgData = await tgRes.json();
    if (!tgRes.ok || !tgData.ok) {
      console.error("Telegram sendMessage failed:", tgData);
      return res
        .status(502)
        .json({ ok: false, error: "Failed to send Telegram message" });
    }

    return res.json({ ok: true, requestId, status: "pending" });
  } catch (err) {
    console.error("Submit error:", err);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
});

app.post("/api/telegram-webhook", async (req, res) => {
  try {
    const callbackQuery = req.body && req.body.callback_query;
    if (!callbackQuery || !callbackQuery.data) {
      return res.sendStatus(200);
    }

    const [action, requestId] = String(callbackQuery.data).split(":");
    const appRecord = applications.get(requestId);
    const newStatus = normalizeDecision(action);

    if (appRecord) {
      appRecord.status = newStatus;
      appRecord.updatedAt = Date.now();
    }

    await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/answerCallbackQuery`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: callbackQuery.id,
          text: `Marked ${newStatus.toUpperCase()}`,
        }),
      }
    );

    if (callbackQuery.message) {
      const originalText =
        callbackQuery.message.text || callbackQuery.message.caption || "";
      await fetch(
        `https://api.telegram.org/bot${BOT_TOKEN}/editMessageText`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: callbackQuery.message.chat.id,
            message_id: callbackQuery.message.message_id,
            text: `${originalText}\n\nDecision: ${newStatus.toUpperCase()}`,
          }),
        }
      );
    }

    return res.sendStatus(200);
  } catch (err) {
    console.error("Webhook error:", err);
    return res.sendStatus(200);
  }
});

app.get("/api/application-status", (req, res) => {
  const { requestId } = req.query;
  if (!requestId || !applications.has(requestId)) {
    return res.status(404).json({ ok: false, error: "Application not found" });
  }
  const record = applications.get(requestId);
  return res.json({ ok: true, requestId, status: record.status });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
}); 