import { Camera, Check, ShieldAlert, Trash2 } from "lucide-react";
import type { ChangeEvent } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CameraSpec } from "@/lib/appcc-data";

interface IncidentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  outOfRange: Array<{ camera: CameraSpec; value: string }>;
  accion: string;
  fotoNombre: string;
  fotoDataUrl: string;
  onAccionChange: (value: string) => void;
  onFotoSelected: (fileName: string, dataUrl: string) => void;
  onClearFoto: () => void;
}

function compressImageFile(
  file: File,
  onReady: (dataUrl: string) => void,
  onError?: () => void,
) {
  const reader = new FileReader();
  reader.onerror = () => onError?.();
  reader.onload = () => {
    const rawUrl = typeof reader.result === "string" ? reader.result : "";
    if (!rawUrl) {
      onError?.();
      return;
    }
    const img = new Image();
    img.onload = () => {
      const maxSide = 720;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        onReady(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onReady(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => onReady(rawUrl);
    img.src = rawUrl;
  };
  reader.readAsDataURL(file);
}

export function IncidentModal({
  open,
  onOpenChange,
  outOfRange,
  accion,
  fotoNombre,
  fotoDataUrl,
  onAccionChange,
  onFotoSelected,
  onClearFoto,
}: IncidentModalProps) {
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    compressImageFile(
      file,
      (dataUrl) => onFotoSelected(file.name, dataUrl),
      () => toast.error("No se pudo leer la imagen seleccionada."),
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-5 sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-primary">
            <Camera className="size-5 shrink-0" />
            REGISTRAR INCIDENCIA APPCC
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            La foto y la acción correctiva quedan guardadas automáticamente en el parte del día.
          </DialogDescription>
        </DialogHeader>

        {outOfRange.length > 0 && (
          <div role="alert" className="appcc-alert space-y-1">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="size-4 shrink-0" />
              {outOfRange.length} temperatura(s) fuera de rango — foto y medida obligatorias
            </p>
            <p className="text-xs font-normal opacity-90">
              {outOfRange.map((item) => `${item.camera.name} (${item.value}°C)`).join(" · ")}
            </p>
          </div>
        )}

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-muted-foreground">
              Foto de evidencia (cámara o galería)
            </span>
            <input
              id="foto"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="appcc-input file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-secondary-foreground"
            />
          </label>

          {fotoDataUrl && (
            <div className="overflow-hidden rounded-xl border border-border bg-muted/40 p-2.5">
              <img
                src={fotoDataUrl}
                alt="Foto de incidencia APPCC"
                className="max-h-52 w-full rounded-lg object-cover"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="truncate text-xs text-muted-foreground">
                  Adjunta: {fotoNombre || "Foto capturada"}
                </p>
                <button
                  type="button"
                  onClick={onClearFoto}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-secondary px-2 py-1 text-xs font-bold text-secondary-foreground hover:bg-accent"
                >
                  <Trash2 className="size-3.5" />
                  Quitar foto
                </button>
              </div>
            </div>
          )}

          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-muted-foreground">
              Acción correctiva / nota de incidencia
            </span>
            <textarea
              id="accion"
              rows={3}
              value={accion}
              onChange={(e) => onAccionChange(e.target.value)}
              placeholder="¿Qué hiciste? Ej: Avisado a mantenimiento, producto movido a Cámara Carnicería"
              className="appcc-input resize-none"
            />
          </label>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="appcc-btn-primary flex items-center justify-center gap-2"
          >
            <Check className="size-4 shrink-0" />
            LISTO · GUARDAR INCIDENCIA
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
