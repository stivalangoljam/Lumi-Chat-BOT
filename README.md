# Lumi — AI Voice & Text Assistant

A Voice-to-Voice and Text-to-Text AI chatbot powered by the Google Gemini API (`@google/genai`), featuring a procedural 3D animated robot-orb mascot built with React Three Fiber, multilingual Web Speech voice personas, and a 5-message free demo with Bring-Your-Own-Key (BYOK) support.

🔗 **Live Demo:** [https://lumi-chat-bot.vercel.app](https://lumi-chat-bot.vercel.app)

## Features
- **3D Procedural Mascot Orb:** Custom GLSL aurora shader with 5 morphing states (`idle`, `listening`, `thinking`, `speaking`, `happy`) and a CSS fallback if WebGL is unavailable.
- **Voice-to-Voice & Hands-Free Mode:** Live mic waveform visualizer, sentence-by-sentence streaming TTS, 4 voice personas (`Nova`, `Atlas`, `Echo`, `Pixel`), and a system language/voice selector (supports Hindi, Spanish, Japanese, English, and more).
- **Streaming Gemini API:** Real-time SSE streaming via Vercel serverless function (`api/chat.js`) for the 5-message free demo, plus direct browser streaming when using your own key.
- **BYOK (Bring Your Own Key):** Visitors can enter their own Google AI Studio key (stored strictly in browser `localStorage`) for unlimited usage without consuming the host's quota.
- **Persistent Chat History:** Local session history with category filters (`All`, `Translation`, `Coding`).

## Tech Stack
- React 18 + Vite 5 + Tailwind CSS
- Three.js + React Three Fiber (`@react-three/fiber` 8)
- Google Gemini SDK (`@google/genai`)
- Vercel Serverless Functions + Upstash Redis (optional rate limiter)

## Local Setup

> Use `vercel dev` locally so `/api/chat` runs alongside Vite.

```bash
npm install
echo "GEMINI_API_KEY=your_google_ai_studio_key" > .env.local
npx vercel dev
```

