import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/pages.css";
import "./styles/tile.css";
import "./styles/cover-wall.css";
import "./styles/overlays.css";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary fullWindow>
    <App />
  </ErrorBoundary>,
);
