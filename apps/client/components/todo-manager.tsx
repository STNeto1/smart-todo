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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import {
  CheckCircleIcon,
  ChevronDownIcon,
  PencilIcon,
  SparklesIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";
import { z } from "zod";
import { cn } from "@/lib/utils";

const MAX_TODO_TITLE_LENGTH = 200;
const MAX_TODO_COMMENT_LENGTH = 1000;

type GenerationSource = TodoResponseDto["generationSource"];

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

function formatModelName(modelName: string): string {
  // Clean up common model name patterns
  if (modelName.includes("gpt-4")) {
    if (modelName.includes("turbo")) return "GPT-4 Turbo";
    if (modelName.includes("o")) return "GPT-4o";
    return "GPT-4";
  }
  if (modelName.includes("gpt-3.5-turbo")) return "GPT-3.5 Turbo";
  if (modelName.includes("claude-3-5-sonnet")) return "Claude 3.5 Sonnet";
  if (modelName.includes("claude-3-opus")) return "Claude 3 Opus";
  if (modelName.includes("claude-3-sonnet")) return "Claude 3 Sonnet";
  if (modelName.includes("claude-3-haiku")) return "Claude 3 Haiku";

  // Return original if no pattern matches
  return modelName;
}

function isRecommendedModel(modelName: string): boolean {
  // Mark certain models as recommended
  const recommended = ["gpt-4", "claude-3-5-sonnet", "gpt-4-turbo", "gpt-4o"];
  return recommended.some((r) => modelName.includes(r));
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
    <div className="min-w-0 max-w-full space-y-8 animate-fade-in">
      <div className="grid gap-5 md:grid-cols-3">
        <Card className="stagger-item">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
              Total Todos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-display font-semibold tracking-tight">{stats.total}</div>
          </CardContent>
        </Card>
        <Card className="stagger-item">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
              Completed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-display font-semibold tracking-tight text-accent">
              {stats.completed}
            </div>
          </CardContent>
        </Card>
        <Card className="stagger-item">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
              In Progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-display font-semibold tracking-tight">
              {stats.inProgress}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="stagger-item">
        <CardHeader>
          <CardTitle className="text-2xl">Your Tasks</CardTitle>
          <CardDescription className="text-base">
            Create, complete, edit, and organize your tasks with tags.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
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
            className="rounded-3xl border-2 border-border bg-muted/30 transition-all duration-(--timing-normal) ease-(--easing-smooth) hover:border-accent/40 hover:shadow-(--shadow-organic-sm) overflow-hidden"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              createForm.handleSubmit();
            }}
          >
            <div className="p-6 pb-5 border-b border-border/50">
              <h3 className="text-lg font-semibold font-heading">Add New Task</h3>
              <p className="text-sm text-muted-foreground mt-1">
                Create a new task to track your work
              </p>
            </div>

            <div className="p-6 space-y-5">
              <div className="space-y-2">
                <label
                  htmlFor="new-task-title"
                  className="text-sm font-medium text-foreground block"
                >
                  Task Title
                </label>
                <createForm.Field name="title">
                  {(field) => (
                    <Input
                      id="new-task-title"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                      placeholder="e.g., Review project proposal"
                      maxLength={MAX_TODO_TITLE_LENGTH}
                      disabled={createMutation.isPending}
                      className="h-12 text-base"
                    />
                  )}
                </createForm.Field>
              </div>

              <createForm.Field name="tagIds">
                {(field) => (
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground block">
                      Tags{" "}
                      {field.state.value && field.state.value.length > 0 && (
                        <span className="text-muted-foreground font-normal">
                          ({field.state.value.length} selected)
                        </span>
                      )}
                    </label>
                    {(tags ?? []).length === 0 ? (
                      <p className="text-muted-foreground text-sm py-2">No tags available yet.</p>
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
                              className="transition-all"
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

              <div className="flex gap-3 pt-2">
                <createForm.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
                  {([canSubmit, isSubmitting]) => (
                    <Button
                      type="submit"
                      disabled={!canSubmit || isSubmitting || createMutation.isPending}
                      size="lg"
                      className="flex-1"
                    >
                      {createMutation.isPending ? (
                        <>
                          <Spinner className="size-4" />
                          Creating...
                        </>
                      ) : (
                        "Create Task"
                      )}
                    </Button>
                  )}
                </createForm.Subscribe>
              </div>
            </div>
          </form>

          <div className="rounded-3xl border-2 border-[oklch(var(--terracotta)/0.2)] bg-linear-to-br from-[oklch(var(--terracotta)/0.06)] via-[oklch(var(--terracotta)/0.02)] to-transparent relative overflow-hidden shadow-(--shadow-organic-sm)">
            <div className="pointer-events-none absolute top-0 right-0 z-0 w-80 h-80 bg-[oklch(var(--terracotta)/0.08)] rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
            <div className="pointer-events-none absolute bottom-0 left-0 z-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2" />

            <div className="relative z-10 p-6 pb-5 border-b border-[oklch(var(--terracotta)/0.15)]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3 mb-1">
                    <SparklesIcon className="size-6 text-[oklch(var(--terracotta))]" />
                    <h3 className="text-xl font-semibold font-heading">AI Generation</h3>
                  </div>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    Describe your work and let AI create organized tasks with tags
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 p-6 space-y-6">
              {activeModelsError && (
                <Alert variant="destructive">
                  <XCircleIcon className="size-4" />
                  <AlertDescription>{activeModelsError}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-3">
                <label htmlFor="ai-prompt" className="text-sm font-medium text-foreground block">
                  Describe Your Work
                </label>
                <Textarea
                  id="ai-prompt"
                  value={aiPrompt}
                  onChange={(event) => setAiPrompt(event.target.value)}
                  placeholder="Example: I need to plan a product launch including research, design mockups, stakeholder meetings, and marketing materials..."
                  maxLength={2000}
                  disabled={isGenerating}
                  className="min-h-32 resize-none bg-background/70 backdrop-blur-sm"
                />
                <p className="text-xs text-muted-foreground">{aiPrompt.length}/2000 characters</p>
              </div>

              <div className="flex flex-col gap-3 md:flex-row md:justify-between">
                <div className="min-w-0 w-full space-y-3 md:flex-1">
                  <label className="text-sm font-medium text-foreground block">AI Connection</label>
                  <Select
                    value={aiConnectionId}
                    onValueChange={handleConnectionChange}
                    disabled={isGenerating || enabledConnections.length === 0}
                  >
                    <SelectTrigger
                      className={cn("min-w-0 w-full bg-card shadow-sm dark:bg-card")}
                    >
                      <SelectValue placeholder="Select connection">
                        {`${selectedConnection?.description ?? "Select connection"} - ${selectedConnection?.provider === "openai" ? "OpenAI" : "Anthropic"}`}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {enabledConnections.map((connection: LlmConfigResponseDto) => (
                        <SelectItem key={connection.id} value={connection.id}>
                          {connection.description} -{" "}
                          {connection.provider === "openai" ? "OpenAI" : "Anthropic"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {enabledConnections.length === 0 && (
                    <p className="text-destructive text-xs">
                      No AI connections configured. Add one in Settings.
                    </p>
                  )}
                </div>

                <div className="min-w-0 w-full space-y-3 md:flex-1">
                  <label className="text-sm font-medium text-foreground block">Model</label>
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
                    <SelectTrigger
                      className={cn("min-w-0 w-full bg-card shadow-sm dark:bg-card")}
                    >
                      <SelectValue placeholder="Select model">
                        {aiModel && (
                          <span className="flex min-w-0 items-center gap-2">
                            {formatModelName(aiModel)}
                            {isRecommendedModel(aiModel) && (
                              <Badge variant="secondary" className="text-xs px-1.5 py-0">
                                ⭐
                              </Badge>
                            )}
                          </span>
                        )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {selectedConnectionModels.map((modelName) => (
                        <SelectItem key={modelName} value={modelName}>
                          <span className="flex items-center gap-2">
                            {formatModelName(modelName)}
                            {isRecommendedModel(modelName) && (
                              <span className="text-xs opacity-70">⭐</span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {aiConnectionId && selectedConnectionStatus?.ok === false && (
                    <p className="text-destructive text-xs">
                      {selectedConnectionStatus.error ?? "Unable to list models"}
                    </p>
                  )}
                </div>

                <div className="min-w-0 w-full space-y-3 md:flex-1">
                  <label className="text-sm font-medium text-foreground block">Number of Tasks</label>
                  <Select
                    value={aiCount}
                    onValueChange={(value) => setAiCount(value ?? "3")}
                    disabled={isGenerating}
                  >
                    <SelectTrigger
                      className={cn("min-w-0 w-full bg-card shadow-sm dark:bg-card")}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                        <SelectItem key={num} value={String(num)}>
                          {num} {num === 1 ? "task" : "tasks"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-4 sm:flex-row">
                <Button
                  onClick={handleGenerateAsync}
                  disabled={!canGenerateSync}
                  size="lg"
                  className="h-14 w-full gap-2 sm:basis-0 sm:grow-3"
                >
                  {generateAsyncMutation.isPending ? (
                    <>
                      <Spinner className="size-4" />
                      Queueing...
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="size-4" />
                      Generate {aiCount} {Number(aiCount) === 1 ? "Task" : "Tasks"}
                    </>
                  )}
                </Button>
                <Button
                  onClick={handleGenerateSync}
                  disabled={!canGenerateSync}
                  variant="outline"
                  size="lg"
                  className="h-14 w-full gap-2 sm:basis-0 sm:grow-2"
                >
                  {generateSyncMutation.isPending ? (
                    <>
                      <Spinner className="size-4" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="size-4" />
                      I'm Feeling Lucky
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            {_activity.length === 0 ? (
              <div className="text-muted-foreground rounded-3xl border-2 border-dashed border-border p-16 text-center shadow-(--shadow-organic-sm)">
                <div className="max-w-md mx-auto space-y-4">
                  <div className="text-5xl">🌱</div>
                  <h4 className="text-xl font-semibold font-heading text-foreground">
                    No tasks yet
                  </h4>
                  <p className="text-sm leading-relaxed">
                    Start by creating a task manually or use AI to generate intelligent tasks from
                    your description.
                  </p>
                </div>
              </div>
            ) : (
              _activity.map((item) => {
                if (item.kind === "generation_job" && item.generationJob) {
                  const job = item.generationJob;
                  return (
                    <div
                      key={`job-${job.id}`}
                      className="rounded-2xl border-2 border-dashed border-[oklch(var(--terracotta)/0.3)] bg-[oklch(var(--terracotta)/0.06)] p-6 space-y-3 animate-slide-up shadow-(--shadow-organic-sm)"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                          <SparklesIcon className="size-5 text-[oklch(var(--terracotta))]" />
                          <span className="text-base font-semibold font-heading">
                            AI Generation
                          </span>
                        </div>
                        <Badge
                          variant={job.status === "failed" ? "destructive" : "default"}
                          className="capitalize"
                        >
                          {job.status}
                        </Badge>
                        {(job.status === "queued" || job.status === "running") && (
                          <Spinner className="size-4 text-accent" />
                        )}
                      </div>
                      <p className="text-foreground text-sm leading-relaxed line-clamp-2">
                        {job.prompt}
                      </p>
                      <p className="text-muted-foreground text-xs flex items-center gap-2">
                        <span>{job.model}</span>
                        <span>·</span>
                        <span>{job.count} tasks</span>
                        <span>·</span>
                        <span>{new Date(item.createdAt).toLocaleString()}</span>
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
                const _draftCommentSource = commentSources[todo.id] ?? "manual";

                return (
                  <Collapsible
                    key={`${todo.id}-${todo.isCompleted}`}
                    defaultOpen={!todo.isCompleted}
                  >
                    <div className="rounded-2xl border-2 bg-card p-4 space-y-4 transition-all duration-(--timing-normal) ease-(--easing-smooth) hover:shadow-(--shadow-organic-md) hover:border-accent/30 animate-slide-up sm:p-6">
                      <div className="flex gap-3 sm:gap-4">
                        <div className="flex shrink-0 flex-col items-center gap-1.5 pt-0.5">
                          <Checkbox
                            checked={todo.isCompleted}
                            onCheckedChange={(value) => handleToggleCompleted(todo, !!value)}
                            disabled={isMutating}
                            aria-label={`Mark ${todo.title} as complete`}
                          />
                          {!isEditing ? (
                            <CollapsibleTrigger
                              className={cn(
                                buttonVariants({ variant: "ghost", size: "icon-sm" }),
                                "shrink-0 transition-transform data-open:rotate-180",
                              )}
                              aria-label="Toggle task details"
                            >
                              <ChevronDownIcon className="size-4" />
                            </CollapsibleTrigger>
                          ) : null}
                        </div>

                        <div className="min-w-0 flex-1 space-y-4">
                          {isEditing ? (
                            <form
                              className="space-y-4"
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
                                                  toggleTagSelection(
                                                    field.state.value ?? [],
                                                    tag.id,
                                                  ),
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
                              <div className="min-w-0 space-y-2">
                                <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2">
                                  <p
                                    className={cn(
                                      "min-w-0 max-w-full wrap-break-word text-base leading-relaxed",
                                      todo.isCompleted
                                        ? "text-muted-foreground line-through"
                                        : "text-foreground",
                                    )}
                                  >
                                    {todo.title}
                                  </p>
                                  <Badge
                                    variant={
                                      todo.generationSource === "ai" ? "default" : "outline"
                                    }
                                  >
                                    {todo.generationSource === "ai" && (
                                      <SparklesIcon className="size-3" />
                                    )}
                                    {sourceLabel(todo.generationSource)}
                                  </Badge>
                                </div>
                                <CollapsibleContent className="min-w-0">
                                  <div className="min-w-0 space-y-2 pt-1">
                                    <div className="flex flex-wrap gap-2">
                                      {todo.tags.length === 0 ? (
                                        <span className="text-muted-foreground text-xs">
                                          No tags
                                        </span>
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
                                  </div>

                                  <div className="mt-2 min-w-0 space-y-3 rounded-2xl border bg-muted/30 px-3 py-3 sm:p-5">
                                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                                      <p className="text-sm font-semibold">Comments</p>
                                      <span className="text-muted-foreground text-xs font-medium tabular-nums">
                                        {todo.comments.length} total
                                      </span>
                                    </div>

                                    {todo.comments.length === 0 ? (
                                      <p className="text-muted-foreground text-xs">
                                        No comments yet.
                                      </p>
                                    ) : (
                                      <div className="min-w-0 space-y-2">
                                        {todo.comments.map((comment) => {
                                          const isEditingComment =
                                            editingComment?.todoId === todo.id &&
                                            editingComment.commentId === comment.id;
                                          const canSaveEditedComment =
                                            editingCommentContent.trim().length > 0 && !isMutating;

                                          return (
                                            <div
                                              key={comment.id}
                                              className="flex min-w-0 flex-col gap-2 rounded-xl border bg-background p-2.5 shadow-(--shadow-organic-sm) sm:p-3"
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
                                                  <div className="flex flex-col gap-2 pt-0.5 sm:flex-row sm:items-center sm:justify-between">
                                                    <Select
                                                      value={editingCommentSource}
                                                      onValueChange={(value) =>
                                                        setEditingCommentSource(
                                                          value as GenerationSource,
                                                        )
                                                      }
                                                      disabled={isMutating}
                                                    >
                                                      <SelectTrigger className="w-full sm:w-36">
                                                        <SelectValue />
                                                      </SelectTrigger>
                                                      <SelectContent>
                                                        <SelectItem value="manual">
                                                          Manual
                                                        </SelectItem>
                                                        <SelectItem value="ai">AI</SelectItem>
                                                      </SelectContent>
                                                    </Select>
                                                    <div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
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
                                                  <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
                                                    <Badge
                                                      variant={
                                                        comment.generationSource === "ai"
                                                          ? "default"
                                                          : "outline"
                                                      }
                                                      className="w-fit shrink-0"
                                                    >
                                                      {comment.generationSource === "ai" && (
                                                        <SparklesIcon className="size-3" />
                                                      )}
                                                      {sourceLabel(comment.generationSource)}
                                                    </Badge>
                                                    <span className="text-muted-foreground text-xs tabular-nums">
                                                      {new Date(
                                                        comment.createdAt,
                                                      ).toLocaleDateString()}
                                                    </span>
                                                  </div>
                                                  <p className="min-w-0 wrap-break-word text-sm whitespace-pre-wrap">
                                                    {comment.content}
                                                  </p>
                                                  <div className="flex flex-wrap items-center justify-start gap-2">
                                                    <Button
                                                      size="sm"
                                                      variant="outline"
                                                      className="touch-manipulation"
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
                                                      className="touch-manipulation"
                                                      onClick={() =>
                                                        handleDeleteComment(todo, comment)
                                                      }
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

                                    <div className="space-y-3 pt-2">
                                      <Textarea
                                        value={draftComment}
                                        onChange={(e) =>
                                          setCommentDrafts((current) => ({
                                            ...current,
                                            [todo.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="Add a comment..."
                                        maxLength={MAX_TODO_COMMENT_LENGTH}
                                        disabled={isMutating}
                                        className="min-h-20"
                                      />
                                      <div className="flex justify-start">
                                        <Button
                                          size="sm"
                                          onClick={() => handleCreateComment(todo)}
                                          disabled={draftComment.trim().length === 0 || isMutating}
                                        >
                                          {createCommentMutation.isPending
                                            ? "Adding..."
                                            : "Add Comment"}
                                        </Button>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => startEditing(todo)}
                                      disabled={isMutating}
                                    >
                                      <PencilIcon className="size-3.5" />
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
                                          <Trash2Icon className="size-3.5" />
                                          Delete
                                        </>
                                      )}
                                    </Button>
                                  </div>
                                </CollapsibleContent>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </Collapsible>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
