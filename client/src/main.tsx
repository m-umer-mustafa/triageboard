import { StrictMode, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import "./index.css";
import BoardPage from "./pages/BoardPage";
import HomePage from "./pages/HomePage";
import Welcome from "./pages/Welcome";
import { session } from "./lib/api";
import { installAiKeyFetch } from "./lib/aiKey";

installAiKeyFetch();

function App() {
  const key = useSyncExternalStore(session.subscribe, session.key);
  if (!key) return <Welcome />;
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/p/:id" element={<BoardPage key={key} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
