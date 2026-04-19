"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSignUpMutation } from "@/hooks/use-auth-mutations";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { z } from "zod";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { UserPlusIcon } from "lucide-react";

const signUpSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.email().nonempty(),
  password: z.string().min(8),
});

type TSignUpForm = z.infer<typeof signUpSchema>;

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh flex-col items-center justify-center bg-gradient-to-br from-background via-background to-accent/5 p-6 md:p-10">
          <Spinner className="size-8" />
        </div>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}

function SignUpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl =
    (searchParams.get("callbackUrl") as __next_route_internal_types__.RouteImpl<any>) || "/";

  const { isAuthenticated, isLoading } = useAuth();
  const signUpMutation = useSignUpMutation();

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    } as TSignUpForm,
    onSubmit: async ({ value }) => {
      await signUpMutation.mutateAsync(value);
      router.push(callbackUrl);
      router.refresh();
    },
  });

  // Redirect to home if already authenticated
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push(callbackUrl);
    }
  }, [isAuthenticated, isLoading, router, callbackUrl]);

  // Show loading while checking auth status
  if (isLoading) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-gradient-to-br from-background via-background to-accent/5 p-6 md:p-10">
        <div className="w-full max-w-sm md:max-w-5xl">
          <Card className="overflow-hidden p-0 shadow-[var(--shadow-elevated)]">
            <CardContent className="grid p-0 md:grid-cols-[1fr_1.2fr]">
              <div className="p-8 md:p-12 flex items-center justify-center">
                <div className="text-center space-y-4">
                  <Spinner className="size-8 mx-auto" />
                  <p className="text-muted-foreground text-sm">Loading...</p>
                </div>
              </div>
              <div className="relative hidden bg-gradient-to-br from-accent/10 via-accent/5 to-transparent md:flex md:items-center md:justify-center overflow-hidden">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(120,119,198,0.15),transparent)]" />
                <div className="relative flex flex-col items-center justify-center gap-6 p-12">
                  <div className="flex size-24 items-center justify-center rounded-2xl bg-accent/20 backdrop-blur-sm">
                    <UserPlusIcon className="size-12 text-accent" strokeWidth={1.5} />
                  </div>
                  <div className="text-center space-y-2">
                    <h3 className="text-xl font-display font-semibold text-foreground">
                      Join Smart Todo
                    </h3>
                    <p className="text-sm text-muted-foreground max-w-xs">
                      Start your journey to better productivity
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Don't render form if authenticated (will redirect)
  if (isAuthenticated) {
    return null;
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-gradient-to-br from-background via-background to-accent/5 p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-5xl">
        <div className="flex flex-col gap-6 animate-scale-in">
          <Card className="overflow-hidden p-0 shadow-[var(--shadow-elevated)]">
            <CardContent className="grid p-0 md:grid-cols-[1fr_1.2fr]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  form.handleSubmit();
                }}
                className="p-8 md:p-12"
              >
                <FieldGroup>
                  <div className="flex flex-col items-start gap-3 text-left mb-8">
                    <h1 className="text-3xl md:text-4xl font-display font-semibold tracking-tight">
                      Create an account
                    </h1>
                    <p className="text-base text-muted-foreground leading-relaxed">
                      Join Smart Todo and transform how you manage tasks
                    </p>
                  </div>

                  <form.Field name="name">
                    {(field) => {
                      const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                      return (
                        <Field data-invalid={isInvalid}>
                          <FieldLabel htmlFor={field.name}>Name</FieldLabel>
                          <Input
                            id={field.name}
                            name={field.name}
                            type="text"
                            placeholder="John Doe"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            disabled={signUpMutation.isPending}
                          />
                          {isInvalid && <FieldError errors={field.state.meta.errors} />}
                        </Field>
                      );
                    }}
                  </form.Field>

                  <form.Field name="email">
                    {(field) => {
                      const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                      return (
                        <Field data-invalid={isInvalid}>
                          <FieldLabel htmlFor={field.name}>Email</FieldLabel>
                          <Input
                            id={field.name}
                            name={field.name}
                            type="email"
                            placeholder="name@example.com"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            disabled={signUpMutation.isPending}
                          />
                          {isInvalid && <FieldError errors={field.state.meta.errors} />}
                        </Field>
                      );
                    }}
                  </form.Field>

                  <form.Field name="password">
                    {(field) => {
                      const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid;

                      return (
                        <Field data-invalid={isInvalid}>
                          <FieldLabel htmlFor={field.name}>Password</FieldLabel>
                          <Input
                            id={field.name}
                            name={field.name}
                            type="password"
                            placeholder="Create a password"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            disabled={signUpMutation.isPending}
                          />
                          {isInvalid && <FieldError errors={field.state.meta.errors} />}
                        </Field>
                      );
                    }}
                  </form.Field>

                  <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
                    {([canSubmit, isSubmitting]) => (
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={!canSubmit || isSubmitting || signUpMutation.isPending}
                      >
                        {signUpMutation.isPending ? "Creating account..." : "Sign up"}
                      </Button>
                    )}
                  </form.Subscribe>
                </FieldGroup>

                <FieldDescription className="text-center pt-2">
                  Already have an account?{" "}
                  <Link
                    href={`/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Sign in
                  </Link>
                </FieldDescription>
              </form>

              <div className="relative hidden bg-gradient-to-br from-accent/10 via-accent/5 to-transparent md:flex md:items-center md:justify-center overflow-hidden">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(120,119,198,0.15),transparent)]" />
                <div className="absolute top-10 right-10 w-40 h-40 bg-accent/20 rounded-full blur-3xl" />
                <div className="absolute bottom-10 left-10 w-32 h-32 bg-accent/10 rounded-full blur-2xl" />
                <div className="relative flex flex-col items-center justify-center gap-8 p-12 text-center">
                  <div className="flex size-28 items-center justify-center rounded-3xl bg-accent/20 backdrop-blur-sm shadow-lg">
                    <UserPlusIcon className="size-14 text-accent" strokeWidth={1.5} />
                  </div>
                  <div className="space-y-4 max-w-sm">
                    <h3 className="text-2xl font-display font-semibold text-foreground">
                      Join Smart Todo
                    </h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Get started with AI-powered task management. Organize your work smarter, not
                      harder.
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
