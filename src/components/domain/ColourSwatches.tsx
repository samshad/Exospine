import { Button } from '@/components/ui/button';
import { ACCOUNT_SWATCHES, argbToCss, cssToArgb } from '@/domain';
import { COLOUR_TEXT } from '@/shared/lib/field-texts';
import { useRef } from 'react';

import { ColourDot } from './ColourDot';

const FALLBACK = '#808080';
const FALLBACK_ARGB = 0xff808080;

interface ColourSwatchesProps {
  value: number | null;
  onChange: (colour: number | null) => void;
  disabled: boolean;
}

/** "None", the 8 presets and "Custom" (the browser's colour picker). */
export function ColourSwatches({ value, onChange, disabled }: ColourSwatchesProps) {
  const picker = useRef<HTMLInputElement>(null);
  const isPreset = ACCOUNT_SWATCHES.some((swatch) => swatch.argb === value);
  const isCustom = value !== null && !isPreset;
  return (
    <div role="group" aria-label={COLOUR_TEXT} className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={value === null}
        disabled={disabled}
        onClick={() => {
          onChange(null);
        }}
      >
        None
      </Button>
      {ACCOUNT_SWATCHES.map((swatch) => (
        <Button
          key={swatch.name}
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={value === swatch.argb}
          disabled={disabled}
          onClick={() => {
            onChange(swatch.argb);
          }}
        >
          <ColourDot colour={argbToCss(swatch.argb)} />
          {swatch.name}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={isCustom}
        disabled={disabled}
        onClick={() => {
          // The picker opens on grey; picking that exact grey fires no change, so start there.
          if (value === null) onChange(FALLBACK_ARGB);
          picker.current?.click();
        }}
      >
        <ColourDot colour={isCustom ? argbToCss(value) : null} />
        Custom
      </Button>
      <input
        ref={picker}
        type="color"
        aria-label="Custom colour"
        className="sr-only"
        tabIndex={-1}
        disabled={disabled}
        value={value === null ? FALLBACK : argbToCss(value)}
        onChange={(event) => {
          const colour = cssToArgb(event.target.value);
          if (colour.ok) onChange(colour.value);
        }}
      />
    </div>
  );
}
