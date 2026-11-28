import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Text } from "react-native";
import { type Profile, useIntraQuery } from "../../src/api";
import type { OfficialProjectOverview } from "../../src/projects/overview";
import { ProjectOverviewContent } from "../../src/projects/ProjectOverviewContent";
import { ProjectOverviewSkeleton } from "../../src/projects/ProjectOverviewSkeleton";
import { useSession } from "../../src/session";
import { QueryMessage, Screen, styles, Toast, useToast } from "../../src/ui";

export default function ProjectPage() {
  const { slug, userId, view, registrationId, owner, notice } = useLocalSearchParams<{
    slug: string;
    userId?: string;
    view?: string;
    registrationId?: string;
    owner?: string;
    notice?: string;
  }>();
  const { toast, showToast } = useToast();
  const router = useRouter();
  useEffect(() => {
    if (notice !== "evaluation-subscribed") return;
    showToast("Evaluation booked.");
    router.setParams({ notice: undefined });
  }, [notice, router, showToast]);
  const personal =
    view === "mine" || userId !== undefined || registrationId !== undefined || owner !== undefined;
  const validRegistration =
    registrationId === undefined ||
    (/^[1-9]\d*$/.test(registrationId) && Number.isSafeInteger(Number(registrationId)));
  const { token } = useSession();
  const validSlug = typeof slug === "string" && /^[a-z0-9_-]+$/i.test(slug);
  const validOwner = owner === undefined || /^[a-z0-9][a-z0-9_-]{0,31}$/.test(owner);
  const validUser =
    userId === undefined || (/^[1-9]\d*$/.test(userId) && Number.isSafeInteger(Number(userId)));
  const profile = useIntraQuery<Profile>(
    validUser && userId && !owner ? `/users/${userId}` : undefined,
  );
  const enrollment = profile.data?.projects_users?.find(
    (entry) => entry.project.slug === slug || String(entry.project.id) === slug,
  );
  const registration = registrationId ?? (personal ? enrollment?.id : undefined);
  const projectOwner = owner ?? (userId ? profile.data?.login : undefined);
  const overviewPath = registration
    ? `/projects/${slug}/registrations/${registration}`
    : projectOwner
      ? `/projects/${slug}/owner/${projectOwner}`
      : personal
        ? userId
          ? undefined
          : `/projects/${slug}/personal`
        : `/projects/${slug}/overview`;
  const overviewQuery = useIntraQuery<OfficialProjectOverview>(
    validSlug && validUser && validOwner && validRegistration ? overviewPath : undefined,
  );

  if (!token || !validSlug || !validUser || !validOwner || !validRegistration) {
    return (
      <Screen underHeader>
        <Stack.Screen options={{ title: "" }} />
        <Text style={styles.muted}>
          {!token
            ? "Sign in from Home to view project details."
            : !validUser || !validOwner
              ? "Invalid user profile."
              : !validRegistration
                ? "Invalid project registration."
                : "Invalid project."}
        </Text>
      </Screen>
    );
  }
  return (
    <Screen underHeader overlay={toast ? <Toast {...toast} /> : null}>
      <Stack.Screen options={{ title: overviewQuery.data?.name ?? "" }} />
      {personal && userId && !registration && !projectOwner ? (
        <QueryMessage
          pending={profile.isPending}
          error={profile.error}
          empty="This user is not registered for this project."
          skeleton={<ProjectOverviewSkeleton personal />}
        />
      ) : (
        <ProjectOverviewContent
          projectSlug={slug}
          personal={personal}
          data={overviewQuery.data}
          pending={overviewQuery.isPending}
          error={overviewQuery.error}
          onRetry={() => void overviewQuery.refetch()}
          onFeedback={showToast}
        />
      )}
    </Screen>
  );
}
