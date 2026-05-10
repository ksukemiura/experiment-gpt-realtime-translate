import "dotenv/config";

import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

const allowedLanguages = new Set([
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "hi",
  "it",
  "ja",
  "ko",
  "pt",
  "zh",
]);

app.use(express.json());
app.use(express.text({ type: ["application/sdp", "text/plain"] }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/session", async (req, res) => {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: "OPENAI_API_KEY is not configured." });
  }

  const requestedLanguage = String(req.body?.targetLanguage ?? "es");
  const language = allowedLanguages.has(requestedLanguage)
    ? requestedLanguage
    : "es";

  try {
    const response = await fetch(
      "https://api.openai.com/v1/realtime/translations/client_secrets",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
          "OpenAI-Safety-Identifier": "local-realtime-translate-demo",
        },
        body: JSON.stringify({
          session: {
            model: "gpt-realtime-translate",
            audio: {
              output: { language },
            },
          },
        }),
      },
    );

    const payload = await response.json().catch(async () => ({
      error: await response.text(),
    }));

    return res.status(response.status).json(payload);
  } catch (error) {
    return res.status(500).json({
      error: "Failed to create a realtime translation session.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
});

app.post("/transcription-call", async (req, res) => {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: "OPENAI_API_KEY is not configured." });
  }

  try {
    const formData = new FormData();
    formData.set("sdp", req.body);
    formData.set(
      "session",
      JSON.stringify({
        type: "transcription",
        audio: {
          input: {
            transcription: {
              model: "gpt-realtime-whisper",
            },
          },
        },
      }),
    );

    const response = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "OpenAI-Safety-Identifier": "local-realtime-translate-demo",
      },
      body: formData,
    });

    const answerSdp = await response.text();
    res.status(response.status).type("application/sdp").send(answerSdp);
  } catch (error) {
    return res.status(500).json({
      error: "Failed to create a realtime transcription call.",
      detail: error instanceof Error ? error.message : String(error),
    });
  }
});

app.listen(port, () => {
  console.log(`Realtime translate demo: http://localhost:${port}`);
});
