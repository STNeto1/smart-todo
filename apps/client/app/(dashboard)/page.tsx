"use client";

import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TodoManager } from "@/components/todo-manager";
import { Spinner } from "@/components/ui/spinner";
import { useRouter } from "next/navigation";

export default function DashboardPage() {
  const { user, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6 py-6 md:gap-8 md:py-8 px-6 lg:px-8">
        <div className="flex items-center justify-center h-64">
          <div className="text-center space-y-3">
            <Spinner className="size-8 mx-auto" />
            <p className="text-muted-foreground text-sm">Loading your tasks...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col gap-6 py-6 md:gap-8 md:py-8 px-6 lg:px-8">
        <Card className="max-w-2xl animate-scale-in">
          <CardHeader>
            <CardTitle className="text-2xl">Welcome to Smart Todo</CardTitle>
            <CardDescription className="text-base">
              Sign in to access your intelligent task management system powered by AI.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/signin")} size="lg">
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const userName = user?.name || user?.email?.split("@")[0] || "User";

  return (
    <div className="flex flex-col gap-6 py-6 md:gap-8 md:py-8 px-6 lg:px-8">
      <div className="space-y-2 animate-slide-down">
        <h2 className="text-3xl md:text-4xl font-display font-semibold tracking-tight">
          Welcome back, {userName}
        </h2>
        <p className="text-muted-foreground text-base leading-relaxed">
          Manage your tasks, track progress, and let AI help you stay organized.
        </p>
      </div>

      <TodoManager />
    </div>
  );
}
