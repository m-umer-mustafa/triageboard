# TriageBoard

**Live demo:** https://triageboard.onrender.com. Hosted on Render's free tier, so the first request after a quiet spell can take up to a minute while the server wakes up.

A real-time Kanban board where issues triage themselves. As you type a new issue, TriageBoard suggests labels and a priority, explains why, and warns you if the same problem is already on the board. Make a project, share its invite code with your team, and everyone on it sees cards move, presence rings and activity as it happens.

Built with MongoDB, Express, React and Node.js, Socket.IO for real time, and sentence embeddings (Transformers.js, running locally on the server) for the AI parts. Claude is optional.

![Board](docs/screenshots/01-board.png)

## What it does

| | |
|---|---|
| **Live triage while you type** | Labels with confidence, a suggested priority with a one-line reason, and possible duplicates with a similarity bar. Every suggestion can be overridden before you create the issue. |
| **Duplicate detection** | New issues are compared against every open issue by meaning, so "Promo codes break the checkout page" finds "Checkout fails with 500 when the cart has a discount code" even with no shared keywords. |
| **Semantic search (Ctrl K)** | A command palette that searches issues by meaning ("things feel sluggish" finds the slow search page and the laggy charts) and runs commands such as filters. |
| **Subtask suggestions** | Bullet points in the description become subtasks; otherwise a checklist for the issue's label is used. With an Anthropic key, Claude writes issue-specific subtasks instead. |
| **Real time** | Socket.IO rooms per board: cards move on every screen, presence avatars show who is online, a coloured ring shows which card a teammate has open, and an activity feed and toasts report changes. |
| **Projects and invite codes** | Sign up with a name and a unique username (no email, no password). Create as many projects as you like; each has its own issues and an 8-character invite code that only the owner can see or replace. |
| **Edit your own, move anything** | Everyone on a project can file issues and drag any card. Only the person who filed an issue, or the project owner, can edit or delete it. The owner can also remove people. |
| **A demo of your own** | Every new account gets a private copy of a 14-issue sample backlog to try things on. Nobody else sees it. |
| **Drag and drop** | dnd-kit with fractional ranking, so a move writes one document instead of re-numbering a column. On phones the board shows one column at a time and a long press starts a drag. |

![Live triage](docs/screenshots/02-live-triage.png)

## How the AI works

1. **Embeddings.** Each issue's title and description are embedded with `all-MiniLM-L6-v2` (384 dimensions, quantised, runs on the CPU through Transformers.js). The vector is stored on the issue (`select: false`, so it never goes to the browser).
2. **Labels.** Each label (bug, feature, performance, security, ui/ux, docs, infra) has a prototype sentence. The issue is scored against each prototype by cosine similarity; a small boost is added when a keyword cue for that label appears (for example "rate limit" or "token" for security). A second label is kept only when it is close to the first.
3. **Priority.** Rules that explain themselves: outage and data-loss words make it urgent, "breaks" or "server error" make it high, security issues default to high and docs to low. The reason is shown next to the suggestion.
4. **Duplicates.** Cosine similarity against every other issue on the board; anything above 0.6 is shown, top three.
5. **Search.** Similarity to the query, plus a boost for title matches, for issues whose labels match the intent of the query, and for an exact issue number.

The thresholds were tuned against the seeded board; `server/test/triage.test.js` covers the label, priority, duplicate and ranking logic.

![Command palette](docs/screenshots/03-command-palette.png)

![Issue drawer with suggested subtasks](docs/screenshots/04-issue-drawer.png)

## Accounts, projects and permissions

- **Sign-up** asks for a display name and a username (3 to 20 characters, a to z, 0 to 9, underscore), unique across the app. The server returns a random sign-in key; the browser keeps it and sends it as `Authorization: Bearer`. Only a SHA-256 hash of the key is stored. Copy the key from the account menu to sign in on another device.
- **Projects** have an owner and a member list. Every project route checks membership and answers 404 to anyone else, so a project's existence is not revealed.
- **Invite codes** use 8 characters from an alphabet without look-alikes (no 0/O or 1/I/L). The owner can make a new code at any time, which retires the old one.
- **Permissions** are enforced on the server: a member's PATCH may only change `column` and `rank` on someone else's issue, and anything else gets 403.
- **Sockets** must present a valid sign-in key in the handshake, and `board:join` only succeeds for members, so live updates never reach outsiders.

## Real time

![A teammate moves a card](docs/screenshots/05-realtime.png)

- Clients join a Socket.IO room per project once the server has checked they are a member.
- Every write goes through the REST API; the server then emits `issue:upsert`, `issue:delete` and `activity` to the room, so the database is the single source of truth.
- Presence (who is online, which card each person has open) lives in server memory and is broadcast on change.
- While you are dragging a card, incoming updates for that card are ignored so it does not jump under your cursor.

![Dragging a card](docs/screenshots/06-drag.png)

## Claude with your own key

Anyone using the app can turn on the Claude features without a server key: open the **Claude** control in the header, paste an Anthropic API key, and the app checks it with a free API call before saving it. With a key, Claude will write subtasks for each issue.

- The key is kept in the browser (localStorage) until you remove it.
- The browser sends it only to this app's own `/api` routes in an `x-anthropic-key` header. The server uses it for that request only and never stores or logs it.
- Usage is billed to the key owner's Anthropic account. If `ANTHROPIC_API_KEY` is set on the server, Claude is on for everyone.

## Deploy

`render.yaml` describes one free Render web service that runs the API and serves the built React app. In Render choose **New > Blueprint**, pick this repository and paste a MongoDB Atlas connection string for `MONGODB_URI`. The app uses its own database (`triageboard` by default, or `MONGODB_DB`), so several apps can share one cluster.
## Run it

Requires Node.js 22 or newer.

```bash
npm install
npm run build
npm start          # http://localhost:4000
```

For development with hot reload:

```bash
npm run dev        # API on :4000, Vite on :5173
```

With `MONGODB_URI` empty, the server starts an in-memory MongoDB and builds the 14-issue sample backlog that each new account gets a copy of. To keep data, set `MONGODB_URI` in `server/.env` (see `server/.env.example`). The embedding model (about 25 MB) is downloaded on first start.

Optional: set `ANTHROPIC_API_KEY` to have Claude write subtasks for each issue. Everything else works without it.

```bash
npm test           # node:test, server logic
docker build -t triageboard . && docker run -p 4000:4000 triageboard
```

## Stack

- **Server:** Node.js, Express 5, Mongoose 9, Socket.IO 4, Zod, Transformers.js, optional Anthropic SDK
- **Client:** React 19, TypeScript, Vite, Tailwind CSS 4, Motion, dnd-kit, socket.io-client
- **Tooling:** node:test, GitHub Actions CI, Docker

## API

| Method | Path | |
|---|---|---|
| POST | `/api/users` | Sign up with a name and username; returns the sign-in key |
| GET | `/api/users/available?username=` | Is a username free |
| POST | `/api/session` | Check a sign-in key (to sign in on another device) |
| GET | `/api/boards` | Your projects with issue counts |
| POST | `/api/boards` | Create a project |
| POST | `/api/boards/join` | Join with an invite code |
| GET | `/api/boards/:id` | Project, members, issues and recent activity (the invite code for the owner only) |
| PATCH / DELETE | `/api/boards/:id` | Rename or delete (owner only) |
| POST | `/api/boards/:id/invite-code` | Replace the invite code (owner only) |
| DELETE | `/api/boards/:id/members/:userId` | Remove someone (owner) or leave (yourself) |
| POST | `/api/boards/:id/triage` | Suggested labels, priority, reason and duplicates for a draft |
| POST | `/api/boards/:id/issues` | Create (triaged on the server) |
| PATCH | `/api/issues/:id` | Move or reorder (any member); other fields (author or owner); re-embeds when the text changes |
| DELETE | `/api/issues/:id` | Delete (author or owner) |
| POST | `/api/issues/:id/subtasks/suggest` | Suggested subtasks |
| GET | `/api/boards/:id/search?q=` | Semantic search |

## Limitations

- Accounts have no password or email, so a lost sign-in key cannot be recovered. That keeps sign-up instant for a portfolio demo; real use would add an email or OAuth login.
- Duplicate checks compare against every issue on the board in memory, which is fine for thousands of issues; beyond that, a vector index (MongoDB Atlas Vector Search) would replace the scan.

## License

MIT, Muhammad Omer Mustafa
