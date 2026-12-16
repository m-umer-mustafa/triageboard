import "dotenv/config";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { connectDb } from "./db.js";
import { createRouter } from "./routes.js";
import { attachRealtime } from "./realtime.js";
import { warmUp } from "./ai/embeddings.js";
import { ensureTemplate } from "./seed.js";
import { Board } from "./models.js";
import { removeOwnerlessBoards } from "./cleanup.js";

const PORT = Number(process.env.PORT || 4000);
const ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

await connectDb();
await warmUp();
await ensureTemplate();
// Demo projects are private sandboxes: clear invite codes left on demos made by older versions.
await Board.updateMany({ demo: true, inviteCode: { $exists: true } }, { $unset: { inviteCode: 1 } });
await removeOwnerlessBoards();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGIN } });
attachRealtime(io);

app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: "100kb" }));
app.use("/api", createRouter(io));

const dist = path.resolve("../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong." });
});

server.listen(PORT, () => console.log(`[server] listening on http://localhost:${PORT}`));
