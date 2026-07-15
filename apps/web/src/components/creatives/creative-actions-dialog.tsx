'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Megaphone, Upload, ExternalLink } from 'lucide-react';

type CreativeActionsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creative: {
    id: string;
    index: string;
    uploadJob: { id: string; name: string; metaAccountId?: string };
  } | null;
};

export function CreativeActionsDialog({ open, onOpenChange, creative }: CreativeActionsDialogProps) {
  const router = useRouter();
  if (!creative) return null;

  const accountQuery = creative.uploadJob.metaAccountId
    ? `?metaAccountId=${creative.uploadJob.metaAccountId}`
    : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Creative #{creative.index}</DialogTitle>
          <DialogDescription>{creative.uploadJob.name}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 pt-2">
          <Button
            className="justify-start h-auto py-3"
            onClick={() => {
              onOpenChange(false);
              router.push(`/campaigns/new${accountQuery}`);
            }}
          >
            <Megaphone className="h-4 w-4 mr-2 shrink-0" />
            <span className="text-left">
              <span className="block font-medium">Create Campaign</span>
              <span className="text-xs text-muted-foreground font-normal">
                Start a new campaign with this account
              </span>
            </span>
          </Button>
          <Button
            variant="outline"
            className="justify-start h-auto py-3"
            onClick={() => {
              onOpenChange(false);
              router.push('/upload-job?fresh=1');
            }}
          >
            <Upload className="h-4 w-4 mr-2 shrink-0" />
            <span className="text-left">
              <span className="block font-medium">Upload Creatives</span>
              <span className="text-xs text-muted-foreground font-normal">
                Launch bulk upload wizard
              </span>
            </span>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/jobs/${creative.uploadJob.id}`}>
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
              View source job
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
