import { Metadata } from "next";
import { SettingsLayout } from "@/components/settings-layout";

export const metadata: Metadata = {
  title: "Settings - Smart Todo",
  description: "Manage your Smart Todo settings",
};

export default function SettingsPage() {
  return (
    <SettingsLayout>
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h1 className="text-2xl font-semibold">Settings</h1>
          <p className="text-muted-foreground">Manage your account and application settings</p>
        </div>
        <div className="text-muted-foreground">
          Select a settings category from the sidebar to get started.
        </div>
      </div>
    </SettingsLayout>
  );
}
