"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  tagsControllerCreateV1Mutation,
  tagsControllerFindAllV1Options,
  tagsControllerFindAllV1QueryKey,
  tagsControllerRemoveV1Mutation,
  tagsControllerUpdateV1Mutation,
} from "@/api/@tanstack/react-query.gen";
import type { TagResponseDto } from "@/api/types.gen";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { CheckCircleIcon, PencilIcon, TagIcon, Trash2Icon, XCircleIcon } from "lucide-react";

const MAX_TAG_LENGTH = 50;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0) {
      return message;
    }
    if (Array.isArray(message)) {
      const joined = message
        .filter((item): item is string => typeof item === "string")
        .join(", ")
        .trim();
      if (joined.length > 0) {
        return joined;
      }
    }
  }

  return "An unexpected error occurred";
}

export function TagsManager() {
  const queryClient = useQueryClient();
  const { data: tags, isLoading } = useQuery(tagsControllerFindAllV1Options());

  const createMutation = useMutation(tagsControllerCreateV1Mutation());
  const updateMutation = useMutation(tagsControllerUpdateV1Mutation());
  const removeMutation = useMutation(tagsControllerRemoveV1Mutation());

  const [newTagName, setNewTagName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const invalidateTags = async () => {
    await queryClient.invalidateQueries({
      queryKey: tagsControllerFindAllV1QueryKey(),
    });
  };

  const normalizedNewTag = newTagName.trim();
  const canCreate =
    normalizedNewTag.length > 0 &&
    normalizedNewTag.length <= MAX_TAG_LENGTH &&
    !createMutation.isPending;

  const activeError = createMutation.error ?? updateMutation.error ?? removeMutation.error ?? null;

  const handleCreate = async () => {
    setSuccessMessage(null);
    if (!canCreate) {
      return;
    }

    await createMutation.mutateAsync({
      body: {
        name: normalizedNewTag,
      },
    });

    setNewTagName("");
    setSuccessMessage(`Created tag \"${normalizedNewTag}\"`);
    await invalidateTags();
  };

  const startEditing = (tag: TagResponseDto) => {
    setEditingId(tag.id);
    setEditingName(tag.name);
    setSuccessMessage(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingName("");
  };

  const handleRename = async (tagId: string) => {
    const nextName = editingName.trim();
    if (!nextName || nextName.length > MAX_TAG_LENGTH) {
      return;
    }

    setSuccessMessage(null);
    await updateMutation.mutateAsync({
      path: { id: tagId },
      body: { name: nextName },
    });

    setSuccessMessage(`Updated tag to \"${nextName}\"`);
    cancelEditing();
    await invalidateTags();
  };

  const handleDelete = async (tag: TagResponseDto) => {
    if (!confirm(`Delete tag \"${tag.name}\"?`)) {
      return;
    }

    setSuccessMessage(null);
    await removeMutation.mutateAsync({
      path: { id: tag.id },
    });

    setSuccessMessage(`Deleted tag \"${tag.name}\"`);
    if (editingId === tag.id) {
      cancelEditing();
    }
    await invalidateTags();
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
        <CardTitle className="flex items-center gap-2">
          <TagIcon className="size-5" />
          Manage Tags
        </CardTitle>
        <CardDescription>Create, rename, and delete tags to organize your tasks.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {activeError && (
          <Alert variant="destructive">
            <XCircleIcon className="size-4" />
            <AlertDescription>{getErrorMessage(activeError)}</AlertDescription>
          </Alert>
        )}

        {successMessage && (
          <Alert>
            <CheckCircleIcon className="size-4" />
            <AlertDescription>{successMessage}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            placeholder="Add a new tag"
            maxLength={MAX_TAG_LENGTH}
            disabled={createMutation.isPending}
          />
          <Button onClick={handleCreate} disabled={!canCreate}>
            {createMutation.isPending ? (
              <>
                <Spinner className="mr-2 size-4" />
                Creating...
              </>
            ) : (
              "Create Tag"
            )}
          </Button>
        </div>

        <div className="space-y-3">
          {!tags || tags.length === 0 ? (
            <div className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
              No tags yet. Add your first tag above.
            </div>
          ) : (
            tags.map((tag) => {
              const isEditing = editingId === tag.id;
              const isMutating = updateMutation.isPending || removeMutation.isPending;
              const nextName = editingName.trim();
              const canSave =
                nextName.length > 0 && nextName.length <= MAX_TAG_LENGTH && !isMutating;

              return (
                <div
                  key={tag.id}
                  className="bg-card flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  {isEditing ? (
                    <Input
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={MAX_TAG_LENGTH}
                      disabled={isMutating}
                    />
                  ) : (
                    <div className="flex items-center gap-3">
                      <Badge variant="secondary">{tag.name}</Badge>
                      <span className="text-muted-foreground text-xs">
                        Created {new Date(tag.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {isEditing ? (
                      <>
                        <Button size="sm" onClick={() => handleRename(tag.id)} disabled={!canSave}>
                          {updateMutation.isPending ? "Saving..." : "Save"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={cancelEditing}
                          disabled={isMutating}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => startEditing(tag)}
                          disabled={isMutating}
                        >
                          <PencilIcon className="mr-1 size-3.5" />
                          Rename
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDelete(tag)}
                          disabled={isMutating}
                        >
                          {removeMutation.isPending ? (
                            "Deleting..."
                          ) : (
                            <>
                              <Trash2Icon className="mr-1 size-3.5" />
                              Delete
                            </>
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}
