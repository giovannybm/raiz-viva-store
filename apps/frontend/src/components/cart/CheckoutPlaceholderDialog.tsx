import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface CheckoutPlaceholderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CheckoutPlaceholderDialog({
  open,
  onOpenChange,
}: CheckoutPlaceholderDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Pago con tarjeta disponible en la siguiente fase
          </DialogTitle>
          <DialogDescription>
            El formulario de entrega y pago con tarjeta de crédito se conectará
            directamente a este botón en la Fase 4.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
