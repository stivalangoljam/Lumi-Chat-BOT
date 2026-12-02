# AI Voice & Text Chatbot — Architecture

A Voice-to-Voice and Text-to-Text AI assistant built with React 18, Vite 5, Tailwind CSS, React Three Fiber (procedural 3D orb mascot), and the Google Gemini API (`@google/genai`), deployed on Vercel.

## Tech Stack
- **Frontend:** React 18, Vite 5, Tailwind CSS, Lucide React
- **3D Graphics:** Three.js, React Three Fiber, React Three Drei (Custom GLSL shader orb mascot)
- **AI Engine:** Google Gemini API (`@google/genai`) via Vercel serverless function (SSE streaming) & direct BYOK mode
- **Voice Engine:** Web Speech API (STT & TTS multi-persona voice engine with hands-free dialogue loop)
- **State & Storage:** React hooks + `localStorage` backed chat session manager
- **Hosting & Backend:** Vercel Serverless Functions (`/api/chat`) with Upstash Redis rate limiting
