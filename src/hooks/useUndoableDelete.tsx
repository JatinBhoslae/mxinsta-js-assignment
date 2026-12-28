import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { ToastAction } from '@/components/ui/toast';
import { useDemoMode, DEMO_DELETE_MESSAGE } from '@/hooks/useDemoMode';

type AllowedTable = 'posts' | 'reels' | 'comments';

interface UndoableDeleteOptions {
  table: AllowedTable;
  id: string;
  label: string;
  invalidateKeys?: readonly (readonly unknown[])[];
  delayMs?: number;
}

/**
 * Schedules a destructive delete after a short undo window.
 * Shows a toast with an "Undo" action; if not clicked within `delayMs`,
 * the row is deleted from the given table.
 */
export function useUndoableDelete() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const demoMode = useDemoMode();

  return React.useCallback(
    ({ table, id, label, invalidateKeys, delayMs = 5000 }: UndoableDeleteOptions) => {
      if (demoMode) {
        toast({ title: 'Demo mode', description: DEMO_DELETE_MESSAGE });
        return;
      }
      let cancelled = false;


      const timer = setTimeout(async () => {
        if (cancelled) return;
        const { error } = await api.from(table).delete().eq('id', id);
        if (error) {
          toast({
            title: 'Delete failed',
            description: error.message,
            variant: 'destructive',
          });
          return;
        }
        toast({ title: `${label} deleted` });
        invalidateKeys?.forEach((key) =>
          queryClient.invalidateQueries({ queryKey: key as unknown[] })
        );
      }, delayMs);

      toast({
        title: `Deleting ${label}…`,
        description: `Removing in ${Math.round(delayMs / 1000)}s. Tap Undo to cancel.`,
        action: (
          <ToastAction
            altText="Undo delete"
            onClick={() => {
              cancelled = true;
              clearTimeout(timer);
              toast({ title: 'Delete canceled' });
            }}
          >
            Undo
          </ToastAction>
        ),
      });
    },
    [queryClient, toast, demoMode]
  );
}

interface UndoableUpdateOptions {
  table: AllowedTable;
  id: string;
  patch: Record<string, unknown>;
  previous: Record<string, unknown>;
  successTitle: string;
  undoTitle?: string;
  invalidateKeys?: readonly (readonly unknown[])[];
  undoMs?: number;
}

/**
 * Applies a reversible update immediately and offers a brief "Undo" toast
 * that restores the previous values.
 */
export function useUndoableUpdate() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return React.useCallback(
    async ({
      table,
      id,
      patch,
      previous,
      successTitle,
      undoTitle = 'Change reverted',
      invalidateKeys,
    }: UndoableUpdateOptions) => {
      const { error } = await api.from(table).update(patch).eq('id', id);
      if (error) {
        toast({
          title: 'Update failed',
          description: error.message,
          variant: 'destructive',
        });
        return;
      }
      invalidateKeys?.forEach((key) =>
        queryClient.invalidateQueries({ queryKey: key as unknown[] })
      );
      toast({
        title: successTitle,
        action: (
          <ToastAction
            altText="Undo change"
            onClick={async () => {
              const { error: undoErr } = await api
                .from(table)
                .update(previous)
                .eq('id', id);
              if (undoErr) {
                toast({
                  title: 'Undo failed',
                  description: undoErr.message,
                  variant: 'destructive',
                });
                return;
              }
              invalidateKeys?.forEach((key) =>
                queryClient.invalidateQueries({ queryKey: key as unknown[] })
              );
              toast({ title: undoTitle });
            }}
          >
            Undo
          </ToastAction>
        ),
      });
    },
    [queryClient, toast]
  );
}
