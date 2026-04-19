import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function SiteHeader() {
  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b border-border/50 backdrop-blur-sm bg-background/95 transition-all ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-6 lg:gap-3 lg:px-8">
        <SidebarTrigger className="-ml-1 transition-colors hover:bg-muted" />
        <Separator orientation="vertical" className="mx-2 h-5 data-vertical:self-auto" />
        <h1 className="text-lg font-heading font-semibold tracking-tight">Dashboard</h1>
      </div>
    </header>
  );
}
