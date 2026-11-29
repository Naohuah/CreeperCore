import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/pages.css";
import "./styles/overlays.css";
import "./styles/refresh.css";
import "./styles/ui.css";

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary fullWindow>
    <App />
  </ErrorBoundary>,
);
