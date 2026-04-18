"use client";

import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TodoManager } from "@/components/todo-manager";
import { useRouter } from "next/navigation";

export default function DashboardPage() {
  const { user, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4 lg:px-6">
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Welcome to Smart Todo</CardTitle>
            <CardDescription>
              Please sign in to access your tasks and manage your to-do list.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/signin")}>Sign In</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const userName = user?.name || user?.email?.split("@")[0] || "User";

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4 lg:px-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Welcome back, {userName}</h2>
        <p className="text-muted-foreground">Manage your todos, status, and tags from one place.</p>
      </div>

      <TodoManager />
    </div>
  );
}
