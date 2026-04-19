"use client";

import { useMemo, useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  llmConfigControllerListConfigsV1Options,
  todosControllerCreateCommentV1Mutation,
  tagsControllerFindAllV1Options,
  tagsControllerFindAllV1QueryKey,
  todosControllerCreateV1Mutation,
  todosControllerFindActivityV1Options,
  todosControllerFindActivityV1QueryKey,
  todosControllerGenerateAsyncV1Mutation,
  todosControllerGenerateSyncV1Mutation,
  todosControllerRemoveCommentV1Mutation,
  todosControllerRemoveV1Mutation,
  todosControllerUpdateCommentV1Mutation,
  todosControllerUpdateV1Mutation,
} from "@/api/@tanstack/react-query.gen";
import { client } from "@/api/client.gen";
import {
  zCreateTodoCommentDto,
  zCreateTodoDto,
  zUpdateTodoCommentDto,
  zUpdateTodoDto,
} from "@/api/zod.gen";
import type {
  GenerateTodosSyncResponseDto,
  LlmConfigResponseDto,
  TodoActivityItemDto,
  TodoResponseDto,
} from "@/api/types.gen";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircleIcon, PencilIcon, SparklesIcon, Trash2Icon, XCircleIcon } from "lucide-react";
import { z } from "zod";

const MAX_TODO_TITLE_LENGTH = 200;
const MAX_TODO_COMMENT_LENGTH = 1000;

type GenerationSource = TodoResponseDto["generationSource"];
type GenerationMode = "async" | "sync";

type ActiveModelsItem = {
  connectionId: string;
  provider: "openai" | "anthropic";
  ok: boolean;
  models: string[];
  error?: string;
};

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

function sourceLabel(source: GenerationSource): string {
  return source === "ai" ? "AI" : "Manual";
}

function toggleTagSelection(current: string[], tagId: string): string[] {
  return current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId];
}

export function TodoManager() {
  const queryClient = useQueryClient();
  const { data: llmConfigs, isLoading: isLoadingLlmConfigs } = useQuery(
    llmConfigControllerListConfigsV1Options(),
  );
  const {
    data: activeModels,
    isLoading: isLoadingActiveModels,
    error: activeModelsQueryError,
  } = useQuery({
    queryKey: ["llm", "active-models"],
    queryFn: async () => {
      const response = await client.get({ url: "/api/v1/llm/configs/active-models" });

      if (response.error) {
        throw response.error;
      }

      return (response.data as ActiveModelsItem[]) ?? [];
    },
  });
  const { data: activityFeed, isLoading: isLoadingActivity } = useQuery({
    ...todosControllerFindActivityV1Options(),
    refetchInterval: (query) => {
      const rows = query.state.data as TodoActivityItemDto[] | undefined;
      if (!rows?.length) {
        return false;
      }
      const hasPending = rows.some(
        (row) =>
          row.kind === "generation_job" &&
          row.generationJob &&
          (row.generationJob.status === "queued" || row.generationJob.status === "running"),
      );
      return hasPending ? 3000 : false;
    },
  });
  const { data: tags, isLoading: isLoadingTags } = useQuery({
    ...tagsControllerFindAllV1Options(),
    // initialData: [],
  });

  const _activity = activityFeed ?? [];
  const _tags = tags ?? [];

  const createMutation = useMutation(todosControllerCreateV1Mutation());
  const updateMutation = useMutation(todosControllerUpdateV1Mutation());
  const removeMutation = useMutation(todosControllerRemoveV1Mutation());
  const createCommentMutation = useMutation(todosControllerCreateCommentV1Mutation());
  const updateCommentMutation = useMutation(todosControllerUpdateCommentV1Mutation());
  const removeCommentMutation = useMutation(todosControllerRemoveCommentV1Mutation());
  const generateAsyncMutation = useMutation(todosControllerGenerateAsyncV1Mutation());
  const generateSyncMutation = useMutation(todosControllerGenerateSyncV1Mutation());

  const [editingId, setEditingId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSources, setCommentSources] = useState<Record<string, GenerationSource>>({});
  const [editingComment, setEditingComment] = useState<{
    todoId: string;
    commentId: string;
  } | null>(null);
  const [editingCommentContent, setEditingCommentContent] = useState("");
  const [editingCommentSource, setEditingCommentSource] = useState<GenerationSource>("manual");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [manualErrorMessage, setManualErrorMessage] = useState<string | null>(null);
  const [generationMode, setGenerationMode] = useState<GenerationMode>("async");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiConnectionId, setAiConnectionId] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [aiCount, setAiCount] = useState("3");

  const activeError =
    createMutation.error ??
    updateMutation.error ??
    removeMutation.error ??
    createCommentMutation.error ??
    updateCommentMutation.error ??
    removeCommentMutation.error ??
    generateAsyncMutation.error ??
    generateSyncMutation.error ??
    null;

  const activeModelsError = activeModelsQueryError ? getErrorMessage(activeModelsQueryError) : null;
  const activeErrorMessage =
    manualErrorMessage ?? (activeError ? getErrorMessage(activeError) : null);

  const invalidateActivity = async () => {
    await queryClient.invalidateQueries({
      queryKey: todosControllerFindActivityV1QueryKey(),
    });
  };

  const invalidateTags = async () => {
    await queryClient.invalidateQueries({
      queryKey: tagsControllerFindAllV1QueryKey(),
    });
  };

  const createForm = useForm({
    defaultValues: {
      title: "",
      generationSource: "manual" as GenerationSource,
      tagIds: [] as string[],
    } as z.infer<typeof zCreateTodoDto>,
    validators: {
      onSubmit: zCreateTodoDto,
    },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync({
        body: {
          title: value.title.trim(),
          generationSource: value.generationSource,
          tagIds: value.tagIds,
        },
      });

      setSuccessMessage(`Created todo \"${value.title}\"`);
      createForm.reset();
      await invalidateActivity();
    },
  });

  const editForm = useForm({
    defaultValues: {
      title: "",
      generationSource: "manual" as GenerationSource,
      tagIds: [] as string[],
    } as z.infer<typeof zUpdateTodoDto>,
    validators: {
      onSubmit: zUpdateTodoDto,
    },
    onSubmit: async ({ value }) => {
      if (!editingId) {
        return;
      }

      setSuccessMessage(null);
      await updateMutation.mutateAsync({
        path: { id: editingId },
        body: {
          title: value.title,
          generationSource: value.generationSource,
          tagIds: value.tagIds,
        },
      });

      setSuccessMessage(`Updated todo \"${value.title}\"`);
      setEditingId(null);
      editForm.reset();
      await invalidateActivity();
    },
  });

  const stats = useMemo(() => {
    const todoRows = _activity
      .filter((item): item is TodoActivityItemDto & { kind: "todo"; todo: TodoResponseDto } => {
        return item.kind === "todo" && Boolean(item.todo);
      })
      .map((item) => item.todo);
    const completed = todoRows.filter((item) => item.isCompleted).length;
    return {
      total: todoRows.length,
      completed,
      inProgress: todoRows.length - completed,
    };
  }, [_activity]);

  const enabledConnections = useMemo(
    () => (llmConfigs ?? []).filter((config) => config.isEnabled),
    [llmConfigs],
  );

  const activeModelsByConnection = useMemo(() => {
    return new Map((activeModels ?? []).map((item) => [item.connectionId, item]));
  }, [activeModels]);

  const selectedConnectionModels = aiConnectionId
    ? (activeModelsByConnection.get(aiConnectionId)?.models ?? [])
    : [];
  const selectedConnection = aiConnectionId
    ? (enabledConnections.find((connection) => connection.id === aiConnectionId) ?? null)
    : null;
  const selectedConnectionStatus = aiConnectionId
    ? (activeModelsByConnection.get(aiConnectionId) ?? null)
    : null;

  const isGenerating = generateSyncMutation.isPending || generateAsyncMutation.isPending;

  const canGenerateSync =
    aiPrompt.trim().length > 0 &&
    aiConnectionId.length > 0 &&
    aiModel.length > 0 &&
    selectedConnectionStatus?.ok === true &&
    selectedConnectionModels.includes(aiModel) &&
    !isGenerating;

  const startEditing = (todo: TodoResponseDto) => {
    setEditingId(todo.id);
    editForm.setFieldValue("title", todo.title);
    editForm.setFieldValue("generationSource", todo.generationSource);
    editForm.setFieldValue(
      "tagIds",
      todo.tags.map((item) => item.id),
    );
    setSuccessMessage(null);
    setManualErrorMessage(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    editForm.reset();
  };

  const handleToggleCompleted = async (todo: TodoResponseDto, checked: boolean) => {
    setSuccessMessage(null);
    setManualErrorMessage(null);
    await updateMutation.mutateAsync({
      path: { id: todo.id },
      body: {
        isCompleted: checked,
      },
    });

    setSuccessMessage(`Marked \"${todo.title}\" as ${checked ? "completed" : "in progress"}`);
    await invalidateActivity();
  };

  const handleDelete = async (todo: TodoResponseDto) => {
    if (!confirm(`Delete todo \"${todo.title}\"?`)) {
      return;
    }

    setSuccessMessage(null);
    await removeMutation.mutateAsync({
      path: { id: todo.id },
    });

    setSuccessMessage(`Deleted todo \"${todo.title}\"`);
    if (editingId === todo.id) {
      cancelEditing();
    }
    await invalidateActivity();
  };

  const handleCreateComment = async (todo: TodoResponseDto) => {
    const content = (commentDrafts[todo.id] ?? "").trim();
    const generationSource = commentSources[todo.id] ?? "manual";

    const parsed = zCreateTodoCommentDto.safeParse({ content, generationSource });
    if (!parsed.success) {
      return;
    }

    setSuccessMessage(null);
    await createCommentMutation.mutateAsync({
      path: { id: todo.id },
      body: parsed.data,
    });

    setCommentDrafts((current) => ({
      ...current,
      [todo.id]: "",
    }));
    setCommentSources((current) => ({
      ...current,
      [todo.id]: "manual",
    }));
    setSuccessMessage(`Added comment to "${todo.title}"`);
    await invalidateActivity();
  };

  const startEditingComment = (todoId: string, comment: TodoResponseDto["comments"][number]) => {
    setEditingComment({ todoId, commentId: comment.id });
    setEditingCommentContent(comment.content);
    setEditingCommentSource(comment.generationSource);
    setSuccessMessage(null);
  };

  const cancelEditingComment = () => {
    setEditingComment(null);
    setEditingCommentContent("");
    setEditingCommentSource("manual");
  };

  const handleUpdateComment = async (todo: TodoResponseDto) => {
    if (!editingComment || editingComment.todoId !== todo.id) {
      return;
    }

    const parsed = zUpdateTodoCommentDto.safeParse({
      content: editingCommentContent.trim(),
      generationSource: editingCommentSource,
    });

    if (!parsed.success) {
      return;
    }

    setSuccessMessage(null);
    await updateCommentMutation.mutateAsync({
      path: { id: todo.id, commentId: editingComment.commentId },
      body: parsed.data,
    });

    setSuccessMessage(`Updated comment on "${todo.title}"`);
    cancelEditingComment();
    await invalidateActivity();
  };

  const handleDeleteComment = async (
    todo: TodoResponseDto,
    comment: TodoResponseDto["comments"][number],
  ) => {
    if (!confirm("Delete this comment?")) {
      return;
    }

    setSuccessMessage(null);
    await removeCommentMutation.mutateAsync({
      path: { id: todo.id, commentId: comment.id },
    });

    if (editingComment?.commentId === comment.id) {
      cancelEditingComment();
    }
    setSuccessMessage(`Deleted comment from "${todo.title}"`);
    await invalidateActivity();
  };

  const handleConnectionChange = (connectionId: string | null) => {
    setAiConnectionId(connectionId ?? "");
    setAiModel("");
  };

  const handleGenerateSync = async () => {
    const normalizedPrompt = aiPrompt.trim();
    const selectedCount = Number.parseInt(aiCount, 10);

    if (!canGenerateSync || Number.isNaN(selectedCount)) {
      return;
    }

    setSuccessMessage(null);
    const response = (await generateSyncMutation.mutateAsync({
      body: {
        prompt: normalizedPrompt,
        connectionId: aiConnectionId,
        model: aiModel,
        count: selectedCount,
      },
    })) as GenerateTodosSyncResponseDto;

    setSuccessMessage(`Generated ${response.todos.length} todo(s) with ${response.model}`);
    setAiPrompt("");
    await Promise.all([invalidateActivity(), invalidateTags()]);
  };

  const handleGenerateAsync = async () => {
    const normalizedPrompt = aiPrompt.trim();
    const selectedCount = Number.parseInt(aiCount, 10);

    if (!canGenerateSync || Number.isNaN(selectedCount)) {
      return;
    }

    setSuccessMessage(null);
    setManualErrorMessage(null);

    try {
      const queuedJob = await generateAsyncMutation.mutateAsync({
        body: {
          prompt: normalizedPrompt,
          connectionId: aiConnectionId,
          model: aiModel,
          count: selectedCount,
        },
      });

      setSuccessMessage(`Queued generation job #${queuedJob.jobId}`);
      setAiPrompt("");
      await invalidateActivity();
    } catch (error) {
      setManualErrorMessage(getErrorMessage(error));
    }
  };

  const handleGenerate = async () => {
    if (generationMode === "async") {
      await handleGenerateAsync();
      return;
    }

    await handleGenerateSync();
  };

  if (isLoadingActivity || isLoadingTags || isLoadingLlmConfigs || isLoadingActiveModels) {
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
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Todos</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Completed</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.completed}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">In Progress</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.inProgress}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Todo List</CardTitle>
          <CardDescription>
            Create, complete, edit, and organize your tasks with tags.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {activeErrorMessage && (
            <Alert variant="destructive">
              <XCircleIcon className="size-4" />
              <AlertDescription>{activeErrorMessage}</AlertDescription>
            </Alert>
          )}

          {successMessage && (
            <Alert>
              <CheckCircleIcon className="size-4" />
              <AlertDescription>{successMessage}</AlertDescription>
            </Alert>
          )}

          <form
            className="rounded-md border p-4 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              createForm.handleSubmit();
            }}
          >
            <h3 className="text-sm font-medium">Add Todo</h3>
            <div className="flex flex-col gap-3 lg:flex-row">
              <createForm.Field name="title">
                {(field) => (
                  <Input
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    placeholder="What needs to be done?"
                    maxLength={MAX_TODO_TITLE_LENGTH}
                    disabled={createMutation.isPending}
                    className="flex-1"
                  />
                )}
              </createForm.Field>

              <createForm.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
                {([canSubmit, isSubmitting]) => (
                  <Button
                    type="submit"
                    disabled={!canSubmit || isSubmitting || createMutation.isPending}
                    className="lg:w-40"
                  >
                    {createMutation.isPending ? (
                      <>
                        <Spinner className="mr-2 size-4" />
                        Creating...
                      </>
                    ) : (
                      "Create Todo"
                    )}
                  </Button>
                )}
              </createForm.Subscribe>
            </div>

            <createForm.Field name="tagIds">
              {(field) => (
                <div className="space-y-2">
                  <p className="text-muted-foreground text-xs">Tags</p>
                  {(tags ?? []).length === 0 ? (
                    <p className="text-muted-foreground text-sm">No tags available yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {_tags.map((tag) => {
                        const selected = field.state.value?.includes(tag.id) ?? false;
                        return (
                          <Button
                            key={tag.id}
                            size="sm"
                            variant={selected ? "default" : "outline"}
                            onClick={() =>
                              field.handleChange(
                                toggleTagSelection(field.state.value ?? [], tag.id),
                              )
                            }
                            type="button"
                            disabled={createMutation.isPending}
                          >
                            {tag.name}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </createForm.Field>
          </form>

          <div className="rounded-md border p-4 space-y-3">
            <h3 className="text-sm font-medium">AI Generate</h3>
            <p className="text-muted-foreground text-xs">
              Generates and persists todos, tags, and comments from your prompt.
            </p>

            {activeModelsError && (
              <Alert variant="destructive">
                <XCircleIcon className="size-4" />
                <AlertDescription>{activeModelsError}</AlertDescription>
              </Alert>
            )}

            <Textarea
              value={aiPrompt}
              onChange={(event) => setAiPrompt(event.target.value)}
              placeholder="Describe what you need to get done"
              maxLength={2000}
              disabled={isGenerating}
            />

            <div className="space-y-1.5">
              <p className="text-muted-foreground text-xs">Generation Mode</p>
              <Select
                value={generationMode}
                onValueChange={(value) => setGenerationMode((value ?? "async") as GenerationMode)}
                disabled={isGenerating}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="async">Async (Recommended)</SelectItem>
                  <SelectItem value="sync">Sync</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <p className="text-muted-foreground text-xs">Connection</p>
                <Select
                  value={aiConnectionId}
                  onValueChange={handleConnectionChange}
                  disabled={isGenerating || enabledConnections.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select connection">
                      {selectedConnection?.description}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {enabledConnections.map((connection: LlmConfigResponseDto) => (
                      <SelectItem key={connection.id} value={connection.id}>
                        {connection.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <p className="text-muted-foreground text-xs">Model</p>
                <Select
                  value={aiModel}
                  onValueChange={(value) => setAiModel(value ?? "")}
                  disabled={
                    isGenerating ||
                    !aiConnectionId ||
                    selectedConnectionStatus?.ok !== true ||
                    selectedConnectionModels.length === 0
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select model" />
                  </SelectTrigger>
                  <SelectContent>
                    {selectedConnectionModels.map((modelName) => (
                      <SelectItem key={modelName} value={modelName}>
                        {modelName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <p className="text-muted-foreground text-xs">Count</p>
                <Select
                  value={aiCount}
                  onValueChange={(value) => setAiCount(value ?? "3")}
                  disabled={isGenerating}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1</SelectItem>
                    <SelectItem value="2">2</SelectItem>
                    <SelectItem value="3">3</SelectItem>
                    <SelectItem value="4">4</SelectItem>
                    <SelectItem value="5">5</SelectItem>
                    <SelectItem value="6">6</SelectItem>
                    <SelectItem value="7">7</SelectItem>
                    <SelectItem value="8">8</SelectItem>
                    <SelectItem value="9">9</SelectItem>
                    <SelectItem value="10">10</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {aiConnectionId && selectedConnectionStatus?.ok === false && (
              <p className="text-destructive text-xs">
                Cannot generate for this connection:{" "}
                {selectedConnectionStatus.error ?? "Unable to list models"}
              </p>
            )}

            {enabledConnections.length === 0 && (
              <p className="text-muted-foreground text-xs">
                No enabled AI connections. Add one in Settings - AI.
              </p>
            )}

            <div className="flex justify-end">
              <Button onClick={handleGenerate} disabled={!canGenerateSync}>
                {isGenerating ? (
                  <>
                    <Spinner className="mr-2 size-4" />
                    {generationMode === "async" ? "Queueing..." : "Generating..."}
                  </>
                ) : generationMode === "async" ? (
                  "Generate (Async)"
                ) : (
                  "Generate (Sync)"
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {_activity.length === 0 ? (
              <div className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
                No todos or generation jobs yet. Create a todo or generate with AI above.
              </div>
            ) : (
              _activity.map((item) => {
                if (item.kind === "generation_job" && item.generationJob) {
                  const job = item.generationJob;
                  return (
                    <div
                      key={`job-${job.id}`}
                      className="rounded-md border border-dashed bg-muted/30 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <SparklesIcon className="size-4" />
                        <span className="text-sm font-medium">AI generation</span>
                        <Badge variant={job.status === "failed" ? "destructive" : "secondary"}>
                          {job.status}
                        </Badge>
                        {(job.status === "queued" || job.status === "running") && (
                          <Spinner className="size-4" />
                        )}
                      </div>
                      <p className="text-muted-foreground text-xs line-clamp-3">{job.prompt}</p>
                      <p className="text-muted-foreground text-xs">
                        {job.model} · {job.count} todo(s) ·{" "}
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                      {job.error ? (
                        <Alert variant="destructive">
                          <XCircleIcon className="size-4" />
                          <AlertDescription>{job.error}</AlertDescription>
                        </Alert>
                      ) : null}
                    </div>
                  );
                }

                if (item.kind !== "todo" || !item.todo) {
                  return null;
                }

                const todo = item.todo;
                const isEditing = editingId === todo.id;
                const isMutating =
                  updateMutation.isPending ||
                  removeMutation.isPending ||
                  createCommentMutation.isPending ||
                  updateCommentMutation.isPending ||
                  removeCommentMutation.isPending;
                const draftComment = commentDrafts[todo.id] ?? "";
                const draftCommentSource = commentSources[todo.id] ?? "manual";

                return (
                  <div key={todo.id} className="rounded-md border p-4 space-y-3">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={todo.isCompleted}
                        onCheckedChange={(value) => handleToggleCompleted(todo, !!value)}
                        disabled={isMutating}
                        aria-label={`Mark ${todo.title} as complete`}
                      />

                      <div className="flex-1 space-y-3">
                        {isEditing ? (
                          <form
                            className="space-y-3"
                            onSubmit={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              editForm.handleSubmit();
                            }}
                          >
                            <editForm.Field name="title">
                              {(field) => (
                                <Input
                                  value={field.state.value}
                                  onChange={(e) => field.handleChange(e.target.value)}
                                  onBlur={field.handleBlur}
                                  maxLength={MAX_TODO_TITLE_LENGTH}
                                  disabled={isMutating}
                                />
                              )}
                            </editForm.Field>

                            <editForm.Field name="tagIds">
                              {(field) => (
                                <div className="space-y-2">
                                  <p className="text-muted-foreground text-xs">Tags</p>
                                  {_tags.length === 0 ? (
                                    <p className="text-muted-foreground text-sm">
                                      No tags available yet.
                                    </p>
                                  ) : (
                                    <div className="flex flex-wrap gap-2">
                                      {_tags.map((tag) => {
                                        const selected = field.state.value?.includes(tag.id);
                                        return (
                                          <Button
                                            key={tag.id}
                                            size="sm"
                                            variant={selected ? "default" : "outline"}
                                            onClick={() =>
                                              field.handleChange(
                                                toggleTagSelection(field.state.value ?? [], tag.id),
                                              )
                                            }
                                            type="button"
                                            disabled={isMutating}
                                          >
                                            {tag.name}
                                          </Button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </editForm.Field>

                            <div className="flex items-center gap-2 justify-end">
                              <editForm.Subscribe
                                selector={(state) => [state.canSubmit, state.isSubmitting]}
                              >
                                {([canSubmit, isSubmitting]) => (
                                  <Button
                                    size="sm"
                                    type="submit"
                                    disabled={!canSubmit || isSubmitting || isMutating}
                                  >
                                    {updateMutation.isPending ? "Saving..." : "Save"}
                                  </Button>
                                )}
                              </editForm.Subscribe>
                              <Button
                                size="sm"
                                type="button"
                                variant="outline"
                                onClick={cancelEditing}
                                disabled={isMutating}
                              >
                                Cancel
                              </Button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={
                                  todo.isCompleted ? "text-muted-foreground line-through" : ""
                                }
                              >
                                {todo.title}
                              </p>
                              <Badge
                                variant={todo.generationSource === "ai" ? "default" : "outline"}
                              >
                                {todo.generationSource === "ai" && (
                                  <SparklesIcon className="size-3" />
                                )}
                                {sourceLabel(todo.generationSource)}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {todo.tags.length === 0 ? (
                                <span className="text-muted-foreground text-xs">No tags</span>
                              ) : (
                                todo.tags.map((tag) => (
                                  <Badge key={tag.id} variant="secondary">
                                    {tag.name}
                                  </Badge>
                                ))
                              )}
                            </div>
                            <p className="text-muted-foreground text-xs">
                              Created {new Date(todo.createdAt).toLocaleDateString()}
                            </p>

                            <div className="space-y-3 rounded-md border p-3">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-medium">Comments</p>
                                <span className="text-muted-foreground text-xs">
                                  {todo.comments.length} total
                                </span>
                              </div>

                              {todo.comments.length === 0 ? (
                                <p className="text-muted-foreground text-xs">No comments yet.</p>
                              ) : (
                                <div className="space-y-2">
                                  {todo.comments.map((comment) => {
                                    const isEditingComment =
                                      editingComment?.todoId === todo.id &&
                                      editingComment.commentId === comment.id;
                                    const canSaveEditedComment =
                                      editingCommentContent.trim().length > 0 && !isMutating;

                                    return (
                                      <div
                                        key={comment.id}
                                        className="rounded-md border p-2 space-y-2"
                                      >
                                        {isEditingComment ? (
                                          <>
                                            <Textarea
                                              value={editingCommentContent}
                                              onChange={(e) =>
                                                setEditingCommentContent(e.target.value)
                                              }
                                              maxLength={MAX_TODO_COMMENT_LENGTH}
                                              disabled={isMutating}
                                            />
                                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                              <Select
                                                value={editingCommentSource}
                                                onValueChange={(value) =>
                                                  setEditingCommentSource(value as GenerationSource)
                                                }
                                                disabled={isMutating}
                                              >
                                                <SelectTrigger className="w-full sm:w-36">
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  <SelectItem value="manual">Manual</SelectItem>
                                                  <SelectItem value="ai">AI</SelectItem>
                                                </SelectContent>
                                              </Select>
                                              <div className="flex items-center gap-2 justify-end">
                                                <Button
                                                  size="sm"
                                                  onClick={() => handleUpdateComment(todo)}
                                                  disabled={!canSaveEditedComment}
                                                >
                                                  {updateCommentMutation.isPending
                                                    ? "Saving..."
                                                    : "Save"}
                                                </Button>
                                                <Button
                                                  size="sm"
                                                  variant="outline"
                                                  onClick={cancelEditingComment}
                                                  disabled={isMutating}
                                                >
                                                  Cancel
                                                </Button>
                                              </div>
                                            </div>
                                          </>
                                        ) : (
                                          <>
                                            <div className="flex items-center gap-2">
                                              <Badge
                                                variant={
                                                  comment.generationSource === "ai"
                                                    ? "default"
                                                    : "outline"
                                                }
                                              >
                                                {comment.generationSource === "ai" && (
                                                  <SparklesIcon className="size-3" />
                                                )}
                                                {sourceLabel(comment.generationSource)}
                                              </Badge>
                                              <span className="text-muted-foreground text-xs">
                                                {new Date(comment.createdAt).toLocaleDateString()}
                                              </span>
                                            </div>
                                            <p className="text-sm whitespace-pre-wrap">
                                              {comment.content}
                                            </p>
                                            <div className="flex items-center gap-2 justify-end">
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                  startEditingComment(todo.id, comment)
                                                }
                                                disabled={isMutating}
                                              >
                                                <PencilIcon className="mr-1 size-3.5" />
                                                Edit
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="destructive"
                                                onClick={() => handleDeleteComment(todo, comment)}
                                                disabled={isMutating}
                                              >
                                                {removeCommentMutation.isPending ? (
                                                  "Deleting..."
                                                ) : (
                                                  <>
                                                    <Trash2Icon className="mr-1 size-3.5" />
                                                    Delete
                                                  </>
                                                )}
                                              </Button>
                                            </div>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="space-y-2">
                                <Textarea
                                  value={draftComment}
                                  onChange={(e) =>
                                    setCommentDrafts((current) => ({
                                      ...current,
                                      [todo.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Add a comment"
                                  maxLength={MAX_TODO_COMMENT_LENGTH}
                                  disabled={isMutating}
                                />
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                  <Button
                                    size="sm"
                                    onClick={() => handleCreateComment(todo)}
                                    disabled={draftComment.trim().length === 0 || isMutating}
                                  >
                                    {createCommentMutation.isPending ? "Adding..." : "Add Comment"}
                                  </Button>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 justify-end">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => startEditing(todo)}
                                disabled={isMutating}
                              >
                                <PencilIcon className="mr-1 size-3.5" />
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => handleDelete(todo)}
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
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
