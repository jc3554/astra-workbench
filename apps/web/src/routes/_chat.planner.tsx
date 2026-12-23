import { createFileRoute } from "@tanstack/react-router";
import { T } from "gt-react";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { isElectron } from "../env";
import { Planner } from "../components/astra/Planner";

export const Route = createFileRoute("/_chat/planner")({ component: PlannerRoute });
function PlannerRoute() {
  return (
    <SidebarInset role="main" className="h-dvh min-h-0 overflow-hidden">
      <WorkspacePageHeader electron={isElectron} className="border-b">
        <SidebarTrigger />
        <h1 className="text-sm font-medium">
          <T>Workbench</T>
        </h1>
      </WorkspacePageHeader>
      <Planner desktop />
    </SidebarInset>
  );
}
