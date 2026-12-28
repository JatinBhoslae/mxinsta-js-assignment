import React from 'react';
import { usePendingFollowRequests, useRespondToFollowRequest } from '@/hooks/useFollowRequests';
import { Avatar } from '@/components/ui/UserAvatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UserPlus, Check, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export const FollowRequestsPanel: React.FC = () => {
  const { data: requests, isLoading } = usePendingFollowRequests();
  const respondToRequest = useRespondToFollowRequest();

  if (isLoading) {
    return null;
  }

  if (!requests || requests.length === 0) {
    return null;
  }

  const handleApprove = (requestId: string, requesterId: string) => {
    respondToRequest.mutate({ requestId, requesterId, action: 'approve' });
  };

  const handleReject = (requestId: string, requesterId: string) => {
    respondToRequest.mutate({ requestId, requesterId, action: 'reject' });
  };

  return (
    <Card className="mx-4 mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <UserPlus className="w-4 h-4" />
          Follow Requests ({requests.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {requests.map((request) => (
          <div 
            key={request.id} 
            className="flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <Avatar
                src={request.requester_profile?.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${request.requester_id}`}
                alt={request.requester_profile?.username || 'User'}
                size="sm"
              />
              <div>
                <p className="text-sm font-semibold">
                  {request.requester_profile?.username || 'Unknown user'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(request.created_at), { addSuffix: true })}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="default"
                className="h-8 px-3"
                onClick={() => handleApprove(request.id, request.requester_id)}
                disabled={respondToRequest.isPending}
              >
                <Check className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-3"
                onClick={() => handleReject(request.id, request.requester_id)}
                disabled={respondToRequest.isPending}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};
