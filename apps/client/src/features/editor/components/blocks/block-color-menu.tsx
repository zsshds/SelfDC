import { ColorSwatch, Menu, Tooltip } from "@mantine/core";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  BLOCK_COLOR_PALETTE,
  colorRgb,
  resolveBlockColor,
} from "./colors";
import classes from "./block-color-menu.module.css";

/**
 * A swatch that opens the shared palette. Used by the blocks that let the
 * author tint a card, a row or an event.
 */
export function BlockColorMenu({
  color,
  onChange,
  disabled,
  label,
  size = 18,
}: {
  color: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  label?: string;
  size?: number;
}) {
  const { t } = useTranslation();
  const current = resolveBlockColor(color);

  if (disabled) {
    return <ColorSwatch color={colorRgb(current)} size={size} />;
  }

  return (
    <Menu position="bottom-start" offset={6} withArrow shadow="md" withinPortal>
      <Menu.Target>
        <Tooltip label={label ?? t("Color")} withArrow>
          <ColorSwatch
            color={colorRgb(current)}
            size={size}
            style={{ cursor: "pointer" }}
            aria-label={t("Change color")}
            data-block-color
          />
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <div className={classes.grid}>
          {BLOCK_COLOR_PALETTE.map((entry) => (
            <Tooltip key={entry.id} label={t(entry.id)} withArrow>
              <button
                type="button"
                className={clsx(classes.swatch, {
                  [classes.swatchActive]: entry.hex === current,
                })}
                aria-label={t(entry.id)}
                aria-pressed={entry.hex === current}
                onClick={() => onChange(entry.hex)}
              >
                <ColorSwatch color={entry.hex} size={18} />
              </button>
            </Tooltip>
          ))}
        </div>
      </Menu.Dropdown>
    </Menu>
  );
}
