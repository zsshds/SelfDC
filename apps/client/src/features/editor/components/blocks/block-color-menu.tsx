import { ColorSwatch, Menu, Tooltip } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { StatusColor } from "@docmost/editor-ext";
import { BLOCK_COLORS, colorVar } from "./colors";

/**
 * A swatch that opens the shared colour palette. Used by the blocks that let
 * the author tint a card, a row or an event.
 */
export function BlockColorMenu({
  color,
  onChange,
  disabled,
  label,
  size = 18,
}: {
  color: StatusColor;
  onChange: (color: StatusColor) => void;
  disabled?: boolean;
  label?: string;
  size?: number;
}) {
  const { t } = useTranslation();

  if (disabled) {
    return <ColorSwatch color={colorVar(color)} size={size} />;
  }

  return (
    <Menu position="bottom-start" withArrow shadow="md" withinPortal>
      <Menu.Target>
        <Tooltip label={label ?? t("Color")} withArrow>
          <ColorSwatch
            color={colorVar(color)}
            size={size}
            style={{ cursor: "pointer" }}
            aria-label={t("Change color")}
          />
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        {BLOCK_COLORS.map((option) => (
          <Menu.Item
            key={option}
            leftSection={<ColorSwatch color={colorVar(option)} size={14} />}
            rightSection={
              option === color ? <IconCheck size={14} /> : undefined
            }
            onClick={() => onChange(option)}
          >
            {t(option)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
