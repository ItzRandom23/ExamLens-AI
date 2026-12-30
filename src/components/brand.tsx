import { ScanLine } from "lucide-react";

export function Brand({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={`el-brand ${className}`}>
      <span className="el-brand-mark"><ScanLine size={22} strokeWidth={2.2} aria-hidden="true" /></span>
      {!compact && <span className="el-brand-word">ExamLens<span> AI</span></span>}
    </span>
  );
}
