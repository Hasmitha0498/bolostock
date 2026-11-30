"use client";

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDateKey, formatNumber, formatWeekdayShort, unitLabel } from "@/lib/format";

/** Seven-day recorded use for one product, in that product's own unit. */
export function UsageBarChart({ data, unit, summary }: { data: Array<{ day: string; quantity: string }>; unit: string; summary: string }) {
  const rows = data.map((d) => ({ day: d.day, label: formatWeekdayShort(d.day), value: Number(d.quantity) }));
  const description = `Recorded use per day in ${unitLabel(unit)}: ${rows.map((r) => `${formatDateKey(r.day)} ${formatNumber(r.value)}`).join(", ")}.`;
  return (
    <figure>
      <div role="img" aria-label={description} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 22, right: 4, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e2e4dc" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#4f5d57", fontSize: 13 }} />
            <YAxis tickLine={false} axisLine={false} tick={{ fill: "#4f5d57", fontSize: 12 }} allowDecimals={false} width={48} />
            <Tooltip
              cursor={{ fill: "#e3eee8" }}
              formatter={(v) => [`${formatNumber(Number(v))} ${unitLabel(unit)}`, "Used"]}
              labelFormatter={(_, payload) => (payload?.[0] ? formatDateKey(String(payload[0].payload.day)) : "")}
            />
            <Bar dataKey="value" fill="#194d43" radius={[8, 8, 0, 0]} maxBarSize={44} isAnimationActive={false}>
              <LabelList dataKey="value" position="top" fill="#1d302a" fontSize={12} fontWeight={700} formatter={(v) => formatNumber(Number(v))} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-3 text-[0.98rem] text-charcoal">{summary}</figcaption>
    </figure>
  );
}
