"use client";

import { useForm } from "@tanstack/react-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldLabel, FieldDescription, FieldError, FieldGroup } from "@/components/ui/field";
import { EyeIcon, EyeOffIcon, Trash2Icon, CheckCircleIcon, AlertCircleIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useLLMConfig, useDeleteLLMConfig, type LLMProvider } from "@/hooks/use-llm-config";
import { SubmitLLMConfigInput, useSubmitLLMConfig } from "@/hooks/use-submit-llm-config";

export function LLMConfigForm() {
  const { data: config, isLoading } = useLLMConfig();
  const submitMutation = useSubmitLLMConfig();
  const deleteMutation = useDeleteLLMConfig();

  const [showApiKey, setShowApiKey] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      provider: "openai",
      apiKey: "",
      description: "",
      isEnabled: true,
    } as SubmitLLMConfigInput["config"],
    onSubmit: async ({ value }) => {
      setSuccess(null);
      await submitMutation.mutateAsync({
        config: value,
        existingConfigId: config?.id,
      });
      setSuccess(
        config ? "Configuration updated successfully" : "Configuration created successfully",
      );
      form.setFieldValue("apiKey", "");
    },
  });

  useEffect(() => {
    if (!config) {
      return;
    }

    form.setFieldValue("provider", config.provider);
    form.setFieldValue("description", config.description ?? "");
    form.setFieldValue("isEnabled", config.isEnabled);
  }, [config]);

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete your LLM configuration?")) {
      return;
    }
    setSuccess(null);
    await deleteMutation.mutateAsync();
    setSuccess("Configuration deleted successfully");
    form.reset();
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center justify-center">
            <Spinner className="size-6" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>LLM Provider Configuration</CardTitle>
        <CardDescription>
          {config
            ? "Your LLM is configured. Update the settings below or test your connection."
            : "Set up your LLM provider to enable AI-powered features in Smart Todo."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            form.handleSubmit();
          }}
        >
          <FieldGroup className="gap-6">
            {submitMutation.isError && (
              <Alert variant="destructive">
                <AlertCircleIcon className="size-4" />
                <AlertDescription>
                  {submitMutation.error instanceof Error
                    ? submitMutation.error.message
                    : "An error occurred"}
                </AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert variant="default" className="border-green-500 text-green-700">
                <CheckCircleIcon className="size-4" />
                <AlertDescription>{success}</AlertDescription>
              </Alert>
            )}

            {/* Provider Selection */}
            <form.Field name="provider">
              {(field) => {
                const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>Provider</FieldLabel>
                    <Select
                      value={field.state.value ?? "openai"}
                      onValueChange={(v) => field.handleChange(v as LLMProvider)}
                      disabled={submitMutation.isPending}
                      required
                    >
                      <SelectTrigger id={field.name}>
                        <SelectValue placeholder="Select a provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="openai">OpenAI</SelectItem>
                        <SelectItem value="anthropic">Anthropic</SelectItem>
                      </SelectContent>
                    </Select>
                    {isInvalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>

            {/* API Key */}
            <form.Field name="apiKey">
              {(field) => {
                const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>
                      API Key
                      {config && (
                        <span className="text-muted-foreground ml-2">
                          (leave empty to keep existing)
                        </span>
                      )}
                    </FieldLabel>
                    <div className="relative">
                      <Input
                        id={field.name}
                        name={field.name}
                        type={showApiKey ? "text" : "password"}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder={config ? "••••••••••••••••" : "Enter your API key"}
                        className="pr-10"
                        disabled={submitMutation.isPending}
                        required={!config}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="absolute right-0 top-0 h-full px-3"
                        onClick={() => setShowApiKey(!showApiKey)}
                        disabled={submitMutation.isPending}
                      >
                        {showApiKey ? (
                          <EyeOffIcon className="size-4" />
                        ) : (
                          <EyeIcon className="size-4" />
                        )}
                      </Button>
                    </div>
                    <FieldDescription>
                      Your API key is encrypted and stored securely. We never share it with third
                      parties.
                    </FieldDescription>
                    {isInvalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>

            {/* Description */}
            <form.Field name="description">
              {(field) => {
                const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={field.name}>Description</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="e.g., Work Account, Personal Key"
                      disabled={submitMutation.isPending}
                    />
                    <FieldDescription>
                      A label to help you identify this configuration
                    </FieldDescription>
                    {isInvalid && <FieldError errors={field.state.meta.errors} />}
                  </Field>
                );
              }}
            </form.Field>

            {/* Enabled Toggle */}
            <form.Field name="isEnabled">
              {(field) => (
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <FieldLabel htmlFor={field.name}>Enable AI Features</FieldLabel>
                    <FieldDescription>
                      Turn off to disable AI-powered features temporarily
                    </FieldDescription>
                  </div>
                  <Switch
                    id={field.name}
                    checked={field.state.value ?? false}
                    onCheckedChange={(v) => field.handleChange(v)}
                    disabled={submitMutation.isPending}
                  />
                </div>
              )}
            </form.Field>

            {/* Actions */}
            <div className="flex items-center gap-4">
              <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
                {([canSubmit, isSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || submitMutation.isPending}
                  >
                    {submitMutation.isPending ? (
                      <>
                        <Spinner className="mr-2 size-4" />
                        {config ? "Updating..." : "Creating..."}
                      </>
                    ) : config ? (
                      "Update Configuration"
                    ) : (
                      "Save Configuration"
                    )}
                  </Button>
                )}
              </form.Subscribe>

              {config && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                >
                  {deleteMutation.isPending ? (
                    <>
                      <Spinner className="mr-2 size-4" />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2Icon className="mr-2 size-4" />
                      Delete Configuration
                    </>
                  )}
                </Button>
              )}
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
