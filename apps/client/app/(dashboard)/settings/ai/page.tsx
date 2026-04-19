"use client";

import { useMemo, useRef, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { SettingsLayout } from "@/components/settings-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  llmConfigControllerCreateConfigV1Mutation,
  llmConfigControllerDeleteConfigV1Mutation,
  llmConfigControllerListConfigsV1Options,
  llmConfigControllerListConfigsV1QueryKey,
  llmConfigControllerUpdateConfigV1Mutation,
} from "@/api/@tanstack/react-query.gen";
import type { CreateLlmConfigDto, LlmConfigResponseDto } from "@/api/types.gen";

type Provider = CreateLlmConfigDto["provider"];

const createConnectionFormSchema = z.object({
  provider: z.enum(["openai", "anthropic"]),
  description: z
    .string()
    .refine((val) => val.trim().length > 0, { message: "Description is required." }),
  apiKey: z.string().refine((val) => val.trim().length > 0, { message: "API key is required." }),
  isEnabled: z.boolean(),
});

const editConnectionFormSchema = z.object({
  description: z
    .string()
    .refine((val) => val.trim().length > 0, { message: "Description is required." }),
  isEnabled: z.boolean(),
});

type CreateConnectionFormValues = z.infer<typeof createConnectionFormSchema>;
type EditConnectionFormValues = z.infer<typeof editConnectionFormSchema>;

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong";
}

export default function AISettingsPage() {
  const queryClient = useQueryClient();
  const { data: configs = [], isLoading } = useQuery(llmConfigControllerListConfigsV1Options());
  const createMutation = useMutation(llmConfigControllerCreateConfigV1Mutation());
  const updateMutation = useMutation(llmConfigControllerUpdateConfigV1Mutation());

  const [editingId, setEditingId] = useState<string | null>(null);
  const editingIdRef = useRef(editingId);
  editingIdRef.current = editingId;

  const invalidateList = async () => {
    await queryClient.invalidateQueries({ queryKey: llmConfigControllerListConfigsV1QueryKey() });
  };

  const addConnectionForm = useForm({
    defaultValues: {
      provider: "openai",
      description: "",
      apiKey: "",
      isEnabled: true,
    } as CreateConnectionFormValues,
    validators: {
      onSubmit: createConnectionFormSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        await createMutation.mutateAsync({
          body: {
            provider: value.provider,
            description: value.description.trim(),
            apiKey: value.apiKey.trim(),
            isEnabled: value.isEnabled,
          },
        });
        await invalidateList();
        addConnectionForm.reset();
        toast.success("Connection added.");
      } catch (mutationError) {
        toast.error(getErrorMessage(mutationError));
      }
    },
  });

  const editConnectionForm = useForm({
    defaultValues: {
      description: "",
      isEnabled: true,
    } as EditConnectionFormValues,
    validators: {
      onSubmit: editConnectionFormSchema,
    },
    onSubmit: async ({ value }) => {
      const configId = editingId;
      if (!configId) {
        return;
      }

      try {
        await updateMutation.mutateAsync({
          path: { id: configId },
          body: {
            description: value.description.trim(),
            isEnabled: value.isEnabled,
          },
        });
        await invalidateList();
        setEditingId(null);
        editConnectionForm.reset();
        toast.success("Connection updated.");
      } catch (mutationError) {
        toast.error(getErrorMessage(mutationError));
      }
    },
  });

  const deleteMutation = useMutation({
    ...llmConfigControllerDeleteConfigV1Mutation(),
    onSuccess: async (_data, variables) => {
      await invalidateList();
      const deletedId = variables.path.id;
      if (editingIdRef.current === deletedId) {
        editConnectionForm.reset();
      }
      setEditingId((prev) => (prev === deletedId ? null : prev));
      toast.success("Connection deleted.");
    },
    onError: (mutationError) => {
      toast.error(getErrorMessage(mutationError));
    },
  });

  const deletingId = useMemo(() => {
    const path = deleteMutation.variables?.path;
    return path && typeof path === "object" && "id" in path && typeof path.id === "string"
      ? path.id
      : null;
  }, [deleteMutation.variables]);

  const startEdit = (config: LlmConfigResponseDto) => {
    setEditingId(config.id);
    editConnectionForm.setFieldValue("description", config.description);
    editConnectionForm.setFieldValue("isEnabled", config.isEnabled);
  };

  const cancelEdit = () => {
    setEditingId(null);
    editConnectionForm.reset();
  };

  return (
    <SettingsLayout>
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h1 className="text-2xl font-semibold">AI Settings</h1>
          <p className="text-muted-foreground">Manage multiple AI provider connections.</p>
        </div>

        <div className="rounded-md border p-4">
          <h2 className="mb-4 text-sm font-semibold">Add connection</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              addConnectionForm.handleSubmit();
            }}
          >
            <div className="grid gap-3 md:grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.5fr)_auto_auto] md:items-center">
              <addConnectionForm.Field name="description">
                {(field) => {
                  const showError = field.state.meta.errors.length > 0;
                  return (
                    <div className="flex min-w-0 flex-col gap-1">
                      <Input
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="Description"
                        aria-label="Description"
                        disabled={createMutation.isPending}
                      />
                      {showError && <FieldError errors={field.state.meta.errors} />}
                    </div>
                  );
                }}
              </addConnectionForm.Field>

              <addConnectionForm.Field name="provider">
                {(field) => (
                  <Select
                    value={field.state.value}
                    onValueChange={(value) => field.handleChange(value as Provider)}
                    disabled={createMutation.isPending}
                  >
                    <SelectTrigger className="h-10!">
                      <SelectValue placeholder="Provider" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="openai">OpenAI</SelectItem>
                      <SelectItem value="anthropic">Anthropic</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </addConnectionForm.Field>

              <addConnectionForm.Field name="apiKey">
                {(field) => {
                  const showError = field.state.meta.errors.length > 0;
                  return (
                    <div className="flex min-w-0 flex-col gap-1">
                      <Input
                        type="password"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        placeholder="API key"
                        aria-label="API key"
                        disabled={createMutation.isPending}
                      />
                      {showError && <FieldError errors={field.state.meta.errors} />}
                    </div>
                  );
                }}
              </addConnectionForm.Field>

              <addConnectionForm.Field name="isEnabled">
                {(field) => (
                  <div className="flex h-10 items-center gap-2">
                    <Switch
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(checked)}
                      disabled={createMutation.isPending}
                    />
                    <span className="text-sm">Enabled</span>
                  </div>
                )}
              </addConnectionForm.Field>

              <addConnectionForm.Subscribe
                selector={(state) => [state.canSubmit, state.isSubmitting]}
              >
                {([canSubmit, isSubmitting]) => (
                  <Button
                    type="submit"
                    className="h-10! shrink-0"
                    disabled={!canSubmit || isSubmitting || createMutation.isPending}
                  >
                    {createMutation.isPending || isSubmitting ? (
                      <>
                        <Spinner className="mr-2 size-4" />
                        Saving
                      </>
                    ) : (
                      "Add"
                    )}
                  </Button>
                )}
              </addConnectionForm.Subscribe>
            </div>
          </form>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Enabled</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center">
                    <div className="flex items-center justify-center py-6">
                      <Spinner className="size-5" />
                    </div>
                  </TableCell>
                </TableRow>
              ) : configs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                    No connections yet.
                  </TableCell>
                </TableRow>
              ) : (
                configs.map((config) => {
                  const isEditing = editingId === config.id;
                  return (
                    <TableRow key={config.id}>
                      <TableCell>
                        {isEditing ? (
                          <editConnectionForm.Field name="description">
                            {(field) => {
                              const showError = field.state.meta.errors.length > 0;
                              return (
                                <div className="flex min-w-0 flex-col gap-1">
                                  <Input
                                    value={field.state.value}
                                    onBlur={field.handleBlur}
                                    onChange={(e) => field.handleChange(e.target.value)}
                                    disabled={updateMutation.isPending}
                                  />
                                  {showError && <FieldError errors={field.state.meta.errors} />}
                                </div>
                              );
                            }}
                          </editConnectionForm.Field>
                        ) : (
                          config.description
                        )}
                      </TableCell>

                      <TableCell>
                        <Badge variant="secondary">{config.provider}</Badge>
                      </TableCell>

                      <TableCell>
                        {isEditing ? (
                          <editConnectionForm.Field name="isEnabled">
                            {(field) => (
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={field.state.value}
                                  onCheckedChange={(checked) => field.handleChange(checked)}
                                  disabled={updateMutation.isPending}
                                />
                                <span className="text-sm">{field.state.value ? "Yes" : "No"}</span>
                              </div>
                            )}
                          </editConnectionForm.Field>
                        ) : (
                          <span>{config.isEnabled ? "Yes" : "No"}</span>
                        )}
                      </TableCell>

                      <TableCell>{new Date(config.updatedAt).toLocaleString()}</TableCell>

                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex justify-end gap-2">
                            <editConnectionForm.Subscribe
                              selector={(state) => [state.canSubmit, state.isSubmitting]}
                            >
                              {([canSubmit, isSubmitting]) => (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => editConnectionForm.handleSubmit()}
                                  disabled={!canSubmit || isSubmitting || updateMutation.isPending}
                                >
                                  {updateMutation.isPending || isSubmitting ? "Saving..." : "Save"}
                                </Button>
                              )}
                            </editConnectionForm.Subscribe>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={cancelEdit}
                              disabled={updateMutation.isPending}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startEdit(config)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={deleteMutation.isPending && deletingId === config.id}
                              onClick={() => deleteMutation.mutate({ path: { id: config.id } })}
                            >
                              {deleteMutation.isPending && deletingId === config.id
                                ? "Deleting..."
                                : "Delete"}
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </SettingsLayout>
  );
}
