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
import { formatChartAxisValue, formatSpend } from '@/lib/intelligence-types';

type Point = { date: string; spend: number; impressions?: number; clicks?: number };

export type ChartValueFormat = 'currency' | 'number';

export const SpendLineChart = memo(function SpendLineChart({
  data,
  currency,
  dataKey = 'spend',
  color = '#1877F2',
  name = 'Spend',
  valueFormat = 'currency',
}: {
  data: Point[];
  currency: string;
  dataKey?: keyof Point;
  color?: string;
  name?: string;
  /** currency = ad spend; number = counts (uploads, impressions, etc.) */
  valueFormat?: ChartValueFormat;
}) {
  const isCurrency = valueFormat === 'currency' && dataKey === 'spend';

  const formatValue = (v: number) =>
    isCurrency ? formatSpend(v, currency) : v.toLocaleString();

  return (
    <ResponsiveContainer width="100%" height="100%" minHeight={220}>
      <LineChart
        data={data}
        margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
      >
        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 10 }}
          tickMargin={6}
          minTickGap={24}
        />
        <YAxis
          width={isCurrency ? 76 : 48}
          tick={{ fontSize: 10 }}
          tickFormatter={(v) =>
            formatChartAxisValue(v, isCurrency ? 'currency' : 'number', currency)
          }
        />
        <Tooltip formatter={(v: number) => formatValue(v)} labelFormatter={(label) => label} />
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
