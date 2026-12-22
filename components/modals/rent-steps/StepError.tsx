import { FiAlertCircle } from "react-icons/fi";

const StepError = ({ message }: { message?: string }) => {
  if (!message) return null;

  return (
    <div role="alert" className="flex items-center gap-1.5 text-xs font-medium text-danger-text animate-in fade-in-50 slide-in-from-top-0.5">
      <FiAlertCircle className="size-3.5 shrink-0 stroke-[2.25]" />
      <span>{message}</span>
    </div>
  );
};

export default StepError;
