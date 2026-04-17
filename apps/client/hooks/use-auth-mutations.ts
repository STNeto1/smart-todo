import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authClient } from "@/lib/auth";
import { toast } from "sonner";

interface SignInCredentials {
  email: string;
  password: string;
}

interface SignUpCredentials {
  name: string;
  email: string;
  password: string;
}

export function useSignInMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (credentials: SignInCredentials) => {
      const result = await authClient.signIn.email(credentials);
      if (result.error) {
        throw new Error(result.error.message || "Invalid credentials");
      }
      return result.data;
    },
    onSuccess: () => {
      toast.success("Signed in successfully!");
      // Invalidate session query to refresh auth state
      queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    onError: (error) => {
      toast.error(error.message || "Failed to sign in");
    },
  });
}

export function useSignUpMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (credentials: SignUpCredentials) => {
      const result = await authClient.signUp.email(credentials);
      if (result.error) {
        throw new Error(result.error.message || "Failed to create account");
      }
      return result.data;
    },
    onSuccess: () => {
      toast.success("Account created successfully!");
      // Invalidate session query to refresh auth state
      queryClient.invalidateQueries({ queryKey: ["session"] });
    },
    onError: (error) => {
      toast.error(error.message || "Failed to sign up");
    },
  });
}

export function useSignOutMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await authClient.signOut();
    },
    onSuccess: () => {
      toast.success("Signed out successfully");
      // Clear all queries from cache
      queryClient.clear();
    },
    onError: (error) => {
      toast.error("Failed to sign out");
      console.error("Sign out error:", error);
    },
  });
}
