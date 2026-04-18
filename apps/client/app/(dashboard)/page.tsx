"use client";

import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2Icon, CircleIcon, ClockIcon } from "lucide-react";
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

  // Sample stats - replace with real data later
  const stats = [
    { label: "Total Tasks", value: 0, icon: CircleIcon },
    { label: "Completed", value: 0, icon: CheckCircle2Icon },
    { label: "In Progress", value: 0, icon: ClockIcon },
  ];

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6 px-4 lg:px-6">
      {/* Welcome Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Welcome back, {userName}</h2>
        <p className="text-muted-foreground">
          Here&apos;s an overview of your tasks and productivity.
        </p>
      </div>

      {/* Stats Overview */}
      <div className="grid gap-4 md:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Get started with managing your tasks.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button>Create New Task</Button>
          <Button variant="outline">View All Tasks</Button>
        </CardContent>
      </Card>

      {/* Recent Tasks Placeholder */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Tasks</CardTitle>
          <CardDescription>Your most recently updated tasks will appear here.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No tasks yet. Create your first task to get started!
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
