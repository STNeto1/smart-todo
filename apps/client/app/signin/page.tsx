"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import Link from "next/link";
import { useSignInMutation } from "@/hooks/use-auth-mutations";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { z } from "zod";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { SparklesIcon } from "lucide-react";

const signInSchema = z.object({
  email: z.email().nonempty(),
  password: z.string().min(8),
});

type TSignInForm = z.infer<typeof signInSchema>;

export default function SignInPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl =
    (searchParams.get("callbackUrl") as __next_route_internal_types__.RouteImpl<any>) || "/";

  const { isAuthenticated, isLoading } = useAuth();
  const signInMutation = useSignInMutation();

  // Redirect to home if already authenticated
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push(callbackUrl);
    }
  }, [isAuthenticated, isLoading, router, callbackUrl]);

  // Show loading while checking auth status
  if (isLoading) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
        <div className="w-full max-w-sm md:max-w-4xl">
          <Card className="overflow-hidden p-0">
            <CardContent className="grid p-0 md:grid-cols-2">
              <div className="p-6 md:p-8 flex items-center justify-center">
                <p className="text-muted-foreground">Loading...</p>
              </div>
              <div className="relative hidden bg-muted md:flex md:items-center md:justify-center">
                <div className="flex flex-col items-center justify-center gap-4 p-8">
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-background">
                    <SparklesIcon className="h-16 w-16 text-muted-foreground" />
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

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    } as TSignInForm,
    onSubmit: async ({ value }) => {
      await signInMutation.mutateAsync(value);
      router.push(callbackUrl);
      router.refresh();
    },
  });

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-4xl">
        <div className={"flex flex-col gap-6"}>
          <Card className="overflow-hidden p-0">
            <CardContent className="grid p-0 md:grid-cols-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  form.handleSubmit();
                }}
                className="p-6 md:p-8"
              >
                <FieldGroup>
                  <div className="flex flex-col items-center gap-2 text-center">
                    <h1 className="text-2xl font-bold">Welcome back</h1>
                    <p className="text-balance text-muted-foreground">
                      Login to your SmartList account
                    </p>
                  </div>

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
                            disabled={signInMutation.isPending}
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
                            placeholder="Enter your password"
                            value={field.state.value}
                            onBlur={field.handleBlur}
                            onChange={(e) => field.handleChange(e.target.value)}
                            disabled={signInMutation.isPending}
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
                        disabled={!canSubmit || isSubmitting || signInMutation.isPending}
                      >
                        {signInMutation.isPending ? "Signing in..." : "Sign in"}
                      </Button>
                    )}
                  </form.Subscribe>
                </FieldGroup>

                <FieldDescription className="text-center pt-2">
                  Don&apos;t have an account?{" "}
                  <Link
                    href={`/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Sign up
                  </Link>
                </FieldDescription>
              </form>

              <div className="relative hidden bg-muted md:flex md:items-center md:justify-center">
                <div className="flex flex-col items-center justify-center gap-4 p-8">
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-background">
                    <SparklesIcon className="h-16 w-16 text-muted-foreground" />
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
