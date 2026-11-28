import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { Platform } from "react-native";
import { ScreenshotReady } from "../src/ScreenshotReady";
import { SessionProvider } from "../src/session";

const client = new QueryClient();
const screenshots =
  __DEV__ && Platform.OS === "ios" && process.env.EXPO_PUBLIC_42GO_SCREENSHOTS === "1";
export default function Root() {
  return (
    <QueryClientProvider client={client}>
      <SessionProvider>
        <Stack screenOptions={{ headerShown: false, headerBackButtonMenuEnabled: false }}>
          <Stack.Protected guard={screenshots}>
            <Stack.Screen name="screenshot-login" />
          </Stack.Protected>
          <Stack.Screen
            name="feedbacks"
            options={{
              headerShown: true,
              title: "Feedbacks you made",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="evaluation-logs"
            options={{
              headerShown: true,
              title: "Evaluation logs",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="quests"
            options={{
              headerShown: true,
              title: "Quest list",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="marks"
            options={{ headerShown: true, title: "Marks", headerBackButtonDisplayMode: "minimal" }}
          />
          <Stack.Screen
            name="achievements"
            options={{
              headerShown: true,
              title: "Achievements",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="holy-graph"
            options={{
              headerShown: true,
              title: "Holy Graph",
              headerBackButtonDisplayMode: "minimal",
              headerTransparent: true,
              headerBlurEffect: Platform.OS === "ios" ? "systemUltraThinMaterial" : undefined,
              headerStyle:
                Platform.OS === "android" ? { backgroundColor: "transparent" } : undefined,
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen
            name="project-students"
            options={{
              headerShown: true,
              title: "Project students",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="project-defense"
            options={{
              headerShown: true,
              title: "Schedule evaluation",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="coalition"
            options={{
              headerShown: true,
              title: "Coalition",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="coalition-scores"
            options={{
              headerShown: true,
              title: "Score history",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="project-list"
            options={{
              headerShown: true,
              title: "Project list",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="project/[slug]"
            options={{
              headerShown: true,
              title: "",
              headerBackButtonDisplayMode: "minimal",
            }}
          />
          <Stack.Screen
            name="profile/[id]"
            options={{ headerShown: true, title: "", headerBackButtonDisplayMode: "minimal" }}
          />
        </Stack>
        {screenshots && <ScreenshotReady />}
      </SessionProvider>
    </QueryClientProvider>
  );
}
