'use client';

import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { formatCredits } from '@/hooks/use-credits';

export function ConfirmCreditDialog({
  open,
  onOpenChange,
  title,
  credits,
  description,
  onConfirm,
  confirming,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  credits: number;
  description?: string;
  onConfirm: () => void;
  confirming?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description ??
              `This action will consume ${formatCredits(credits)} credits. Continue?`}
          </DialogDescription>
        </DialogHeader>
        <p className="text-2xl font-semibold tabular-nums">{formatCredits(credits)} credits</p>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={confirming}>
            Cancel
          </Button>
          <Button
            className="bg-[#1877F2] hover:bg-[#166fe0]"
            onClick={onConfirm}
            disabled={confirming}
          >
            {confirming ? 'Working…' : 'Continue'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function InsufficientCreditsModal({
  open,
  onOpenChange,
  needed,
  available,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  needed: number;
  available: number;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Insufficient Credits</DialogTitle>
          <DialogDescription>
            You need {formatCredits(needed)} credits to continue.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border px-4 py-3 text-sm space-y-1">
          <p>
            Available:{' '}
            <strong className="tabular-nums">{formatCredits(available)}</strong>
          </p>
          <p className="text-muted-foreground">
            Upgrade your plan or purchase more credits when top-ups launch.
          </p>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button asChild className="bg-[#1877F2] hover:bg-[#166fe0]">
            <Link href="/settings?tab=billing" onClick={() => onOpenChange(false)}>
              Upgrade Plan
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
