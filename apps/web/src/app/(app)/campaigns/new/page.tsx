'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CAMPAIGN_OBJECTIVES,
  BUDGET_STRATEGIES,
  SPECIAL_AD_CATEGORIES,
  CAMPAIGN_STATUS_OPTIONS,
  BUDGET_TYPES,
  CONVERSION_LOCATIONS,
  CONVERSION_EVENTS,
  CTA_OPTIONS,
} from '@bulk-ads/shared';
import { ADSET_BUDGET_SHARING_OPTIONS } from '@/lib/campaign-ui';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { ArrowLeft } from 'lucide-react';

const schema = z.object({
  metaAccountId: z.string().uuid('Select a Meta ad account'),
  name: z.string().min(1, 'Campaign name is required').max(200),
  objective: z.enum(['AWARENESS', 'TRAFFIC', 'ENGAGEMENT', 'LEADS', 'SALES']),
  budgetStrategy: z.enum(['CBO', 'ABO']),
  isAdsetBudgetSharingEnabled: z.boolean().default(false),
  campaignDailyBudget: z.coerce.number().min(1).optional(),
  specialAdCategory: z.enum(['NONE', 'HOUSING', 'EMPLOYMENT', 'CREDIT']),
  status: z.enum(['PAUSED', 'ACTIVE']),
  createAdSet: z.boolean(),
  adSetName: z.string().optional(),
  budgetType: z.enum(['DAILY', 'LIFETIME']).optional(),
  budgetAmount: z.coerce.number().min(1).optional(),
  conversionLocation: z
    .enum(['WEBSITE', 'APP', 'MESSENGER', 'CALLS', 'WEBSITE_AND_CALLS'])
    .optional(),
  pixelId: z.string().optional(),
  conversionEvent: z.string().optional(),
  locations: z.string().optional(),
  ageMin: z.coerce.number().min(13).max(65).optional(),
  ageMax: z.coerce.number().min(13).max(65).optional(),
});

type FormValues = z.infer<typeof schema>;

export default function CampaignBuilderPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const qc = useQueryClient();
  const [error, setError] = useState('');

  const { data: accounts } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<{ id: string; accountName: string; metaAccountId: string; isSelected?: boolean }[]>(
        '/meta/accounts',
        token,
      ),
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      objective: 'TRAFFIC',
      budgetStrategy: 'ABO',
      isAdsetBudgetSharingEnabled: false,
      specialAdCategory: 'NONE',
      status: 'PAUSED',
      createAdSet: false,
      budgetType: 'DAILY',
      budgetAmount: 20,
      conversionLocation: 'WEBSITE',
      locations: 'PK',
      ageMin: 18,
      ageMax: 65,
    },
  });

  const metaAccountId = form.watch('metaAccountId');
  const createAdSet = form.watch('createAdSet');
  const budgetStrategy = form.watch('budgetStrategy');

  useEffect(() => {
    if (!accounts?.length || metaAccountId) return;
    const preferred =
      (filterAccountId && accounts.find((a) => a.id === filterAccountId)) ??
      accounts.find((a) => a.isSelected) ??
      accounts[0];
    if (preferred) form.setValue('metaAccountId', preferred.id);
  }, [accounts, filterAccountId, form, metaAccountId]);

  useEffect(() => {
    const requestedAccountId = searchParams.get('metaAccountId');
    const shouldCreateAdSet = searchParams.get('createAdSet');

    if (requestedAccountId) {
      form.setValue('metaAccountId', requestedAccountId);
    }
    if (shouldCreateAdSet === '1' || shouldCreateAdSet === 'true') {
      form.setValue('createAdSet', true);
    }
  }, [form, searchParams]);

  const { data: pixels } = useQuery({
    queryKey: ['pixels', metaAccountId],
    queryFn: () => api.get<{ id: string; name: string }[]>(`/campaigns/meta-accounts/${metaAccountId}/pixels`, token),
    enabled: !!metaAccountId && createAdSet,
  });

  const createCampaign = useMutation({
    mutationFn: async (values: FormValues) => {
      const campaign = await api.post<{ id: string }>(
        '/campaigns',
        {
          metaAccountId: values.metaAccountId,
          name: values.name,
          objective: values.objective,
          budgetStrategy: values.budgetStrategy,
          isAdsetBudgetSharingEnabled:
            values.budgetStrategy === 'ABO' ? values.isAdsetBudgetSharingEnabled : undefined,
          campaignDailyBudget:
            values.budgetStrategy === 'CBO' ? values.campaignDailyBudget : undefined,
          specialAdCategory: values.specialAdCategory,
          status: values.status,
        },
        token,
      );

      if (values.createAdSet && values.adSetName && values.budgetAmount) {
        try {
          await api.post(
            `/campaigns/${campaign.id}/ad-sets`,
            {
              campaignId: campaign.id,
              name: values.adSetName,
              budgetType: values.budgetType ?? 'DAILY',
              budgetAmount: values.budgetAmount,
              conversionLocation: values.conversionLocation ?? 'WEBSITE',
              pixelId: values.pixelId || undefined,
              conversionEvent: values.conversionEvent || undefined,
              builderConfig: {
                locations: (values.locations ?? 'US').split(',').map((s) => s.trim().toUpperCase()),
                ageMin: values.ageMin ?? 18,
                ageMax: values.ageMax ?? 65,
              },
            },
            token,
          );
        } catch (adSetErr) {
          const msg = adSetErr instanceof Error ? adSetErr.message : 'Ad set creation failed';
          throw new Error(
            `Campaign "${values.name}" was created on Meta, but the ad set failed: ${msg}. You can add an ad set in Ads Manager or retry with different settings.`,
          );
        }
      }

      return campaign;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['campaigns'] });
      router.push('/campaigns');
    },
    onError: (e: Error) => setError(e.message),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError('');
    if (values.budgetStrategy === 'CBO' && !values.campaignDailyBudget) {
      form.setError('campaignDailyBudget', { message: 'Campaign daily budget is required for CBO' });
      return;
    }
    if (values.createAdSet && !values.adSetName) {
      form.setError('adSetName', { message: 'Ad set name is required' });
      return;
    }
    createCampaign.mutate(values);
  });

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/campaigns">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Campaign Builder</h1>
          <p className="text-muted-foreground text-sm mt-1">Create campaigns on Meta — inspired by Ads Manager</p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-6">
        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-lg">Campaign</CardTitle>
            <CardDescription>Objective, budget strategy, and status</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Ad account</Label>
              <Select {...form.register('metaAccountId')}>
                <option value="">Select account</option>
                {accounts?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName} (act_{a.metaAccountId})
                  </option>
                ))}
              </Select>
              {form.formState.errors.metaAccountId && (
                <p className="text-sm text-destructive mt-1">{form.formState.errors.metaAccountId.message}</p>
              )}
            </div>
            <div>
              <Label>Campaign name</Label>
              <Input {...form.register('name')} placeholder="Spring Sale 2026" />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label>Objective</Label>
                <Select {...form.register('objective')}>
                  {Object.entries(CAMPAIGN_OBJECTIVES).map(([key, v]) => (
                    <option key={key} value={key}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Buying type</Label>
                <Input value="Auction" disabled className="bg-muted" />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label>Budget strategy</Label>
                <Select {...form.register('budgetStrategy')}>
                  {Object.entries(BUDGET_STRATEGIES).map(([key, v]) => (
                    <option key={key} value={key}>
                      {v.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Special ad category</Label>
                <Select {...form.register('specialAdCategory')}>
                  {SPECIAL_AD_CATEGORIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {budgetStrategy === 'ABO' && (
              <div className="rounded-lg border border-border/60 p-4 space-y-3 bg-muted/20">
                <div>
                  <Label className="text-base">Ad set budget sharing</Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Choose whether ad sets can share budget with each other when using ad set budgets (ABO).
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ADSET_BUDGET_SHARING_OPTIONS.map((opt) => {
                    const selected =
                      form.watch('isAdsetBudgetSharingEnabled') === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => form.setValue('isAdsetBudgetSharingEnabled', opt.value)}
                        className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                          selected
                            ? 'border-[#1877F2] bg-[#1877F2]/10 ring-1 ring-[#1877F2]/30'
                            : 'border-border hover:bg-muted/50'
                        }`}
                      >
                        <p className="font-medium">{opt.label}</p>
                        <p className="text-xs text-muted-foreground mt-1">{opt.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {budgetStrategy === 'CBO' && (
              <div>
                <Label>Campaign daily budget</Label>
                <Input
                  type="number"
                  min={1}
                  {...form.register('campaignDailyBudget')}
                  placeholder="e.g. 50"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Required for CBO — budget is set at campaign level (account currency).
                </p>
              </div>
            )}
            <div>
              <Label>Campaign status</Label>
              <Select {...form.register('status')}>
                {CAMPAIGN_STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-lg">Ad set (optional)</CardTitle>
            <CardDescription>Skip to use an existing ad set during bulk upload</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...form.register('createAdSet')} className="rounded" />
              Create new ad set with this campaign
            </label>

            {createAdSet && (
              <>
                <div>
                  <Label>Ad set name</Label>
                  <Input {...form.register('adSetName')} placeholder="Broad — Website" />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Budget type</Label>
                    <Select {...form.register('budgetType')}>
                      {BUDGET_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t === 'DAILY' ? 'Daily budget' : 'Lifetime budget'}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Budget amount</Label>
                    <Input type="number" {...form.register('budgetAmount')} />
                  </div>
                </div>
                <div>
                  <Label>Conversion location</Label>
                  <Select {...form.register('conversionLocation')}>
                    {CONVERSION_LOCATIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Meta Pixel</Label>
                    <Select {...form.register('pixelId')}>
                      <option value="">None</option>
                      {pixels?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Conversion event</Label>
                    <Select {...form.register('conversionEvent')}>
                      <option value="">None</option>
                      {CONVERSION_EVENTS.map((e) => (
                        <option key={e} value={e}>
                          {e.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Countries (comma-separated ISO codes)</Label>
                  <Input {...form.register('locations')} placeholder="PK, US" />
                  <p className="text-xs text-muted-foreground mt-1">
                    Examples: PK, US — city/radius targeting coming in a future release
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Age min</Label>
                    <Input type="number" {...form.register('ageMin')} />
                  </div>
                  <div>
                    <Label>Age max</Label>
                    <Input type="number" {...form.register('ageMax')} />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Supported CTAs for ads: {CTA_OPTIONS.slice(0, 5).join(', ')} — set during bulk upload.
                </p>
              </>
            )}
          </CardContent>
        </Card>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/campaigns">Cancel</Link>
          </Button>
          <Button type="submit" className="bg-[#1877F2] hover:bg-[#166fe0]" disabled={createCampaign.isPending}>
            {createCampaign.isPending ? 'Creating on Meta...' : 'Create campaign'}
          </Button>
        </div>
      </form>
    </div>
  );
}
