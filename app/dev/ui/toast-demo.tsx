'use client';

import { Button, ToastProvider, useToast } from '@/components/ui';

function Buttons() {
  const toast = useToast();
  return (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant="secondary"
        onClick={() => toast.show('Produsul a fost adăugat în coș.', 'success')}
      >
        Toast OK
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() =>
          toast.show('Plata nu a reușit. Încearcă din nou sau alege plata ramburs.', 'error')
        }
      >
        Toast eroare
      </Button>
    </div>
  );
}

export function ToastDemo() {
  return (
    <ToastProvider closeLabel="Închide">
      <Buttons />
    </ToastProvider>
  );
}
