"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type LLMProvider,
  type CreateLLMConfigInput,
  type UpdateLLMConfigInput,
} from "./use-llm-config";

export interface SubmitLLMConfigInput {
  config: {
    provider: LLMProvider;
    apiKey: string;
    description: string;
    isEnabled: boolean;
  };
  existingConfigId?: string;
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

  return response.json();
}

export function useSubmitLLMConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ config, existingConfigId }: SubmitLLMConfigInput) => {
      if (existingConfigId) {
        // Update existing config
        const updateData: UpdateLLMConfigInput = {
          provider: config.provider ?? "openai",
          description: config.description,
          isEnabled: config.isEnabled,
        };

        if (config.apiKey.trim()) {
          updateData.apiKey = config.apiKey.trim();
        }

        return await fetchWithAuth(`${API_BASE_URL}/v1/llm/config`, {
          method: "PUT",
          body: JSON.stringify(updateData),
        });
      } else {
        // Create new config
        if (!config.apiKey.trim()) {
          throw new Error("API key is required for new configurations");
        }

        const createData: CreateLLMConfigInput = {
          provider: config.provider,
          apiKey: config.apiKey.trim(),
          description: config.description,
          isEnabled: config.isEnabled,
        };

        return await fetchWithAuth(`${API_BASE_URL}/v1/llm/config`, {
          method: "POST",
          body: JSON.stringify(createData),
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["llm-config"] });
    },
  });
}
