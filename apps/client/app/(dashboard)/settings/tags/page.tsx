"use client";

import { SettingsLayout } from "@/components/settings-layout";
import { TagsManager } from "@/components/tags-manager";

export default function TagsSettingsPage() {
  return (
    <SettingsLayout>
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h1 className="text-2xl font-semibold">Tag Settings</h1>
          <p className="text-muted-foreground">Create and manage tags for your tasks</p>
        </div>
        <TagsManager />
      </div>
    </SettingsLayout>
  );
}
