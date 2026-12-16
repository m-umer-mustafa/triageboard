import { Board } from "./models.js";
import { userFromKey } from "./auth.js";
import { startDemoTeam } from "./demoTeam.js";

// Presence: who is looking at which project, and what they are hovering or dragging.
const PALETTE = ["#6e8bff", "#ffb547", "#5ec8ff", "#ff8a5c", "#ff5c7a", "#4dd4ac", "#c77dff"];

export function attachRealtime(io) {
  const boards = new Map(); // boardId -> Map(socketId -> member)
  const demoTeams = new Map(); // boardId -> stop function for the sample teammates
  const membersOf = (id) => [...(boards.get(id)?.values() ?? [])];
  const broadcast = (id) => io.to(`board:${id}`).emit("presence", membersOf(id));
  const realPeople = (id) => membersOf(id).filter((m) => !m.sample).length;

  // A socket must carry a valid sign-in key; it is only ever let into its own projects' rooms.
  io.use(async (socket, next) => {
    const user = await userFromKey(socket.handshake.auth?.key);
    if (!user) return next(new Error("unauthorized"));
    socket.data.user = user;
    next();
  });

  function leave(socket) {
    const id = socket.data.boardId;
    if (!id) return;
    socket.leave(`board:${id}`);
    boards.get(id)?.delete(socket.id);
    // The sample team goes home when the last real person leaves the demo.
    if (demoTeams.has(id) && realPeople(id) === 0) {
      demoTeams.get(id)();
      demoTeams.delete(id);
    }
    if (boards.get(id)?.size === 0) boards.delete(id);
    broadcast(id);
    socket.data.boardId = null;
  }

  io.on("connection", (socket) => {
    const user = socket.data.user;

    socket.on("board:join", async ({ board } = {}) => {
      if (typeof board !== "string" || !/^[a-f0-9]{24}$/.test(board)) return;
      const found = await Board.findOne({ _id: board, members: user._id, template: false }).select("demo").lean();
      if (!found) return;
      leave(socket);
      socket.data.boardId = board;
      socket.join(`board:${board}`);
      if (!boards.has(board)) boards.set(board, new Map());
      const presence = boards.get(board);
      const used = new Set(membersOf(board).map((m) => m.color));
      const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[presence.size % PALETTE.length];
      presence.set(socket.id, { id: socket.id, userId: String(user._id), name: user.name, username: user.username, color, focus: null });
      if (found.demo && !demoTeams.has(board)) demoTeams.set(board, startDemoTeam(io, board, presence, () => broadcast(board)));
      broadcast(board);
    });

    socket.on("board:leave", () => leave(socket));

    // Which issue someone is dragging or has open, so others see a coloured ring on it.
    socket.on("focus", (issueId) => {
      const id = socket.data.boardId;
      const m = id && boards.get(id)?.get(socket.id);
      if (!m) return;
      m.focus = typeof issueId === "string" ? issueId.slice(0, 24) : null;
      socket.to(`board:${id}`).emit("presence", membersOf(id));
    });

    socket.on("disconnect", () => leave(socket));
  });
}
