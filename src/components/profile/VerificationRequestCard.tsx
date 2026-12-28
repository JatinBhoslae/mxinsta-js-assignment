import React, { useState } from 'react';
import { BadgeCheck, Clock, XCircle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMyVerificationRequest, useSubmitVerificationRequest } from '@/hooks/useVerificationRequest';

const CATEGORIES = ['Creator', 'Business', 'News/Media', 'Sports', 'Music', 'Government', 'Brand', 'Other'];

export const VerificationRequestCard: React.FC = () => {
  const { data: request, isLoading } = useMyVerificationRequest();
  const submit = useSubmitVerificationRequest();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ full_name: '', known_as: '', category: 'Creator', country: '', links: '', notes: '' });

  const status = request?.status;
  const canApply = !isLoading && (!request || status === 'rejected');

  const handleSubmit = () => {
    submit.mutate(
      {
        full_name: form.full_name.trim(),
        known_as: form.known_as.trim(),
        category: form.category,
        country: form.country.trim(),
        links: form.links.split('\n').map((l) => l.trim()).filter(Boolean),
        notes: form.notes.trim(),
      },
      { onSuccess: () => setOpen(false) }
    );
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <BadgeCheck className="w-5 h-5 text-primary" /> Verified badge
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Apply for a verified badge so people know your account is authentic. Our team reviews every request.
        </p>

        {status === 'pending' && (
          <div className="flex items-center gap-2 rounded-md bg-amber-500/10 text-amber-600 p-3 text-sm">
            <Clock className="w-4 h-4" /> Your request is under review.
          </div>
        )}
        {status === 'approved' && (
          <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 text-emerald-600 p-3 text-sm">
            <CheckCircle2 className="w-4 h-4" /> You're verified.
          </div>
        )}
        {status === 'rejected' && (
          <div className="rounded-md bg-destructive/10 text-destructive p-3 text-sm space-y-1">
            <div className="flex items-center gap-2"><XCircle className="w-4 h-4" /> Request not approved.</div>
            {request?.review_notes && <p className="text-xs opacity-90">{request.review_notes}</p>}
          </div>
        )}

        {request && (
          <div className="text-xs text-muted-foreground flex items-center gap-2">
            <Badge variant="outline" className="capitalize">{request.status}</Badge>
            submitted {new Date(request.created_at).toLocaleDateString()}
          </div>
        )}

        <Button className="w-full" disabled={!canApply} onClick={() => setOpen(true)}>
          {status === 'rejected' ? 'Apply again' : 'Request verification'}
        </Button>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Request a verified badge</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Full name (as on your ID)</Label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <Label>Also known as</Label>
              <Input value={form.known_as} onChange={(e) => setForm({ ...form, known_as: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Country</Label>
                <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Reference links (one per line)</Label>
              <Textarea rows={3} placeholder="https://news-article.com/you" value={form.links} onChange={(e) => setForm({ ...form, links: e.target.value })} />
            </div>
            <div>
              <Label>Anything else we should know?</Label>
              <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <Button
              className="w-full"
              disabled={submit.isPending || !form.full_name.trim()}
              onClick={handleSubmit}
            >
              Submit request
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
};
