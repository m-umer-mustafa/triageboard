// Presence: who is looking at which board, and what they are hovering or dragging.
const PALETTE = ["#6e8bff", "#ff5c7a", "#4dd4ac", "#ffb547", "#c77dff", "#5ec8ff", "#ff8a5c"];

export function attachRealtime(io) {
  const boards = new Map(); // boardId -> Map(socketId -> member)
  const membersOf = (id) => [...(boards.get(id)?.values() ?? [])];

  io.on("connection", (socket) => {
    let boardId = null;

    socket.on("board:join", ({ board, name }) => {
      if (typeof board !== "string" || !/^[a-f0-9]{24}$/.test(board)) return;
      boardId = board;
      socket.join(`board:${board}`);
      if (!boards.has(board)) boards.set(board, new Map());
      const used = new Set(membersOf(board).map((m) => m.color));
      const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[boards.get(board).size % PALETTE.length];
      boards.get(board).set(socket.id, { id: socket.id, name: String(name || "Guest").slice(0, 30), color, focus: null });
      io.to(`board:${board}`).emit("presence", membersOf(board));
    });

    // Which issue someone is dragging or has open, so others see a coloured ring on it.
    socket.on("focus", (issueId) => {
      const m = boardId && boards.get(boardId)?.get(socket.id);
      if (!m) return;
      m.focus = typeof issueId === "string" ? issueId.slice(0, 24) : null;
      socket.to(`board:${boardId}`).emit("presence", membersOf(boardId));
    });

    socket.on("disconnect", () => {
      if (!boardId) return;
      boards.get(boardId)?.delete(socket.id);
      io.to(`board:${boardId}`).emit("presence", membersOf(boardId));
    });
  });
}
