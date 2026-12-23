import "./i18n/initializeI18n";
import { GTProvider } from "gt-react";
import "@fontsource-variable/inter";
import "./index.css";
import { createRoot } from "react-dom/client";
import { Planner } from "./components/astra/Planner";
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <GTProvider>
      <Planner desktop={false} />
    </GTProvider>,
  );
