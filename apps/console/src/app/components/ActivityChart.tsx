import { History, calendar } from "../../../../../packages/ui/History";
import type { DailyActivity } from "../types";

const series = [
  { key: "workspace", label: "Workspace", color: "azure" },
  { key: "apps", label: "Applications", color: "gold" },
  { key: "team", label: "Team", color: "mint" },
] as const;

export function activityDays(daily: DailyActivity[], range: number, now: Date) {
  const rows = new Map(daily.map((row) => [row.day, row]));
  return calendar(range, now).map(({ day, label }) => {
    const { apps = 0, team = 0, total = 0 } = rows.get(day) ?? {};
    return { day, label, total, apps, team, workspace: total - apps - team };
  });
}

export function ActivityChart({ daily }: { daily: DailyActivity[] }) {
  return (
    <History
      title="Workspace activity"
      unit="event"
      series={series}
      rows={(range) => activityDays(daily, range, new Date())}
    />
  );
}
