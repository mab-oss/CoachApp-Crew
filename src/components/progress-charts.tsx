"use client";

import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Bar, Line } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Filler, Tooltip, Legend);

const grid = "rgba(148, 163, 184, 0.12)";
const tick = "rgba(148, 163, 184, 0.75)";

const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      labels: { color: tick, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { size: 11 } },
    },
    tooltip: {
      backgroundColor: "#0f172a",
      borderColor: "rgba(148,163,184,0.25)",
      borderWidth: 1,
      titleColor: "#f8fafc",
      bodyColor: "#cbd5e1",
    },
  },
  scales: {
    x: { grid: { color: grid }, ticks: { color: tick, font: { size: 10 } } },
    y: { grid: { color: grid }, ticks: { color: tick, font: { size: 10 } }, beginAtZero: true },
  },
} as const;

export function ProgressCharts({
  volume,
  e1rmLabels,
  series,
}: {
  volume: { label: string; value: number }[];
  e1rmLabels: string[];
  series: { name: string; values: (number | null)[] }[];
}) {
  const palette = ["#34d399", "#60a5fa", "#fbbf24", "#f472b6", "#a78bfa"];

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Weekly volume (kg lifted)</p>
        <div className="h-64">
          <Bar
            data={{
              labels: volume.map((point) => point.label),
              datasets: [
                {
                  label: "Volume",
                  data: volume.map((point) => point.value),
                  backgroundColor: "rgba(52, 211, 153, 0.55)",
                  borderColor: "#34d399",
                  borderWidth: 1,
                  borderRadius: 6,
                },
              ],
            }}
            options={baseOptions}
          />
        </div>
      </div>
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Estimated 1RM trend (kg)
        </p>
        <div className="h-64">
          <Line
            data={{
              labels: e1rmLabels,
              datasets: series.map((entry, index) => ({
                label: entry.name,
                data: entry.values,
                borderColor: palette[index % palette.length],
                backgroundColor: `${palette[index % palette.length]}22`,
                pointBackgroundColor: palette[index % palette.length],
                pointRadius: 3,
                tension: 0.3,
                fill: false,
                spanGaps: true,
              })),
            }}
            options={{ ...baseOptions, spanGaps: true }}
          />
        </div>
      </div>
    </div>
  );
}
