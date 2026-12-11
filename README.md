# Beyond Prompts

A mobile-first web app where you ask an AI a question, then reshape the answer with touch gestures instead of new prompts.

| Gesture | Effect | API call |
|---|---|---|
| Pinch out / in | Expand / condense the response (~1.6× / ~0.6× words) | `POST /api/transform` |
| Draw a closed lasso around words | Show an inline "deep dive" card about the selection | `POST /api/elaborate` |
| Scrub one finger left-right (3+ reversals) | Rewrite the response with new wording, same length | `POST /api/rewrite` |
| Two-finger swipe left / right | Undo / redo the last text change (client-side) | — |
| Floating "resume" button | Return to the last reading position after scrolling to the composer | — |

## Structure

```
Beyond-Prompts/
├── index.html               # Vite entry HTML
├── vite.config.ts           # React plugin; proxies /api → http://localhost:3001
├── package.json             # Frontend: React 19, TypeScript, Vite, ESLint
├── eslint.config.js
├── tsconfig*.json
├── public/                  # favicon.svg, icons.svg
├── src/                     # Frontend (React + TypeScript)
│   ├── main.tsx             # Mounts <App /> in #root
│   ├── App.tsx              # Page shell: header, prompt composer, gesture guide dialog
│   ├── App.css / index.css  # Styles
│   ├── assets/              # Images
│   └── components/
│       └── ResponseBlock.tsx  # The response view and all gesture logic
└── server/                  # Backend (Node + Express)
    ├── package.json         # express, cors, dotenv, openai
    └── server.js            # Four POST endpoints that call the OpenAI Responses API
```

### Frontend

- **`App.tsx`** holds the prompt and response state. It sends the prompt to `/api/generate` (button or Ctrl/⌘+Enter) and renders `ResponseBlock` with the result. It also shows a welcome panel before the first answer and a modal gesture guide (`?` button, closes on Escape).
- **`components/ResponseBlock.tsx`** does the interaction work:
  - **Touch handling**: raw `onTouchStart/Move/End/Cancel` handlers. One finger is a lasso or a scrub. Two fingers are a pinch or a swipe, and the type is locked early so that a swipe does not turn into a pinch.
  - **Lasso**: draws an SVG path, checks that the path is closed, then uses a point-in-polygon test to find the words inside it.
  - **Deep-dive card**: placed beside the selected words and kept inside the response area.
  - **History**: `historyRef` keeps `past` / `future` stacks for undo and redo. `commitText` pushes every AI change.
  - **Reading anchor**: tracks scroll position and speed to remember where you were reading, then offers a resume button.

### Backend (`server/server.js`)

Express on port **3001**. Every endpoint validates its input, builds a prompt and calls `openai.responses.create`.

| Endpoint | Body | Purpose |
|---|---|---|
| `/api/generate` | `{ prompt }` | First answer |
| `/api/transform` | `{ text, action: "condense" \| "expand" }` | Resize the text to a target word count |
| `/api/elaborate` | `{ selectedText, context }` | Explain the selection, using the full response as context |
| `/api/rewrite` | `{ text }` | Paraphrase at about the same length |

All endpoints return `{ text }`, or `{ error }` with status 400 or 500.

## Run locally

```bash
# 1. Backend
cd server
npm install
echo "OPENAI_API_KEY=sk-..." > .env   # server/.env is gitignored
node server.js                         # http://localhost:3001

# 2. Frontend (new terminal, repo root)
npm install
npm run dev                            # Vite; /api is proxied to :3001
```

Gestures need a touch screen. Use a phone on the same network (Vite runs with `host: true`) or the device mode in your browser's dev tools.

## Notes

- The model name (`gpt-5.6-luna`) is hard-coded four times in `server.js`.
- `@use-gesture/react` is in `package.json` but the code does not use it. All gesture detection is hand-written.
- The server has no start script. Run it with `node server.js`.
