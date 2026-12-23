import React from "react";
import { useState } from "react";
import { Panel } from "./Panel";

export type Day = { day: string; total: number; label: string };
export function calendar(range: number, now: Date) {
  return Array.from({ length: range }, (_, i) => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() - range + i + 1);
    return {
      day: date.toISOString().slice(0, 10),
      label: date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    };
  });
}

export function History<K extends string>({
  title,
  unit,
  series,
  rows,
}: {
  title: string;
  unit: string;
  rows: (range: number) => (Day & Record<K, number>)[];
  series: readonly { key: K; label: string; color: string }[];
}) {
  const [range, setRange] = useState(14);
  const days = rows(range);
  const step = Math.max(1, Math.ceil(Math.max(...days.map((day) => day.total)) / 4));
  const total = days.reduce((sum, day) => sum + day.total, 0);

  return (
    <Panel
      className="history"
      title={title}
      meta={
        <div className="ranges" aria-label="Activity period">
          {[7, 14, 30].map((n) => (
            <button key={n} aria-pressed={range === n} onClick={() => setRange(n)}>
              {n}D
            </button>
          ))}
        </div>
      }
    >
      <div className="summary">
        <strong>{total}</strong> {unit}
        {total === 1 ? "" : "s"} in the last {range} days · UTC
      </div>
      <div className="history-body">
        <div className="plot">
          {[4, 3, 2, 1, 0].map((tick) => (
            <div className="tick" key={tick} style={{ bottom: tick * 25 + "%" }}>
              <span>{tick * step}</span>
            </div>
          ))}
          {days.map((day, i) => {
            const description =
              day.label + " · " + series.map((s) => s.label + " " + day[s.key]).join(", ");
            return (
              <div className="bar" key={day.day} tabIndex={0} aria-label={description} role="img">
                {series.map(
                  (s) =>
                    day[s.key] > 0 && (
                      <i
                        key={s.key}
                        className={s.color}
                        style={{ height: (day[s.key] * 25) / step + "%" }}
                      />
                    ),
                )}
                {(range === 7 || i % (range === 30 ? 5 : 2) === 0) && <small>{day.label}</small>}
                <div
                  className="tip"
                  aria-hidden="true"
                  style={{
                    left: i < range / 3 ? 0 : "auto",
                    right: i >= (range * 2) / 3 ? 0 : "auto",
                  }}
                >
                  <strong>{day.label}</strong>
                  {series.map((s) => (
                    <span key={s.key}>
                      {s.label} · {day[s.key]}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          {!total && <span className="quiet">No activity in this period</span>}
        </div>
        <ul>
          {series.map((s) => (
            <li className={s.color} key={s.key}>
              <span className="series">{s.label}</span>
              <strong>{days.reduce((sum, day) => sum + day[s.key], 0)}</strong>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
