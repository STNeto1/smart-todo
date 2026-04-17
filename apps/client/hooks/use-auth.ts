"use client";

import { authClient } from "@/lib/auth";

export function useAuth() {
  const { data: session, isPending, error } = authClient.useSession();

  const signIn = async (email: string, password: string) => {
    const result = await authClient.signIn.email({
      email,
      password,
    });
    return result;
  };

  const signUp = async (name: string, email: string, password: string) => {
    const result = await authClient.signUp.email({
      name,
      email,
      password,
    });
    return result;
  };

  const signOut = async () => {
    await authClient.signOut();
  };

  return {
    user: session?.user,
    isAuthenticated: !!session?.user,
    isLoading: isPending,
    error,
    signIn,
    signUp,
    signOut,
  };
}
