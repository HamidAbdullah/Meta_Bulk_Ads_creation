'use client';

import { memo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { formatSpend } from '@/lib/intelligence-types';

type Point = { date: string; spend: number; impressions?: number; clicks?: number };

export const SpendLineChart = memo(function SpendLineChart({
  data,
  currency,
  dataKey = 'spend',
  color = '#1877F2',
  name = 'Spend',
}: {
  data: Point[];
  currency: string;
  dataKey?: keyof Point;
  color?: string;
  name?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
        <YAxis tickFormatter={(v) => (dataKey === 'spend' ? formatSpend(v, currency) : String(v))} />
        <Tooltip
          formatter={(v: number) =>
            dataKey === 'spend' ? formatSpend(v, currency) : v.toLocaleString()
          }
        />
        <Line
          type="monotone"
          dataKey={dataKey}
          stroke={color}
          strokeWidth={2}
          dot={false}
          name={name}
        />
      </LineChart>
    </ResponsiveContainer>
  );
});
