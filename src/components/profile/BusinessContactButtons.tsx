import React from 'react';
import { Button } from '@/components/ui/button';
import { Mail, Phone, MapPin } from 'lucide-react';

interface BusinessContactButtonsProps {
  email?: string | null;
  phone?: string | null;
  address?: string | null;
}

export const BusinessContactButtons: React.FC<BusinessContactButtonsProps> = ({
  email,
  phone,
  address,
}) => {
  const hasAnyContact = email || phone || address;
  
  if (!hasAnyContact) return null;

  const handleEmail = () => {
    if (email) {
      window.location.href = `mailto:${email}`;
    }
  };

  const handlePhone = () => {
    if (phone) {
      window.location.href = `tel:${phone}`;
    }
  };

  const handleDirections = () => {
    if (address) {
      const encodedAddress = encodeURIComponent(address);
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodedAddress}`, '_blank');
    }
  };

  return (
    <div className="flex gap-2 mt-3">
      {email && (
        <Button
          variant="outline"
          size="sm"
          className="flex-1 gap-1.5"
          onClick={handleEmail}
        >
          <Mail className="w-4 h-4" />
          Email
        </Button>
      )}
      {phone && (
        <Button
          variant="outline"
          size="sm"
          className="flex-1 gap-1.5"
          onClick={handlePhone}
        >
          <Phone className="w-4 h-4" />
          Call
        </Button>
      )}
      {address && (
        <Button
          variant="outline"
          size="sm"
          className="flex-1 gap-1.5"
          onClick={handleDirections}
        >
          <MapPin className="w-4 h-4" />
          Directions
        </Button>
      )}
    </div>
  );
};
