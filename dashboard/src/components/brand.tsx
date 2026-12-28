import { GraduationCap } from "lucide-react";

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <GraduationCap className="size-6" strokeWidth={1.7} />
      </div>
      <div>
        <span className="text-lg font-semibold tracking-tight">
          Preceptoria
        </span>
        <p className="text-xs text-muted-foreground">
          Acompanhamento escolar
        </p>
      </div>
    </div>
  );
}
