# experiment-gpt-realtime-translate

Minimal Express + WebRTC demo for `gpt-realtime-translate`.

## Run

1. Put your API key in `.env`:

   ```bash
   OPENAI_API_KEY=sk-...
   ```

2. Install dependencies and start the server:

   ```bash
   npm install
   npm run dev
   ```

3. Open http://localhost:3000 and allow microphone access.

The browser talks to OpenAI with a short-lived translation client secret. The
standard API key stays on the Express server. The source-language transcript is
shown from a parallel `gpt-realtime-whisper` WebRTC transcription session using
the same microphone track.
