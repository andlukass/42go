import { useIsFetching } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { type Event, useEventDetails } from "./api";
import { eventColor } from "./home/EventCard";
import { EventDetails } from "./home/EventDetails";
import { useSession } from "./session";

export function ScreenshotReady() {
  const { screenshot, screenshotExam } = useGlobalSearchParams<{
    screenshot?: string;
    screenshotExam?: string;
  }>();
  const path = usePathname();
  const fetching = useIsFetching();
  const { token, loading } = useSession();

  const captureExam = !!token && path === "/" && screenshotExam === "1";
  const [shownExam, setShownExam] = useState<string>();

  useEffect(() => {
    if (loading || fetching || (captureExam && shownExam !== screenshot)) return;
    const receipt = !token
      ? "signed-out"
      : typeof screenshot === "string" && /^\d+-\d+-\d+$/.test(screenshot)
        ? `${screenshot}:${path}`
        : "ready";
    // Give dependent reads and the native route transition time to settle.
    const timer = setTimeout(() => {
      const ready = new File(Paths.document, "42go-screenshot-ready");
      ready.create({ overwrite: true });
      ready.write(receipt);
    }, 1200);
    return () => clearTimeout(timer);
  }, [captureExam, fetching, loading, path, screenshot, shownExam, token]);

  return captureExam ? (
    <ScreenshotExam key={screenshot} onShow={() => setShownExam(screenshot)} />
  ) : null;
}

function ScreenshotExam({ onShow }: { onShow: () => void }) {
  const events = useEventDetails();
  const [closed, setClosed] = useState(false);
  const [preview] = useState<Event>(() => {
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(14, 0, 0, 0);
    return {
      id: -1,
      name: "Student Exam",
      kind: "exam",
      location: "Cluster 2",
      description: "Practice problem solving in a timed session.",
      begin_at: start.toISOString(),
      end_at: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
      max_subscribers: 40,
      nbr_subscribers: 18,
      is_subscribed: false,
    };
  });
  if (closed || events.isPending || events.isFetching) return null;
  const exam = events.data?.find((event) => event.kind === "exam") ?? preview;
  return (
    <EventDetails
      event={exam}
      color={eventColor(exam.kind)}
      onClose={() => setClosed(true)}
      onShow={onShow}
      preview
    />
  );
}
