"use client";

import { Bar, BarChart, LabelList, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { formatRupees } from "@/lib/format";

/** Recorded product cost by category, in rupees (the only common unit across g, ml and bottles). */
export function SpendChart({ data, summary }: { data: Array<{ category: string; cost: string }>; summary: string }) {
  const rows = data.map((d) => ({ category: d.category, value: Number(d.cost) }));
  const description = `Recorded product cost by category: ${rows.map((r) => `${r.category} ${formatRupees(r.value)}`).join(", ")}.`;
  return (
    <figure>
      <div role="img" aria-label={description} style={{ height: Math.max(120, rows.length * 46) }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 72, left: 0, bottom: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="category" width={128} tickLine={false} axisLine={false} tick={{ fill: "#1d302a", fontSize: 13, fontWeight: 600 }} />
            <Bar dataKey="value" fill="#194d43" radius={[0, 8, 8, 0]} barSize={22} isAnimationActive={false}>
              <LabelList dataKey="value" position="right" fill="#1d302a" fontSize={13} fontWeight={700} formatter={(v) => formatRupees(Number(v))} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="mt-3 text-[0.98rem] text-charcoal">{summary}</figcaption>
    </figure>
  );
}
