'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from '@/lib/api';
import { isValidUrl, normalizeUrl } from '@/lib/url';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
import {
  useWizardStore,
  waitForWizardHydration,
  shouldResumeWizardJob,
  WIZARD_MAX_STEP,
} from '@/stores/wizard-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CtaPicker } from '@/components/ads/cta-picker';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ValidationReport } from '@bulk-ads/shared';
import { isMessagingTargeting, validateWebsiteTrafficAdCompatibility } from '@bulk-ads/shared';
import { MetaLaunchAssetValidationCard } from '@/components/meta/meta-launch-asset-validation-card';
import { UploadValidationSummary } from '@/components/upload/upload-validation-summary';
import type { MetaLaunchAssetValidation } from '@/lib/meta-launch-validation-types';
import { ApiError } from '@/lib/api';
import { queryKeys } from '@/lib/query-keys';
import { CREDIT_COSTS, publishCreditCost } from '@bulk-ads/shared';
import { ConfirmCreditDialog, InsufficientCreditsModal } from '@/components/credits/credit-dialogs';
import { CreditCostBadge } from '@/components/credits/credit-cost-badge';
import { useCreditsWallet, useInvalidateCredits, formatCredits } from '@/hooks/use-credits';

const STEPS = [
  'Media Type',
  'Connect Meta',
  'Campaign',
  'Ad Set',
  'Ad Content',
  'Upload Folder',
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

function UploadJobWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const qc = useQueryClient();
  const w = useWizardStore();
  const [entryReady, setEntryReady] = useState(false);
  const [resumedJobStatus, setResumedJobStatus] = useState<string | null>(null);

  // Bulk upload entry: resume only failed / in-progress jobs; otherwise Create New.
  useEffect(() => {
    let cancelled = false;

    async function resolveEntry() {
      await waitForWizardHydration();
      if (cancelled) return;

      if (searchParams.get('fresh') === '1') {
        useWizardStore.getState().reset();
        setResumedJobStatus(null);
        setEntryReady(true);
        router.replace('/upload-job');
        return;
      }

      const state = useWizardStore.getState();

      if (!token) {
        setEntryReady(true);
        return;
      }

      if (!state.jobId) {
        // Leftover launch/upload local state without a job → Create New
        if (state.validationReport || state.step >= 6) {
          useWizardStore.getState().reset();
        }
        setResumedJobStatus(null);
        setEntryReady(true);
        return;
      }

      try {
        const job = await api.get<{ id: string; status: string; validationReport?: unknown }>(
          `/jobs/${state.jobId}`,
          token,
        );
        if (cancelled) return;

        const hasReport = Boolean(job.validationReport ?? state.validationReport);
        if (shouldResumeWizardJob(job.status, hasReport)) {
          setResumedJobStatus(job.status);
          if (job.validationReport && !state.validationReport) {
            useWizardStore.getState().setField('validationReport', job.validationReport);
          }
        } else {
          useWizardStore.getState().reset();
          setResumedJobStatus(null);
        }
      } catch {
        if (cancelled) return;
        useWizardStore.getState().reset();
        setResumedJobStatus(null);
      }

      setEntryReady(true);
    }

    void resolveEntry();
    return () => {
      cancelled = true;
    };
  }, [token, searchParams, router]);

  useEffect(() => {
    if (w.step > WIZARD_MAX_STEP) {
      useWizardStore.getState().setField('step', WIZARD_MAX_STEP);
    }
  }, [w.step]);

  useEffect(() => {
    if (!w.jobId || !token) return;
    const wizardState = {
      step: w.step,
      metaAccountId: w.metaAccountId,
      campaignId: w.campaignId,
      adSetId: w.adSetId,
      name: w.name,
      publishStatus: w.publishStatus,
    };
    void api.patch(`/upload/jobs/${w.jobId}/checkpoint`, { checkpoint: { wizardState } }, token).catch(() => {});
  }, [w.jobId, w.step, w.metaAccountId, w.campaignId, w.adSetId, w.name, w.publishStatus, token]);
  const [files, setFiles] = useState<FileList | null>(null);
  const [formError, setFormError] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [launchAssetError, setLaunchAssetError] = useState<MetaLaunchAssetValidation | null>(null);
  const [confirmLaunchOpen, setConfirmLaunchOpen] = useState(false);
  const [insufficientOpen, setInsufficientOpen] = useState(false);
  const creditsWallet = useCreditsWallet();
  const invalidateCredits = useInvalidateCredits();
  const [syncError, setSyncError] = useState('');
  const autoSyncedCampaignsFor = useRef<string | null>(null);
  const autoSyncedAdSetsFor = useRef<string | null>(null);

  const setWizardField = useWizardStore((s) => s.setField);
  const wizardMetaAccountId = useWizardStore((s) => s.metaAccountId);
  const autoSelectedMetaAccount = useRef(false);

  const { data: accounts } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<{ id: string; accountName: string; metaAccountId: string; isSelected?: boolean }[]>(
        '/meta/accounts',
        token,
      ),
    enabled: w.step >= 2 && !!token,
  });

  useEffect(() => {
    autoSelectedMetaAccount.current = false;
  }, [filterAccountId]);

  useEffect(() => {
    if (!accounts?.length || wizardMetaAccountId || autoSelectedMetaAccount.current) return;
    const resolvedFilterId =
      filterAccountId && isMetaAccountDbId(filterAccountId)
        ? filterAccountId
        : filterAccountId
          ? accounts.find(
              (a) =>
                a.accountName?.toLowerCase() === filterAccountId.toLowerCase() ||
                a.metaAccountId === filterAccountId,
            )?.id
          : undefined;
    const preferredFromFilter = resolvedFilterId
      ? accounts.find((a) => a.id === resolvedFilterId)
      : undefined;
    const preferred =
      preferredFromFilter ??
      accounts.find((a) => a.isSelected) ??
      accounts.find((a) => isMetaAccountDbId(a.id)) ??
      accounts[0];
    if (preferred?.id && isMetaAccountDbId(preferred.id)) {
      autoSelectedMetaAccount.current = true;
      setWizardField('metaAccountId', preferred.id);
    }
  }, [accounts, wizardMetaAccountId, filterAccountId, setWizardField]);

  const selectedAccount = accounts?.find((a) => a.id === w.metaAccountId);

  const {
    data: launchAssetValidation,
    isLoading: launchAssetValidationLoading,
    refetch: refetchLaunchAssetValidation,
  } = useQuery({
    queryKey: ['meta-validate-launch-assets', w.metaAccountId],
    queryFn: () =>
      api.get<MetaLaunchAssetValidation>(
        `/meta/validate-launch-assets?metaAccountId=${encodeURIComponent(w.metaAccountId)}`,
        token,
      ),
    enabled: !!w.metaAccountId && isMetaAccountDbId(w.metaAccountId) && !!token && w.step >= 2,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (launchAssetValidation && !launchAssetValidation.valid) {
      setLaunchAssetError(launchAssetValidation);
    } else if (launchAssetValidation?.valid) {
      setLaunchAssetError(null);
    }
  }, [launchAssetValidation]);

  const assetsReadyForLaunch = launchAssetValidation?.valid === true;

  const syncCampaigns = useMutation({
    mutationFn: () =>
      api.post(`/meta/accounts/${w.metaAccountId}/sync-campaigns`, undefined, token),
    onSuccess: () => {
      setSyncError('');
      qc.invalidateQueries({ queryKey: queryKeys.metaAccountCampaigns(w.metaAccountId) });
      qc.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (e: Error) => setSyncError(e.message),
  });

  const {
    data: campaigns,
    isFetched: campaignsFetched,
    isLoading: campaignsLoading,
  } = useQuery({
    queryKey: queryKeys.metaAccountCampaigns(w.metaAccountId),
    queryFn: () =>
      api.get<{ id: string; name: string; objective?: string | null }[]>(
        `/meta/accounts/${w.metaAccountId}/campaigns`,
        token,
      ),
    enabled: w.step >= 3 && !!w.metaAccountId && !!token,
  });

  useEffect(() => {
    if (autoSyncedCampaignsFor.current !== w.metaAccountId) {
      autoSyncedCampaignsFor.current = null;
    }
  }, [w.metaAccountId]);

  useEffect(() => {
    if (
      w.step === 3 &&
      w.metaAccountId &&
      campaignsFetched &&
      !campaigns?.length &&
      !syncCampaigns.isPending &&
      autoSyncedCampaignsFor.current !== w.metaAccountId
    ) {
      autoSyncedCampaignsFor.current = w.metaAccountId;
      syncCampaigns.mutate();
    }
  }, [w.step, w.metaAccountId, campaignsFetched, campaigns?.length, syncCampaigns.isPending, syncCampaigns]);

  const syncAdSets = useMutation({
    mutationFn: () =>
      api.post(`/meta/accounts/${w.metaAccountId}/sync-ad-sets/${w.campaignId}`, undefined, token),
    onSuccess: () => {
      setSyncError('');
      qc.invalidateQueries({ queryKey: ['ad-sets', w.campaignId] });
    },
    onError: (e: Error) => setSyncError(e.message),
  });

  const {
    data: adSets,
    isFetched: adSetsFetched,
  } = useQuery({
    queryKey: ['ad-sets', w.campaignId],
    queryFn: () =>
      api.get<
        {
          id: string;
          name: string;
          optimizationGoal?: string | null;
          destinationType?: string | null;
        }[]
      >(`/meta/campaigns/${w.campaignId}/ad-sets`, token),
    enabled: w.step >= 4 && !!w.campaignId && !!token,
  });

  useEffect(() => {
    if (autoSyncedAdSetsFor.current !== w.campaignId) {
      autoSyncedAdSetsFor.current = null;
    }
  }, [w.campaignId]);

  useEffect(() => {
    if (
      w.step === 4 &&
      w.campaignId &&
      adSetsFetched &&
      !adSets?.length &&
      !syncAdSets.isPending &&
      autoSyncedAdSetsFor.current !== w.campaignId
    ) {
      autoSyncedAdSetsFor.current = w.campaignId;
      syncAdSets.mutate();
    }
  }, [w.step, w.campaignId, adSetsFetched, adSets?.length, syncAdSets.isPending, syncAdSets]);

  const selectedCampaign = campaigns?.find((c) => c.id === w.campaignId);
  const selectedAdSet = adSets?.find((a) => a.id === w.adSetId);
  const localObjectiveMismatch =
    w.campaignId &&
    w.adSetId &&
    isMessagingTargeting({
      campaignObjective: selectedCampaign?.objective,
      optimizationGoal: selectedAdSet?.optimizationGoal,
      destinationType: selectedAdSet?.destinationType,
    });

  const normalizedPreviewUrl =
    w.destinationUrl && isValidUrl(w.destinationUrl) ? normalizeUrl(w.destinationUrl) : '';

  const { data: objectiveCheck } = useQuery({
    queryKey: ['objective-compatibility', w.campaignId, w.adSetId, w.cta, normalizedPreviewUrl],
    queryFn: () => {
      const params = new URLSearchParams({
        campaignId: w.campaignId,
        adSetId: w.adSetId,
        cta: w.cta.trim().toUpperCase() || 'LEARN_MORE',
        destinationUrl: normalizedPreviewUrl || 'https://example.com',
      });
      return api.get<{
        compatible: boolean;
        message?: string;
        details: string[];
      }>(`/meta/objective-compatibility?${params}`, token);
    },
    enabled:
      w.step >= 5 &&
      !!w.campaignId &&
      !!w.adSetId &&
      !!w.cta.trim() &&
      !!normalizedPreviewUrl &&
      !!token,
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
          mediaType: w.mediaType,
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

      const isVideo = w.mediaType === 'VIDEO';
      const maxFileBytes = isVideo ? 2 * 1024 * 1024 * 1024 : 100 * 1024 * 1024;
      const maxFiles = isVideo ? 10_000 : 50_000;
      const capLabel = isVideo ? '2 GB' : '100 MB';
      const noun = isVideo ? 'Video' : 'Image';

      if (files.length > maxFiles) {
        throw new Error(
          `Too many files. Maximum is ${maxFiles.toLocaleString()} ${noun.toLowerCase()}s per upload.`,
        );
      }
      for (const f of Array.from(files)) {
        if (f.size > maxFileBytes) {
          throw new Error(`${noun} exceeds maximum size (${capLabel}): ${f.name}`);
        }
      }

      const fd = new FormData();
      Array.from(files).forEach((f) => {
        const relativePath =
          (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        fd.append('files', f);
        fd.append('relativePaths', relativePath);
      });
      uploadAbortRef.current?.abort();
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setUploadProgress(0);
      return api.uploadWithProgress<{ jobId: string; report: ValidationReport; storagePath: string }>(
        `/upload/jobs/${w.jobId}/validate`,
        fd,
        token,
        {
          onProgress: setUploadProgress,
          signal: controller.signal,
          mediaType: w.mediaType,
        },
      );
    },
    onSuccess: (res) => {
      setFormError('');
      setUploadProgress(100);
      uploadAbortRef.current = null;
      w.setField('validationReport', res.report);
      w.nextStep();
    },
    onError: (e: Error) => {
      uploadAbortRef.current = null;
      setUploadProgress(0);
      if (e.message !== 'Upload cancelled') {
        setFormError(e.message);
      }
    },
  });

  const launch = useMutation({
    mutationFn: () =>
      api.post(`/upload/jobs/${w.jobId}/launch`, { publishStatus: w.publishStatus }, token),
    onSuccess: () => {
      invalidateCredits();
      const id = useWizardStore.getState().jobId;
      useWizardStore.getState().reset();
      setResumedJobStatus(null);
      router.push(`/jobs/${id}`);
    },
    onError: (e: Error) => {
      if (/Insufficient credits/i.test(e.message)) {
        setInsufficientOpen(true);
      }
      if (e instanceof ApiError && e.details && typeof e.details === 'object') {
        const details = e.details as MetaLaunchAssetValidation;
        if (details.valid === false) {
          setLaunchAssetError(details);
          setFormError(details.message);
          return;
        }
      }
      setFormError(e.message);
    },
  });

  const report = w.validationReport as ValidationReport | null;

  if (!entryReady) {
    return (
      <div className="max-w-3xl space-y-6">
        <h1 className="text-3xl font-bold">Bulk Upload Wizard</h1>
        <p className="text-sm text-muted-foreground">Loading wizard…</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">Bulk Upload Wizard</h1>
        {(w.jobId || w.step > 1) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              useWizardStore.getState().reset();
              setResumedJobStatus(null);
              setFiles(null);
              setFormError('');
              setLaunchAssetError(null);
              router.replace('/upload-job?fresh=1');
            }}
          >
            Start new upload
          </Button>
        )}
      </div>
      {resumedJobStatus && (
        <p className="text-sm text-muted-foreground rounded-lg border bg-muted/30 px-3 py-2">
          Resuming job ({resumedJobStatus.replace(/_/g, ' ').toLowerCase()}). Use{' '}
          <strong>Start new upload</strong> to discard and create a new bulk upload.
        </p>
      )}
      <div className="flex gap-2 text-xs">
        {STEPS.map((s, i) => (
          <span key={s} className={i + 1 <= w.step ? 'text-primary font-medium' : 'text-muted-foreground'}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      <Progress value={(w.step / WIZARD_MAX_STEP) * 100} />

      {w.step === 1 && (
        <Card>
          <CardHeader><CardTitle>Step 1: Media Type</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Choose the type of creative assets you will upload for each ad.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => w.setField('mediaType', 'IMAGE')}
                className={`rounded-lg border p-4 text-left transition-colors ${
                  w.mediaType === 'IMAGE' ? 'border-primary bg-primary/5' : 'border-border'
                }`}
              >
                <p className="font-medium">Image Ads</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Upload Square, Vertical, and/or Horizontal placement folders. Missing placements
                  are filled automatically with smart fallbacks.
                </p>
              </button>
              <button
                type="button"
                onClick={() => w.setField('mediaType', 'VIDEO')}
                className={`rounded-lg border p-4 text-left transition-colors ${
                  w.mediaType === 'VIDEO' ? 'border-primary bg-primary/5' : 'border-border'
                }`}
              >
                <p className="font-medium">Video Ads</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Same folder structure as images (square / vertical / horizontal or size names).
                  Videos upload to Meta Advideos and launch with placement Asset Feed Spec.
                </p>
              </button>
            </div>
            <Button onClick={w.nextStep}>Next</Button>
          </CardContent>
        </Card>
      )}

      {w.step === 2 && (
        <Card>
          <CardHeader><CardTitle>Step 2: Meta Account</CardTitle></CardHeader>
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
                onChange={(e) => {
                  w.setField('metaAccountId', e.target.value);
                  w.setField('campaignId', '');
                  w.setField('adSetId', '');
                }}
              >
                <option value="">Select account</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName ?? a.metaAccountId} (act_{a.metaAccountId})
                  </option>
                ))}
              </select>
            </div>
            <MetaLaunchAssetValidationCard
              compact
              validation={launchAssetError ?? launchAssetValidation ?? null}
              loading={launchAssetValidationLoading && !!w.metaAccountId}
            />
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                onClick={w.nextStep}
                disabled={
                  !w.metaAccountId ||
                  launchAssetValidationLoading ||
                  (launchAssetValidation != null && !assetsReadyForLaunch)
                }
              >
                Next
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 3 && (
        <Card>
          <CardHeader><CardTitle>Step 3: Campaign</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!w.metaAccountId ? (
              <p className="text-sm text-destructive">No ad account selected. Go back to Step 2.</p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Ad account: <strong>{selectedAccount?.accountName ?? w.metaAccountId}</strong>
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncCampaigns.isPending}
                  onClick={() => syncCampaigns.mutate()}
                >
                  {syncCampaigns.isPending ? 'Syncing from Meta...' : 'Sync campaigns from Meta'}
                </Button>
                {(syncCampaigns.isPending || campaignsLoading) && (
                  <p className="text-sm text-muted-foreground">Loading campaigns...</p>
                )}
                {syncError && <p className="text-sm text-destructive">{syncError}</p>}
                <div>
                  <Label>Campaign</Label>
                  <select
                    className="w-full h-10 border rounded-md px-3"
                    value={w.campaignId}
                    onChange={(e) => {
                      w.setField('campaignId', e.target.value);
                      w.setField('adSetId', '');
                    }}
                  >
                    <option value="">Select campaign</option>
                    {campaigns?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.objective ? ` (${c.objective})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {campaignsFetched && !campaigns?.length && !syncCampaigns.isPending && (
                  <p className="text-sm text-amber-700">
                    No campaigns found for this ad account. Click sync above, or create a campaign in Meta Ads Manager first.
                  </p>
                )}
              </>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={w.nextStep} disabled={!w.campaignId}>Next</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 4 && (
        <Card>
          <CardHeader><CardTitle>Step 4: Ad Set</CardTitle></CardHeader>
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
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.optimizationGoal ? ` — ${a.optimizationGoal}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {localObjectiveMismatch && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                This campaign uses Messenger optimization and cannot be used with website traffic ads.
                Select a Traffic, Sales, Awareness, or Engagement campaign/ad set instead.
              </div>
            )}
            {selectedAdSet?.optimizationGoal === 'REPLIES' && (
              <p className="text-sm text-amber-700">
                Ad set optimization is REPLIES — compatible only with Messenger ads, not website links.
              </p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={w.nextStep} disabled={!w.adSetId || Boolean(localObjectiveMismatch)}>
                Next
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 5 && (
        <Card>
          <CardHeader><CardTitle>Step 5: Ad Content</CardTitle></CardHeader>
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
            <div className="space-y-2">
              <Label>Call to action</Label>
              <p className="text-xs text-muted-foreground">
                Loaded from your Meta ad account (recent creatives) plus standard options.
              </p>
              {w.metaAccountId ? (
                <CtaPicker
                  metaAccountId={w.metaAccountId}
                  value={w.cta}
                  onChange={(cta) => w.setField('cta', cta)}
                />
              ) : (
                <p className="text-sm text-amber-600">Go back to Step 2 and select an ad account.</p>
              )}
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
            {objectiveCheck && !objectiveCheck.compatible && (
              <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                {objectiveCheck.message}
              </div>
            )}
            {formError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                disabled={createJob.isPending || objectiveCheck?.compatible === false}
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

                  const localCheck = validateWebsiteTrafficAdCompatibility(
                    {
                      campaignObjective: selectedCampaign?.objective,
                      optimizationGoal: selectedAdSet?.optimizationGoal,
                      destinationType: selectedAdSet?.destinationType,
                    },
                    { cta: parsed.data.cta, destinationUrl },
                  );
                  if (!localCheck.compatible) {
                    setFormError(localCheck.message ?? 'Campaign objective mismatch');
                    return;
                  }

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

      {w.step === 6 && (
        <Card>
          <CardHeader><CardTitle>Step 6: Upload Creative Folder</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Select your <strong>main folder</strong> (e.g. Casuals). Include any combination of
              placement subfolders — use <strong>size</strong> names or <strong>placement</strong> names
              (same for images and videos). Missing placements use smart fallbacks:
            </p>
            <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
              <li>
                Square — <code className="text-xs">1080X1080</code> or <code className="text-xs">square</code>
              </li>
              <li>
                Vertical — <code className="text-xs">1080X1920</code>,{' '}
                <code className="text-xs">vertical</code>, or <code className="text-xs">story</code>
              </li>
              <li>
                Horizontal — <code className="text-xs">1200X628</code>,{' '}
                <code className="text-xs">horizontal</code>, or <code className="text-xs">landscape</code>
              </li>
            </ul>
            <div className="rounded-lg border border-sky-300/80 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:border-sky-700/50 dark:bg-sky-950/40 dark:text-sky-100">
              <p className="font-medium">Recommended</p>
              <p className="mt-0.5">
                Upload all three placement types for best Meta performance. Single-folder and
                two-folder uploads are fully supported.
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              {w.mediaType === 'VIDEO' ? (
                <>
                  Name videos by index: <code className="text-xs">001.mp4</code> or{' '}
                  <code className="text-xs">1080x1080 01.mp4</code>… Accepted: .mp4, .mov, .webm.
                </>
              ) : (
                <>
                  Name images by index: <code className="text-xs">001.jpg</code> or{' '}
                  <code className="text-xs">1080x1080 01.jpg</code>… Accepted: .jpg, .jpeg, .png,
                  .webp.
                </>
              )}{' '}
              Folder names are case-insensitive. Creatives are built from all indexes found — never
              discarded when a placement is missing.
            </p>
            <input
              type="file"
              // @ts-expect-error webkitdirectory
              webkitdirectory=""
              multiple
              onChange={(e) => setFiles(e.target.files)}
            />
            {files && (
              <p className="text-sm">
                {files.length.toLocaleString()} files selected
                {w.mediaType === 'VIDEO'
                  ? ' (max 2 GB each, up to 10,000 files)'
                  : ' (max 100 MB each, up to 50,000 files)'}
              </p>
            )}
            {validate.isPending && (
              <div className="space-y-2">
                <Progress value={uploadProgress} />
                <p className="text-sm font-medium">
                  {uploadProgress >= 100
                    ? 'Completed'
                    : uploadProgress > 0
                      ? `Uploading… ${uploadProgress}%`
                      : 'Uploading…'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Files stream to disk on the server. Validation runs after the upload finishes.
                </p>
              </div>
            )}
            {formError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep} disabled={validate.isPending}>
                Back
              </Button>
              {validate.isPending ? (
                <Button
                  variant="destructive"
                  onClick={() => uploadAbortRef.current?.abort()}
                >
                  Cancel upload
                </Button>
              ) : (
                <Button onClick={() => validate.mutate()} disabled={!files?.length}>
                  Upload & Validate
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 7 && report && (
        <Card>
          <CardHeader>
            <CardTitle>Step 7: Launch bulk upload</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border p-3 bg-muted/20">
                <p className="text-xs text-muted-foreground">Campaign</p>
                <p className="font-medium">{selectedCampaign?.name ?? '—'}</p>
              </div>
              <div className="rounded-lg border p-3 bg-muted/20">
                <p className="text-xs text-muted-foreground">Ad set</p>
                <p className="font-medium">
                  {selectedAdSet?.name ?? adSets?.find((a) => a.id === w.adSetId)?.name ?? '—'}
                </p>
              </div>
            </div>

            <UploadValidationSummary report={report} mediaType={w.mediaType} />

            {(() => {
              const count = report.totalCreatives ?? 0;
              const unit =
                w.mediaType === 'VIDEO' ? CREDIT_COSTS.videoAd : CREDIT_COSTS.imageAd;
              const estimated = count * unit;
              return (
                <div className="rounded-lg border p-3 text-sm space-y-2 bg-[#1877F2]/5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">Estimated credit cost</span>
                    <CreditCostBadge
                      costKey={w.mediaType === 'VIDEO' ? 'videoAd' : 'imageAd'}
                      amount={estimated}
                    />
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {count} {w.mediaType === 'VIDEO' ? 'video' : 'image'} creatives × {unit} credits
                    {creditsWallet.data
                      ? ` · available ${formatCredits(creditsWallet.data.available)}`
                      : ''}
                  </p>
                </div>
              );
            })()}

            <div className="rounded-lg border p-3 text-sm bg-muted/20 space-y-1">
              <p>
                <span className="text-muted-foreground">Publish:</span>{' '}
                <strong>{w.publishStatus === 'PUBLISH' ? 'Live' : 'Draft'}</strong>
              </p>
            </div>

            <MetaLaunchAssetValidationCard
              compact
              validation={launchAssetError ?? launchAssetValidation ?? null}
              loading={launchAssetValidationLoading}
            />
            {formError && !launchAssetError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                className="bg-[#1877F2] hover:bg-[#166fe0]"
                onClick={() => {
                  setFormError('');
                  void refetchLaunchAssetValidation().then(({ data }) => {
                    if (data && !data.valid) {
                      setLaunchAssetError(data);
                      setFormError(data.message);
                      return;
                    }
                    const count = report.totalCreatives ?? 0;
                    const unit = publishCreditCost(w.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE');
                    const estimated = count * unit;
                    if (creditsWallet.data && creditsWallet.data.available < estimated) {
                      setInsufficientOpen(true);
                      return;
                    }
                    setConfirmLaunchOpen(true);
                  });
                }}
                disabled={
                  launch.isPending ||
                  !report.valid ||
                  report.status === 'INVALID' ||
                  launchAssetValidationLoading ||
                  !assetsReadyForLaunch
                }
              >
                {launch.isPending ? 'Launching…' : 'Launch bulk upload'}
              </Button>
            </div>

            <ConfirmCreditDialog
              open={confirmLaunchOpen}
              onOpenChange={setConfirmLaunchOpen}
              title="Confirm publish"
              credits={
                (report.totalCreatives ?? 0) *
                publishCreditCost(w.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE')
              }
              description="Credits will be reserved now and committed as each Meta ad succeeds. Failures are refunded."
              confirming={launch.isPending}
              onConfirm={() => {
                setConfirmLaunchOpen(false);
                launch.mutate();
              }}
            />
            <InsufficientCreditsModal
              open={insufficientOpen}
              onOpenChange={setInsufficientOpen}
              needed={
                (report.totalCreatives ?? 0) *
                publishCreditCost(w.mediaType === 'VIDEO' ? 'VIDEO' : 'IMAGE')
              }
              available={creditsWallet.data?.available ?? 0}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function UploadJobPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl space-y-6">
          <h1 className="text-3xl font-bold">Bulk Upload Wizard</h1>
          <p className="text-sm text-muted-foreground">Loading wizard…</p>
        </div>
      }
    >
      <UploadJobWizard />
    </Suspense>
  );
}
