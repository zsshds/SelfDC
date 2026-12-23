import { ColorSwatch } from "@mantine/core";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { BLOCK_COLOR_PALETTE, resolveBlockColor } from "./colors";
import classes from "./block-color-menu.module.css";

/**
 * The palette laid out inline. Used where a floating menu cannot be anchored:
 * inside a popover, whose own transform breaks the coordinates of a nested
 * portal.
 */
export function InlineColorPalette({
  color,
  onChange,
}: {
  color: string;
  onChange: (color: string) => void;
}) {
  const { t } = useTranslation();
  const current = resolveBlockColor(color);

  return (
    <div className={classes.grid} role="group" aria-label={t("Color")}>
      {BLOCK_COLOR_PALETTE.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={clsx(classes.swatch, {
            [classes.swatchActive]: entry.hex === current,
          })}
          aria-label={t(entry.id)}
          aria-pressed={entry.hex === current}
          data-block-color
          onClick={() => onChange(entry.hex)}
        >
          <ColorSwatch color={entry.hex} size={18} />
        </button>
      ))}
    </div>
  );
}
