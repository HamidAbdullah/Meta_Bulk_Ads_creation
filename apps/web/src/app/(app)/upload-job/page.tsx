'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';
import { isValidUrl, normalizeUrl } from '@/lib/url';
import { useAuthStore } from '@/stores/auth-store';
import { useWizardStore } from '@/stores/wizard-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ValidationReport } from '@bulk-ads/shared';
import { REQUIRED_FOLDERS } from '@bulk-ads/shared';

const STEPS = [
  'Connect Meta',
  'Campaign',
  'Ad Set',
  'Ad Content',
  'Upload Folder',
  'Validation',
  'Launch',
];

const adContentSchema = z.object({
  primaryText: z.string().min(1, 'Primary text is required'),
  headline: z.string().min(1, 'Headline is required'),
  description: z.string().min(1, 'Description is required'),
  cta: z.string().min(1, 'CTA is required'),
  destinationUrl: z
    .string()
    .min(1, 'Destination URL is required')
    .refine(isValidUrl, 'Enter a valid URL (e.g. https://yoursite.com)'),
});

export default function UploadJobPage() {
  const router = useRouter();
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const w = useWizardStore();
  const [files, setFiles] = useState<FileList | null>(null);
  const [formError, setFormError] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () => api.get<{ id: string; accountName: string }[]>('/meta/accounts', token),
    enabled: w.step >= 1 && !!token,
  });

  const syncCampaigns = useMutation({
    mutationFn: () =>
      api.post(`/meta/accounts/${w.metaAccountId}/sync-campaigns`, undefined, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['campaigns', w.metaAccountId] }),
  });

  const { data: campaigns } = useQuery({
    queryKey: ['campaigns', w.metaAccountId],
    queryFn: () =>
      api.get<{ id: string; name: string }[]>(`/meta/accounts/${w.metaAccountId}/campaigns`, token),
    enabled: w.step >= 2 && !!w.metaAccountId,
  });

  const syncAdSets = useMutation({
    mutationFn: () =>
      api.post(`/meta/accounts/${w.metaAccountId}/sync-ad-sets/${w.campaignId}`, undefined, token),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ad-sets', w.campaignId] }),
  });

  const { data: adSets } = useQuery({
    queryKey: ['ad-sets', w.campaignId],
    queryFn: () =>
      api.get<{ id: string; name: string }[]>(`/meta/campaigns/${w.campaignId}/ad-sets`, token),
    enabled: w.step >= 3 && !!w.campaignId,
  });

  const createJob = useMutation({
    mutationFn: (payload: {
      primaryText: string;
      headline: string;
      description: string;
      cta: string;
      destinationUrl: string;
      publishStatus: 'DRAFT' | 'PUBLISH';
    }) =>
      api.post<{ id: string }>(
        '/jobs',
        {
          name: w.name || `Bulk Upload ${new Date().toLocaleDateString()}`,
          metaAccountId: w.metaAccountId,
          campaignId: w.campaignId,
          adSetId: w.adSetId,
          ...payload,
        },
        token,
      ),
    onSuccess: (job) => {
      setFormError('');
      w.setField('jobId', job.id);
      w.nextStep();
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const validate = useMutation({
    mutationFn: async () => {
      if (!files?.length || !w.jobId) throw new Error('Missing files or job');
      const fd = new FormData();
      Array.from(files).forEach((f) => {
        const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        fd.append('files', f, path);
      });
      return api.upload<{ report: ValidationReport }>(`/upload/jobs/${w.jobId}/validate`, fd, token);
    },
    onSuccess: (res) => {
      w.setField('validationReport', res.report);
      w.nextStep();
    },
  });

  const launch = useMutation({
    mutationFn: () =>
      api.post(`/upload/jobs/${w.jobId}/launch`, { publishStatus: w.publishStatus }, token),
    onSuccess: () => router.push(`/jobs/${w.jobId}`),
  });

  const report = w.validationReport as ValidationReport | null;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-3xl font-bold">Bulk Upload Wizard</h1>
      <div className="flex gap-2 text-xs">
        {STEPS.map((s, i) => (
          <span key={s} className={i + 1 <= w.step ? 'text-primary font-medium' : 'text-muted-foreground'}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      <Progress value={(w.step / 7) * 100} />

      {w.step === 1 && (
        <Card>
          <CardHeader><CardTitle>Step 1: Meta Account</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Job Name</Label>
              <Input value={w.name} onChange={(e) => w.setField('name', e.target.value)} placeholder="Q1 Campaign Bulk" />
            </div>
            <div>
              <Label>Ad Account</Label>
              <select
                className="w-full h-10 border rounded-md px-3"
                value={w.metaAccountId}
                onChange={(e) => w.setField('metaAccountId', e.target.value)}
              >
                <option value="">Select account</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>{a.accountName ?? a.id}</option>
                ))}
              </select>
            </div>
            <Button onClick={w.nextStep} disabled={!w.metaAccountId}>Next</Button>
          </CardContent>
        </Card>
      )}

      {w.step === 2 && (
        <Card>
          <CardHeader><CardTitle>Step 2: Campaign</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncCampaigns.isPending}
              onClick={() => syncCampaigns.mutate()}
            >
              {syncCampaigns.isPending ? 'Syncing...' : 'Sync campaigns from Meta'}
            </Button>
            <div>
              <Label>Campaign</Label>
              <select
                className="w-full h-10 border rounded-md px-3"
                value={w.campaignId}
                onChange={(e) => w.setField('campaignId', e.target.value)}
              >
                <option value="">Select campaign</option>
                {campaigns?.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={w.nextStep} disabled={!w.campaignId}>Next</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 3 && (
        <Card>
          <CardHeader><CardTitle>Step 3: Ad Set</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!w.campaignId || syncAdSets.isPending}
              onClick={() => syncAdSets.mutate()}
            >
              {syncAdSets.isPending ? 'Syncing...' : 'Sync ad sets from Meta'}
            </Button>
            <div>
              <Label>Ad Set</Label>
              <select
                className="w-full h-10 border rounded-md px-3"
                value={w.adSetId}
                onChange={(e) => w.setField('adSetId', e.target.value)}
              >
                <option value="">Select ad set</option>
                {adSets?.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={w.nextStep} disabled={!w.adSetId}>
                Next
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 4 && (
        <Card>
          <CardHeader><CardTitle>Step 4: Ad Content</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Primary Text</Label>
              <Input
                value={w.primaryText}
                onChange={(e) => w.setField('primaryText', e.target.value)}
                placeholder="Main ad copy"
              />
            </div>
            <div>
              <Label>Headline</Label>
              <Input value={w.headline} onChange={(e) => w.setField('headline', e.target.value)} />
            </div>
            <div>
              <Label>Description</Label>
              <Input value={w.description} onChange={(e) => w.setField('description', e.target.value)} />
            </div>
            <div>
              <Label>CTA</Label>
              <Input value={w.cta} onChange={(e) => w.setField('cta', e.target.value)} placeholder="LEARN_MORE" />
            </div>
            <div>
              <Label>Destination URL</Label>
              <Input
                type="url"
                value={w.destinationUrl}
                onChange={(e) => w.setField('destinationUrl', e.target.value)}
                placeholder="https://yoursite.com/landing"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Must include https:// (we add it automatically if you omit the protocol).
              </p>
            </div>
            <div>
              <Label>Publish Status</Label>
              <select
                className="w-full h-10 border rounded-md px-3"
                value={w.publishStatus}
                onChange={(e) => w.setField('publishStatus', e.target.value as 'DRAFT' | 'PUBLISH')}
              >
                <option value="DRAFT">Save as Draft</option>
                <option value="PUBLISH">Publish</option>
              </select>
            </div>
            {formError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                disabled={createJob.isPending}
                onClick={() => {
                  const parsed = adContentSchema.safeParse({
                    primaryText: w.primaryText,
                    headline: w.headline,
                    description: w.description,
                    cta: w.cta,
                    destinationUrl: w.destinationUrl,
                  });
                  if (!parsed.success) {
                    setFormError(parsed.error.errors[0]?.message ?? 'Invalid ad content');
                    return;
                  }
                  const destinationUrl = normalizeUrl(parsed.data.destinationUrl);
                  w.setField('destinationUrl', destinationUrl);
                  createJob.mutate({
                    ...parsed.data,
                    destinationUrl,
                    publishStatus: w.publishStatus,
                  });
                }}
              >
                {createJob.isPending ? 'Creating job...' : 'Save & Continue'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 5 && (
        <Card>
          <CardHeader><CardTitle>Step 5: Upload Creative Folder</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Required structure: {REQUIRED_FOLDERS.join(', ')} with matching indexes (001.jpg, 002.jpg...)
            </p>
            <input
              type="file"
              // @ts-expect-error webkitdirectory
              webkitdirectory=""
              multiple
              onChange={(e) => setFiles(e.target.files)}
            />
            {files && <p className="text-sm">{files.length} files selected</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={() => validate.mutate()} disabled={!files?.length || validate.isPending}>
                Validate
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 6 && report && (
        <Card>
          <CardHeader>
            <CardTitle>Step 6: Validation Report</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-96 overflow-auto">
            <p className={report.valid ? 'text-green-600 font-medium' : 'text-destructive font-medium'}>
              {report.valid ? 'All creatives valid' : 'Validation failed — fix issues before launch'}
            </p>
            <p className="text-sm">Total: {report.totalCreatives} | Valid: {report.validCount} | Invalid: {report.invalidCount}</p>
            {report.creatives.slice(0, 100).map((c) => (
              <div key={c.index} className="text-sm border-b py-1">
                {c.valid ? '✓' : '✗'} Creative {c.index}
                {c.issues.length > 0 && <span className="text-destructive ml-2">{c.issues.join(', ')}</span>}
              </div>
            ))}
            {report.creatives.length > 100 && <p className="text-xs text-muted-foreground">...and {report.creatives.length - 100} more</p>}
            <div className="flex gap-2 pt-4">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={w.nextStep} disabled={!report.valid}>Next</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 7 && (
        <Card>
          <CardHeader><CardTitle>Step 7: Launch Upload</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p>Ready to process {report?.totalCreatives ?? 0} creatives.</p>
            <Button onClick={() => launch.mutate()} disabled={launch.isPending || !report?.valid}>
              {launch.isPending ? 'Launching...' : 'Launch Bulk Upload'}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
