"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SettingsLayout } from "@/components/settings-layout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { CreateLlmConfigDto, LlmConfigResponseDto, UpdateLlmConfigDto } from "@/api/types.gen";

type Provider = CreateLlmConfigDto["provider"];

type CreateFormState = {
  provider: Provider;
  description: string;
  apiKey: string;
  isEnabled: boolean;
};

type EditFormState = {
  description: string;
  isEnabled: boolean;
};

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
  const deleteMutation = useMutation(llmConfigControllerDeleteConfigV1Mutation());

  const [createForm, setCreateForm] = useState<CreateFormState>({
    provider: "openai",
    description: "",
    apiKey: "",
    isEnabled: true,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditFormState>({
    description: "",
    isEnabled: true,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deletingId = useMemo(() => {
    const path = deleteMutation.variables?.path;
    return path && typeof path === "object" && "id" in path && typeof path.id === "string"
      ? path.id
      : null;
  }, [deleteMutation.variables]);

  const invalidateList = async () => {
    await queryClient.invalidateQueries({ queryKey: llmConfigControllerListConfigsV1QueryKey() });
  };

  const startEdit = (config: LlmConfigResponseDto) => {
    setEditingId(config.id);
    setEditForm({
      description: config.description,
      isEnabled: config.isEnabled,
    });
    setMessage(null);
    setError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({
      description: "",
      isEnabled: true,
    });
  };

  const handleCreate = async () => {
    const description = createForm.description.trim();
    const apiKey = createForm.apiKey.trim();

    if (!description) {
      setError("Description is required.");
      return;
    }

    if (!apiKey) {
      setError("API key is required.");
      return;
    }

    setError(null);
    setMessage(null);

    try {
      await createMutation.mutateAsync({
        body: {
          provider: createForm.provider,
          description,
          apiKey,
          isEnabled: createForm.isEnabled,
        },
      });
      await invalidateList();
      setCreateForm({
        provider: "openai",
        description: "",
        apiKey: "",
        isEnabled: true,
      });
      setMessage("Connection added.");
    } catch (mutationError) {
      setError(getErrorMessage(mutationError));
    }
  };

  const handleUpdate = async (configId: string) => {
    const description = editForm.description.trim();

    if (!description) {
      setError("Description is required.");
      return;
    }

    setError(null);
    setMessage(null);

    const body: UpdateLlmConfigDto = {
      description,
      isEnabled: editForm.isEnabled,
    };

    try {
      await updateMutation.mutateAsync({
        path: { id: configId },
        body,
      });
      await invalidateList();
      setEditingId(null);
      setMessage("Connection updated.");
    } catch (mutationError) {
      setError(getErrorMessage(mutationError));
    }
  };

  const handleDelete = async (configId: string) => {
    setError(null);
    setMessage(null);

    try {
      await deleteMutation.mutateAsync({ path: { id: configId } });
      await invalidateList();
      if (editingId === configId) {
        setEditingId(null);
      }
      setMessage("Connection deleted.");
    } catch (mutationError) {
      setError(getErrorMessage(mutationError));
    }
  };

  return (
    <SettingsLayout>
      <div className="flex flex-col gap-6 p-6">
        <div>
          <h1 className="text-2xl font-semibold">AI Settings</h1>
          <p className="text-muted-foreground">Manage multiple AI provider connections.</p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {message && (
          <Alert>
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}

        <div className="rounded-md border p-4">
          <h2 className="mb-4 text-sm font-semibold">Add connection</h2>
          <div className="grid gap-3 md:grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_minmax(220px,1.5fr)_auto_auto] md:items-end">
            <Input
              value={createForm.description}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Description"
              aria-label="Description"
              disabled={createMutation.isPending}
            />

            <Select
              value={createForm.provider}
              onValueChange={(value) =>
                setCreateForm((prev) => ({ ...prev, provider: value as Provider }))
              }
              disabled={createMutation.isPending}
            >
              <SelectTrigger>
                <SelectValue placeholder="Provider" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="openai">OpenAI</SelectItem>
                <SelectItem value="anthropic">Anthropic</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="password"
              value={createForm.apiKey}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, apiKey: e.target.value }))}
              placeholder="API key"
              aria-label="API key"
              disabled={createMutation.isPending}
            />

            <div className="flex items-center gap-2">
              <Switch
                checked={createForm.isEnabled}
                onCheckedChange={(checked) =>
                  setCreateForm((prev) => ({ ...prev, isEnabled: checked }))
                }
                disabled={createMutation.isPending}
              />
              <span className="text-sm">Enabled</span>
            </div>

            <Button type="button" onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Spinner className="mr-2 size-4" />
                  Saving
                </>
              ) : (
                "Add"
              )}
            </Button>
          </div>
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
                          <Input
                            value={editForm.description}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, description: e.target.value }))
                            }
                            disabled={updateMutation.isPending}
                          />
                        ) : (
                          config.description
                        )}
                      </TableCell>

                      <TableCell>
                        <Badge variant="secondary">{config.provider}</Badge>
                      </TableCell>

                      <TableCell>
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={editForm.isEnabled}
                              onCheckedChange={(checked) =>
                                setEditForm((prev) => ({ ...prev, isEnabled: checked }))
                              }
                              disabled={updateMutation.isPending}
                            />
                            <span className="text-sm">{editForm.isEnabled ? "Yes" : "No"}</span>
                          </div>
                        ) : (
                          <span>{config.isEnabled ? "Yes" : "No"}</span>
                        )}
                      </TableCell>

                      <TableCell>{new Date(config.updatedAt).toLocaleString()}</TableCell>

                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleUpdate(config.id)}
                              disabled={updateMutation.isPending}
                            >
                              {updateMutation.isPending ? "Saving..." : "Save"}
                            </Button>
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
                              onClick={() => handleDelete(config.id)}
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
