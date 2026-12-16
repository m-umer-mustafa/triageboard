import { Board } from "./models.js";
import { userFromKey } from "./auth.js";

// Presence: who is looking at which project, and what they are hovering or dragging.
const PALETTE = ["#6e8bff", "#ff5c7a", "#4dd4ac", "#ffb547", "#c77dff", "#5ec8ff", "#ff8a5c"];

export function attachRealtime(io) {
  const boards = new Map(); // boardId -> Map(socketId -> member)
  const membersOf = (id) => [...(boards.get(id)?.values() ?? [])];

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
    io.to(`board:${id}`).emit("presence", membersOf(id));
    socket.data.boardId = null;
  }

  io.on("connection", (socket) => {
    const user = socket.data.user;

    socket.on("board:join", async ({ board } = {}) => {
      if (typeof board !== "string" || !/^[a-f0-9]{24}$/.test(board)) return;
      if (!(await Board.exists({ _id: board, members: user._id, template: false }))) return;
      leave(socket);
      socket.data.boardId = board;
      socket.join(`board:${board}`);
      if (!boards.has(board)) boards.set(board, new Map());
      const used = new Set(membersOf(board).map((m) => m.color));
      const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[boards.get(board).size % PALETTE.length];
      boards.get(board).set(socket.id, { id: socket.id, userId: String(user._id), name: user.name, username: user.username, color, focus: null });
      io.to(`board:${board}`).emit("presence", membersOf(board));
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
