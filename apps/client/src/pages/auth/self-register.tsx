import { useState } from "react";
import { Anchor, Box, Button, Container, PasswordInput, TextInput, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { zod4Resolver } from "mantine-form-zod-resolver";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { z } from "zod/v4";
import { AuthLayout } from "@/features/auth/components/auth-layout.tsx";
import classes from "@/features/auth/components/auth.module.css";
import { selfRegister } from "@/features/auth/services/auth-service.ts";
import { useWorkspacePublicDataQuery } from "@/features/workspace/queries/workspace-query.ts";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import APP_ROUTE from "@/lib/app-route.ts";

const schema = z.object({
  name: z.string().trim().min(1).max(50),
  email: z.email(),
  password: z.string().min(8).max(70),
  registrationKey: z.string().trim().max(128).optional(),
});
type Registration = z.infer<typeof schema>;

export default function SelfRegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [isSubmitting, setSubmitting] = useState(false);
  const { data: workspace, isLoading } = useWorkspacePublicDataQuery();
  const requiresKey = workspace?.selfRegistrationRequiresKey === true;
  const form = useForm<Registration>({
    validate: zod4Resolver(schema),
    initialValues: { name: "", email: "", password: "", registrationKey: "" },
  });

  if (isLoading) return null;
  if (!workspace?.selfRegistrationEnabled) {
    return <Navigate to={APP_ROUTE.AUTH.LOGIN} replace />;
  }

  async function onSubmit(input: Registration) {
    if (requiresKey && !input.registrationKey) {
      form.setFieldError("registrationKey", t("Enter the registration key you were given"));
      return;
    }
    setSubmitting(true);
    try {
      await selfRegister(input);
      notifications.show({ message: t("Account created. Sign in with your email.") });
      navigate(APP_ROUTE.AUTH.LOGIN, { replace: true });
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } })
        .response?.data?.message;
      notifications.show({ color: "red", message: message ?? t("Could not create account") });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <DocumentTitle title={t("Create account")} />
      <Container size={420} className={classes.container}>
        <Box p="xl" className={classes.containerBox}>
          <Title order={1} size="h2" ta="center" fw={500} mb="md">
            {t("Create account")}
          </Title>
          <form onSubmit={form.onSubmit(onSubmit)}>
            <TextInput label={t("Your Name")} autoComplete="name" variant="filled" required {...form.getInputProps("name")} />
            <TextInput label={t("Email")} type="email" autoComplete="email" variant="filled" mt="md" required {...form.getInputProps("email")} />
            <PasswordInput label={t("Password")} autoComplete="new-password" variant="filled" mt="md" required {...form.getInputProps("password")} />
            {requiresKey && (
              <TextInput
                label={t("Registration key")}
                description={t("Ask a workspace admin for a key.")}
                autoComplete="off"
                variant="filled"
                mt="md"
                required
                {...form.getInputProps("registrationKey")}
              />
            )}
            <Button type="submit" fullWidth mt="xl" loading={isSubmitting}>{t("Create account")}</Button>
          </form>
          <Anchor component={Link} to={APP_ROUTE.AUTH.LOGIN} display="block" mt="md" ta="center">
            {t("Sign In")}
          </Anchor>
        </Box>
      </Container>
    </AuthLayout>
  );
}
