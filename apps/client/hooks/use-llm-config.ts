"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export type LLMProvider = "openai" | "anthropic";

export interface LLMConfig {
  id: string;
  provider: LLMProvider;
  model: string;
  description: string | null;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateLLMConfigInput {
  provider: LLMProvider;
  apiKey: string;
  description?: string;
  isEnabled?: boolean;
}

export interface UpdateLLMConfigInput {
  provider?: LLMProvider;
  apiKey?: string;
  description?: string;
  isEnabled?: boolean;
}

export interface AvailableModels {
  openai: {
    models: string[];
    default: string;
  };
  anthropic: {
    models: string[];
    default: string;
  };
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

async function fetchWithAuth(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `HTTP error! status: ${response.status}`);
  }

  // Handle 204 No Content responses - return null instead of parsing JSON
  if (response.status === 204 || response.headers.get("content-length") === "0") {
    return null;
  }

  return response.json();
}

export function useLLMConfig() {
  return useQuery<{ data: LLMConfig; meta: { timestamp: string; path: string } } | null>({
    queryKey: ["llm-config"],
    queryFn: async () => {
      try {
        return await fetchWithAuth(`${API_BASE_URL}/v1/llm/config`);
      } catch (error) {
        // If 404 or no config, return null
        if (error instanceof Error && error.message.includes("404")) {
          return null;
        }
        throw error;
      }
    },
  });
}

export function useAvailableModels() {
  return useQuery<AvailableModels>({
    queryKey: ["llm-models"],
    queryFn: async () => {
      return fetchWithAuth(`${API_BASE_URL}/v1/llm/config/models`);
    },
  });
}

export function useCreateLLMConfig() {
  const queryClient = useQueryClient();

  return useMutation<LLMConfig, Error, CreateLLMConfigInput>({
    mutationFn: async (data) => {
      return fetchWithAuth(`${API_BASE_URL}/v1/llm/config`, {
        method: "POST",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["llm-config"] });
    },
  });
}

export function useUpdateLLMConfig() {
  const queryClient = useQueryClient();

  return useMutation<LLMConfig, Error, UpdateLLMConfigInput>({
    mutationFn: async (data) => {
      return fetchWithAuth(`${API_BASE_URL}/v1/llm/config`, {
        method: "PUT",
        body: JSON.stringify(data),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["llm-config"] });
    },
  });
}

export function useDeleteLLMConfig() {
  const queryClient = useQueryClient();

  return useMutation<void, Error>({
    mutationFn: async () => {
      await fetchWithAuth(`${API_BASE_URL}/v1/llm/config`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["llm-config"] });
    },
  });
}
