/**
 * The Settings switch: a 48 x 28 track with a 20px knob that stays inside it. The
 * `data-[size=default]:` prefix is needed, or the component's own size wins.
 */
export const SETTINGS_SWITCH_CLASS =
  'data-[size=default]:h-7 data-[size=default]:w-12 p-[3px] [&_[data-slot=switch-thumb]]:size-5 data-[state=checked]:[&_[data-slot=switch-thumb]]:translate-x-5';
