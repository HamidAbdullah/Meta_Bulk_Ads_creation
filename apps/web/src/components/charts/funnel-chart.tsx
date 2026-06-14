'use client';

import { memo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { formatCompact } from '@/lib/intelligence-types';

type FunnelStage = { stage: string; count: number; available: boolean };

const COLORS = ['#1877F2', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e'];

export const AudienceFunnelChart = memo(function AudienceFunnelChart({
  stages,
}: {
  stages: FunnelStage[];
}) {
  const data = stages.filter((s) => s.available && s.count > 0);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <XAxis type="number" tickFormatter={formatCompact} />
        <YAxis type="category" dataKey="stage" width={120} tick={{ fontSize: 11 }} />
        <Tooltip formatter={(v: number) => v.toLocaleString()} />
        <Bar dataKey="count" radius={[0, 4, 4, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
});
