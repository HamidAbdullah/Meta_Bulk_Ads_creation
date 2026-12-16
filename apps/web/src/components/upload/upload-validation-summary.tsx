'use client';

import type { ValidationReport, ValidationWarning } from '@bulk-ads/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

function warningTone(code: string): 'yellow' | 'orange' | 'blue' {
  if (code === 'MISSING_FOLDER') return 'orange';
  if (code === 'MISSING_INDEX_ASSET' || code === 'DUPLICATE_FILE') return 'yellow';
  return 'blue';
}

const toneClasses = {
  yellow: 'border-amber-300/80 bg-amber-50 text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100',
  orange:
    'border-orange-300/80 bg-orange-50 text-orange-950 dark:border-orange-700/50 dark:bg-orange-950/40 dark:text-orange-100',
  blue: 'border-sky-300/80 bg-sky-50 text-sky-950 dark:border-sky-700/50 dark:bg-sky-950/40 dark:text-sky-100',
  green:
    'border-emerald-300/80 bg-emerald-50 text-emerald-950 dark:border-emerald-700/50 dark:bg-emerald-950/40 dark:text-emerald-100',
} as const;

function WarningCard({ warning }: { warning: ValidationWarning }) {
  const tone = warningTone(warning.code);
  return (
    <div className={cn('rounded-lg border px-3 py-2 text-sm', toneClasses[tone])}>
      <p className="font-medium">⚠ {warning.message}</p>
    </div>
  );
}

export function UploadValidationSummary({
  report,
  mediaType = 'IMAGE',
}: {
  report: ValidationReport;
  mediaType?: 'IMAGE' | 'VIDEO';
}) {
  const mediaLabel = mediaType === 'VIDEO' ? 'Videos' : 'Images';
  const mediaNoun = mediaType === 'VIDEO' ? 'videos' : 'images';
  const summary = report.folderSummary ?? {
    square: 0,
    vertical: 0,
    horizontal: 0,
    creativesToGenerate: report.totalCreatives,
  };
  const warnings = report.warnings ?? [];
  const mapping = report.placementMapping ?? [];
  const recommendations = report.recommendations ?? [];
  const isLaunchable = report.valid && report.status !== 'INVALID';
  const hasWarnings = report.status === 'VALID_WITH_WARNINGS' || warnings.length > 0;

  return (
    <div className="space-y-4">
      <div
        className={cn(
          'rounded-lg border px-4 py-3 text-sm font-medium',
          !isLaunchable
            ? toneClasses.orange
            : hasWarnings
              ? toneClasses.yellow
              : toneClasses.green,
        )}
      >
        {!isLaunchable
          ? 'Validation failed — fix errors before launching'
          : hasWarnings
            ? `Validation passed with warnings — missing placements will use fallback ${mediaNoun}`
            : 'All creatives passed validation'}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Upload Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryStat label={`Square ${mediaLabel}`} value={summary.square} />
            <SummaryStat label={`Vertical ${mediaLabel}`} value={summary.vertical} />
            <SummaryStat label={`Horizontal ${mediaLabel}`} value={summary.horizontal} />
            <SummaryStat label="Creatives to Generate" value={summary.creativesToGenerate} emphasize />
          </div>
        </CardContent>
      </Card>

      {mapping.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Placement Mapping</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {mapping.map((entry) => (
              <div
                key={entry.placement}
                className={cn(
                  'flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between',
                  entry.isFallback ? toneClasses.yellow : 'border-border bg-muted/20',
                )}
              >
                <span className="font-medium">{entry.label}</span>
                <span className="text-muted-foreground">
                  {entry.sourceLabel
                    ? entry.isFallback
                      ? `← ${entry.sourceLabel} ${mediaLabel} (Fallback)`
                      : `← ${entry.sourceLabel} ${mediaLabel}`
                    : '← No source available'}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {warnings.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Warnings (not errors)</h3>
          <p className="text-xs text-muted-foreground">
            Your upload is valid. These notes explain placement fallbacks — ads can still proceed when
            launch is available.
          </p>
          <div className="max-h-56 space-y-2 overflow-auto">
            {warnings.slice(0, 20).map((w, i) => (
              <WarningCard key={`${w.code}-${w.creativeIndex ?? '*'}-${i}`} warning={w} />
            ))}
            {warnings.length > 20 && (
              <p className="text-xs text-muted-foreground">…and {warnings.length - 20} more warnings</p>
            )}
          </div>
        </div>
      )}

      {report.issues.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-destructive">Errors</h3>
          <div className="max-h-40 space-y-1 overflow-auto rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
            {report.issues.slice(0, 10).map((issue, i) => (
              <p key={`${issue.code}-${issue.creativeIndex}-${i}`} className="text-destructive">
                {issue.message}
              </p>
            ))}
            {report.issues.length > 10 && (
              <p className="text-xs text-muted-foreground">…and {report.issues.length - 10} more</p>
            )}
          </div>
        </div>
      )}

      {recommendations.length > 0 && isLaunchable && (
        <div className={cn('space-y-2 rounded-lg border px-4 py-3', toneClasses.blue)}>
          <h3 className="text-sm font-semibold">Recommendations</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {recommendations.map((rec) => (
              <li key={rec}>{rec}</li>
            ))}
          </ul>
          {hasWarnings && (
            <p className="pt-1 text-sm">
              Using fallback {mediaNoun} may reduce CTR, creative quality, and Meta optimization
              performance. Ads will still run successfully when launch is available.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: number;
  emphasize?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border px-3 py-2',
        emphasize ? toneClasses.green : 'border-border bg-muted/20',
      )}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
