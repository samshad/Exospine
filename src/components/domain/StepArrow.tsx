import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { SteadyButton } from './SteadyButton';

/** An icon button that steps a period; its label is also its tooltip. At its end it is off but keeps the focus. */
export function StepArrow({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <SteadyButton
          variant="outline"
          size="icon-sm"
          aria-label={label}
          off={disabled === true}
          onClick={onClick}
        >
          {children}
        </SteadyButton>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
