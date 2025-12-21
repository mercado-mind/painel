import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AlertTriangle } from "lucide-react";

interface ErrorDetail {
  code: string;
  variation_index?: number;
  user_friendly_message: string;
  suggested_action: string;
}

interface ErrorDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  details: ErrorDetail[];
  canRetry: boolean;
  onRetry?: () => void;
}

export function ErrorDetailsDialog({
  open,
  onOpenChange,
  title,
  message,
  details,
  canRetry,
  onRetry,
}: ErrorDetailsDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <AlertDialogHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-destructive" />
            <AlertDialogTitle>{title}</AlertDialogTitle>
          </div>
          <AlertDialogDescription className="text-left">
            {message}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-3 my-4">
          <h4 className="font-semibold text-sm">Problemas encontrados:</h4>
          {details.map((detail, index) => (
            <div key={index} className="p-3 bg-muted rounded-lg space-y-2">
              <div className="flex items-start gap-2">
              {detail.variation_index !== undefined && (
                <span className="text-xs font-mono bg-primary/20 text-primary px-2 py-1 rounded mr-2">
                  Variação {detail.variation_index + 1}
                </span>
              )}
              <span className="text-xs font-mono bg-destructive/20 text-destructive px-2 py-1 rounded">
                {detail.code}
              </span>
              </div>
              <p className="text-sm font-medium">{detail.user_friendly_message}</p>
              {detail.suggested_action && (
                <div className="text-sm text-muted-foreground">
                  <span className="font-semibold">O que fazer:</span>{" "}
                  {detail.suggested_action}
                </div>
              )}
            </div>
          ))}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          {canRetry && onRetry && (
            <AlertDialogAction onClick={onRetry}>
              Tentar sem GTIN
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
