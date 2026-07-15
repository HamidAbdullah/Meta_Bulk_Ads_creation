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
import { useWizardStore, WIZARD_MAX_STEP } from '@/stores/wizard-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CtaPicker } from '@/components/ads/cta-picker';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ValidationReport } from '@bulk-ads/shared';
import { REQUIRED_FOLDERS, isMessagingTargeting, validateWebsiteTrafficAdCompatibility } from '@bulk-ads/shared';
import { MetaLaunchAssetValidationCard } from '@/components/meta/meta-launch-asset-validation-card';
import type { MetaLaunchAssetValidation } from '@/lib/meta-launch-validation-types';
import { ApiError } from '@/lib/api';

const STEPS = [
  'Media Type',
  'Connect Meta',
  'Campaign',
  'Ad Set',
  'Ad Content',
  'Upload Folder',
  'Validation',
  'Review',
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

  useEffect(() => {
    if (searchParams.get('fresh') === '1') {
      useWizardStore.getState().reset();
      router.replace('/upload-job');
    }
  }, [searchParams, router]);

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
  const [launchAssetError, setLaunchAssetError] = useState<MetaLaunchAssetValidation | null>(null);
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
    if (launchAssetValidation) {
      console.log('[validate-launch-assets]', {
        valid: launchAssetValidation.valid,
        placementMode: launchAssetValidation.placementMode,
        requiresInstagram: launchAssetValidation.requiresInstagram,
        code: launchAssetValidation.valid === false ? launchAssetValidation.code : undefined,
      });
    }
    if (launchAssetValidation && !launchAssetValidation.valid) {
      setLaunchAssetError(launchAssetValidation);
    } else if (launchAssetValidation?.valid) {
      setLaunchAssetError(null);
    }
  }, [launchAssetValidation]);

  const assetsReadyForLaunch = launchAssetValidation?.valid === true;

  const { data: metaStatus } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{
        instagram: {
          ready: boolean;
          instagramUserId: string | null;
          instagramUsername?: string;
          message?: string;
        };
      }>('/meta/status', token),
    enabled: w.step >= 2 && !!token,
  });

  const syncCampaigns = useMutation({
    mutationFn: () =>
      api.post(`/meta/accounts/${w.metaAccountId}/sync-campaigns`, undefined, token),
    onSuccess: () => {
      setSyncError('');
      qc.invalidateQueries({ queryKey: ['campaigns', w.metaAccountId] });
    },
    onError: (e: Error) => setSyncError(e.message),
  });

  const {
    data: campaigns,
    isFetched: campaignsFetched,
    isLoading: campaignsLoading,
  } = useQuery({
    queryKey: ['campaigns', w.metaAccountId],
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
  }, [w.step, w.metaAccountId, campaignsFetched, campaigns?.length, syncCampaigns.isPending]);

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
    isLoading: adSetsLoading,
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
  }, [w.step, w.campaignId, adSetsFetched, adSets?.length, syncAdSets.isPending]);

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
      const fd = new FormData();
      Array.from(files).forEach((f) => {
        const relativePath =
          (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        fd.append('files', f);
        fd.append('relativePaths', relativePath);
      });
      return api.upload<{ jobId: string; report: ValidationReport; storagePath: string }>(
        `/upload/jobs/${w.jobId}/validate`,
        fd,
        token,
      );
    },
    onSuccess: (res) => {
      setFormError('');
      w.setField('validationReport', res.report);
      w.nextStep();
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const launch = useMutation({
    mutationFn: () =>
      api.post(`/upload/jobs/${w.jobId}/launch`, { publishStatus: w.publishStatus }, token),
    onSuccess: () => router.push(`/jobs/${w.jobId}`),
    onError: (e: Error) => {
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
                  Upload 1080X1080, 1080X1920, and 1200X628 folders per creative index.
                </p>
              </button>
              <button
                type="button"
                disabled
                className="rounded-lg border border-dashed p-4 text-left opacity-60 cursor-not-allowed"
              >
                <p className="font-medium">Video Ads</p>
                <p className="text-sm text-muted-foreground mt-1">Coming soon</p>
              </button>
            </div>
            <Button onClick={w.nextStep} disabled={w.mediaType !== 'IMAGE'}>
              Next
            </Button>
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
            {launchAssetValidation && !launchAssetValidation.requiresInstagram && (
              <p className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2">
                Instagram validation skipped because placement mode is Facebook Only.
              </p>
            )}
            {launchAssetValidation?.requiresInstagram &&
              metaStatus &&
              !metaStatus.instagram.ready &&
              !launchAssetValidationLoading &&
              !assetsReadyForLaunch && (
              <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
                <p className="font-medium text-amber-700">Instagram account required</p>
                <p className="text-muted-foreground mt-1">
                  {metaStatus.instagram.message ??
                    'Link an Instagram Business account to your Facebook Page, or set META_CREATIVE_PLACEMENT_MODE=facebook_only in apps/api/.env'}
                </p>
              </div>
            )}
            {launchAssetValidation && !launchAssetValidation.requiresInstagram && assetsReadyForLaunch && (
              <p className="text-sm text-green-600">
                Facebook-only mode — Page and ad account are ready. Instagram is not required.
              </p>
            )}
            <MetaLaunchAssetValidationCard
              validation={launchAssetError ?? launchAssetValidation ?? null}
              loading={launchAssetValidationLoading && !!w.metaAccountId}
            />
            {launchAssetValidation?.requiresInstagram &&
              metaStatus?.instagram.ready &&
              assetsReadyForLaunch && (
              <p className="text-sm text-green-600">
                Instagram ready
                {metaStatus.instagram.instagramUsername
                  ? `: @${metaStatus.instagram.instagramUsername}`
                  : metaStatus.instagram.instagramUserId
                    ? ` (ID: ${metaStatus.instagram.instagramUserId})`
                    : ''}
              </p>
            )}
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
              Select your <strong>main folder</strong> (e.g. Casuals). Inside it, include three subfolders that
              define placement type — any image size is accepted:
            </p>
            <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
              <li><code className="text-xs">1080X1080</code> — Square creative</li>
              <li><code className="text-xs">1080X1920</code> — Story / Reel creative</li>
              <li><code className="text-xs">1200X628</code> — Landscape creative</li>
            </ul>
            <p className="text-sm text-muted-foreground">
              Matching indexes across all three folders: <code className="text-xs">001.jpg</code>,{' '}
              <code className="text-xs">002.jpg</code>… (case-insensitive folder names like 1080x1080 work).
            </p>
            <input
              type="file"
              // @ts-expect-error webkitdirectory
              webkitdirectory=""
              multiple
              onChange={(e) => setFiles(e.target.files)}
            />
            {files && <p className="text-sm">{files.length} files selected</p>}
            {formError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button onClick={() => validate.mutate()} disabled={!files?.length || validate.isPending}>
                {validate.isPending ? 'Validating...' : 'Validate'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 7 && report && (
        <Card>
          <CardHeader>
            <CardTitle>Step 7: Validation Report</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 max-h-96 overflow-auto">
            <p className={report.valid ? 'text-green-600 font-medium' : 'text-destructive font-medium'}>
              {report.valid ? 'All creatives valid' : 'Validation failed — fix issues before launch'}
            </p>
            {report.objectiveMessage && (
              <p className="text-sm text-destructive font-medium">{report.objectiveMessage}</p>
            )}
            <p className="text-sm">Total: {report.totalCreatives} | Valid: {report.validCount} | Invalid: {report.invalidCount}</p>
            {report.issues.length > 0 && (
              <div className="text-sm space-y-1 border rounded-md p-3 bg-muted/30">
                {report.issues.slice(0, 20).map((issue, i) => (
                  <p key={`${issue.code}-${issue.creativeIndex}-${i}`} className="text-destructive">
                    {issue.message}
                  </p>
                ))}
                {report.issues.length > 20 && (
                  <p className="text-xs text-muted-foreground">...and {report.issues.length - 20} more issues</p>
                )}
              </div>
            )}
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

      {w.step === 8 && report && (
        <Card>
          <CardHeader>
            <CardTitle>Step 8: Review &amp; confirm</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-lg border p-4 space-y-2 bg-muted/20">
                <p className="font-semibold">Campaign</p>
                <p>{selectedCampaign?.name ?? '—'}</p>
                <p className="text-muted-foreground text-xs">Objective: {selectedCampaign?.objective ?? '—'}</p>
              </div>
              <div className="rounded-lg border p-4 space-y-2 bg-muted/20">
                <p className="font-semibold">Ad set</p>
                <p>{selectedAdSet?.name ?? adSets?.find((a) => a.id === w.adSetId)?.name ?? '—'}</p>
                {selectedAdSet?.optimizationGoal && (
                  <p className="text-muted-foreground text-xs">
                    Optimization: {selectedAdSet.optimizationGoal}
                    {selectedAdSet.destinationType ? ` · ${selectedAdSet.destinationType}` : ''}
                  </p>
                )}
              </div>
            </div>
            <div className="rounded-lg border p-4 space-y-2 text-sm bg-muted/20">
              <p className="font-semibold">Ads summary</p>
              <p>Creative count: <strong>{report.totalCreatives}</strong></p>
              <p>Estimated ads: <strong>{report.validCount}</strong></p>
              <p>Destination: <strong>{w.destinationUrl}</strong></p>
              <p>CTA: <strong>{w.cta}</strong></p>
              <p>Publish mode: <strong>{w.publishStatus === 'PUBLISH' ? 'Publish live' : 'Save as draft'}</strong></p>
            </div>
            <div className="rounded-lg border p-4 text-sm">
              <p className="font-semibold mb-2">Validation report</p>
              <p className={report.valid ? 'text-green-600' : 'text-destructive'}>
                {report.valid ? 'All checks passed' : 'Fix validation issues before launch'}
              </p>
              {report.objectiveMessage && (
                <p className="text-destructive mt-2">{report.objectiveMessage}</p>
              )}
            </div>
            <MetaLaunchAssetValidationCard
              validation={launchAssetError ?? launchAssetValidation ?? null}
              loading={launchAssetValidationLoading}
              className="mt-2"
            />
            <p className="text-xs text-muted-foreground">
              By launching, you confirm this bulk upload will create ads on Meta using the settings above.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                onClick={w.nextStep}
                disabled={!report.valid || launchAssetValidationLoading || !assetsReadyForLaunch}
              >
                Confirm &amp; continue
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {w.step === 9 && (
        <Card>
          <CardHeader><CardTitle>Step 9: Launch upload</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p>Ready to process {report?.totalCreatives ?? 0} creatives.</p>
            <MetaLaunchAssetValidationCard
              validation={launchAssetError ?? launchAssetValidation ?? null}
              loading={launchAssetValidationLoading}
            />
            {formError && !launchAssetError && <p className="text-sm text-destructive">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={w.prevStep}>Back</Button>
              <Button
                onClick={() => {
                  setFormError('');
                  void refetchLaunchAssetValidation().then(({ data }) => {
                    if (data && !data.valid) {
                      setLaunchAssetError(data);
                      setFormError(data.message);
                      return;
                    }
                    launch.mutate();
                  });
                }}
                disabled={
                  launch.isPending ||
                  !report?.valid ||
                  launchAssetValidationLoading ||
                  !assetsReadyForLaunch
                }
              >
                {launch.isPending ? 'Launching...' : 'Launch bulk upload'}
              </Button>
            </div>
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
