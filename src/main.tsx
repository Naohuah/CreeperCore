import { createRoot } from "react-dom/client";

import App from "./App";
import { ErrorBoundary } from "./app/ErrorBoundary";
import "./design/tokens.css";
import "./design/base.css";
import "./design/motion.css";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary fullWindow>
    <App />
  </ErrorBoundary>,
);
