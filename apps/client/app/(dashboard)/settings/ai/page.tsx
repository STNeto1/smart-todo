"use client";

import { LLMConfigForm } from "@/components/llm-config-form";
import { SettingsLayout } from "@/components/settings-layout";

export default function AISettingsPage() {
  return (
    <SettingsLayout>
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h1 className="text-2xl font-semibold">AI Settings</h1>
          <p className="text-muted-foreground">
            Configure your LLM provider to enable AI-powered features
          </p>
        </div>
        <LLMConfigForm />
      </div>
    </SettingsLayout>
  );
}
