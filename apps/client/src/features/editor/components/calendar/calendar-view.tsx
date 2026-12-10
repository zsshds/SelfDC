import { useMemo, useState, type CSSProperties } from "react";
import {
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import {
  ActionIcon,
  Button,
  ColorSwatch,
  Group,
  Menu,
  Popover,
  Tooltip,
} from "@mantine/core";
import {
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  generateNodeId,
  normalizeCalendarEvents,
  normalizeCalendarMonth,
  toDateString,
  toMonthString,
  type CalendarEvent,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import {
  BLOCK_COLOR_PALETTE,
  colorSoft,
  colorText,
  resolveBlockColor,
} from "../blocks/colors";
import i18n from "@/i18n.ts";
import classes from "./calendar.module.css";

const pad = (value: number) => String(value).padStart(2, "0");

function shiftMonth(month: string, offset: number): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 1 + offset, 1);
  return toMonthString(date);
}

export default function CalendarView(props: NodeViewProps) {
  const { node, editor, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const locale = i18n.resolvedLanguage || "en-US";

  const month = normalizeCalendarMonth(node.attrs.month);
  const events = normalizeCalendarEvents(node.attrs.events);
  const today = toDateString(new Date());
  const [openedEventId, setOpenedEventId] = useState<string | null>(null);

  const isEditable = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.isEditable ?? false,
  });

  const setEvents = (next: CalendarEvent[]) =>
    updateAttributes({ events: normalizeCalendarEvents(next) });

  const setMonth = (next: string) => {
    setOpenedEventId(null);
    updateAttributes({ month: normalizeCalendarMonth(next) });
  };

  const addEvent = (date: string) => {
    const event: CalendarEvent = {
      id: generateNodeId(),
      date,
      label: t("New event"),
      color: "#7e96b8",
    };
    setEvents([...events, event]);
    setOpenedEventId(event.id);
  };

  const updateEvent = (id: string, patch: Partial<CalendarEvent>) =>
    setEvents(
      events.map((event) => (event.id === id ? { ...event, ...patch } : event)),
    );

  const removeEvent = (id: string) => {
    setOpenedEventId(null);
    setEvents(events.filter((event) => event.id !== id));
  };

  const grid = useMemo(() => {
    const [year, monthIndex] = month.split("-").map(Number);
    const first = new Date(year, monthIndex - 1, 1);
    const daysInMonth = new Date(year, monthIndex, 0).getDate();
    // weeks start on Monday
    const offset = (first.getDay() + 6) % 7;
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;
    return Array.from({ length: total }, (_, index) => {
      const dayNumber = index - offset + 1;
      const inMonth = dayNumber >= 1 && dayNumber <= daysInMonth;
      const date = inMonth
        ? `${month}-${pad(dayNumber)}`
        : toDateString(new Date(year, monthIndex - 1, dayNumber));
      return { date, inMonth };
    });
  }, [month]);

  const weekdayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: "short" });
    // 2024-01-01 was a Monday
    return Array.from({ length: 7 }, (_, index) =>
      formatter.format(new Date(2024, 0, 1 + index)),
    );
  }, [locale]);

  const monthLabel = useMemo(() => {
    const [year, monthIndex] = month.split("-").map(Number);
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
    }).format(new Date(year, monthIndex - 1, 1));
  }, [locale, month]);

  return (
    <NodeViewWrapper className={classes.root} data-type="calendar">
      <div contentEditable={false}>
        <div className={classes.header}>
          <Group gap={4} wrap="nowrap">
            <Tooltip label={t("Previous month")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Previous month")}
                onClick={() => setMonth(shiftMonth(month, -1))}
              >
                <IconChevronLeft size={16} />
              </ActionIcon>
            </Tooltip>
            <span className={classes.monthLabel}>{monthLabel}</span>
            <Tooltip label={t("Next month")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Next month")}
                onClick={() => setMonth(shiftMonth(month, 1))}
              >
                <IconChevronRight size={16} />
              </ActionIcon>
            </Tooltip>
            <Button
              variant="subtle"
              color="gray"
              size="compact-xs"
              onClick={() => setMonth(toMonthString(new Date()))}
            >
              {t("Today")}
            </Button>
          </Group>

          {isEditable && (
            <Menu position="bottom-end" withArrow shadow="md" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={t("Block actions")}
                  size="sm"
                  className={classes.moreButton}
                >
                  <IconDots size={15} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => deleteNode()}
                >
                  {t("Delete block")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </div>

        <div className={classes.weekdays}>
          {weekdayLabels.map((label) => (
            <div key={label} className={classes.weekday}>
              {label}
            </div>
          ))}
        </div>

        <div className={classes.grid}>
          {grid.map(({ date, inMonth }) => {
            const dayEvents = events.filter((event) => event.date === date);
            return (
              <div
                key={date}
                className={[
                  classes.cell,
                  inMonth ? "" : classes.cellMuted,
                  date === today ? classes.cellToday : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className={classes.cellDay}>
                  <span>{Number(date.slice(8))}</span>
                  {isEditable && inMonth && (
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="xs"
                      className={classes.addEvent}
                      aria-label={t("Add event")}
                      onClick={() => addEvent(date)}
                    >
                      <IconPlus size={12} />
                    </ActionIcon>
                  )}
                </div>

                <div className={classes.events}>
                  {dayEvents.map((event) => (
                    <Popover
                      key={event.id}
                      position="bottom-start"
                      withArrow
                      shadow="md"
                      withinPortal
                      opened={openedEventId === event.id}
                      onChange={(open) =>
                        setOpenedEventId(open ? event.id : null)
                      }
                    >
                      <Popover.Target>
                        <button
                          type="button"
                          className={classes.event}
                          style={
                            {
                              "--event-color": colorSoft(event.color),
                              "--event-text-color": colorText(event.color),
                            } as CSSProperties
                          }
                          onClick={() =>
                            setOpenedEventId(
                              openedEventId === event.id ? null : event.id,
                            )
                          }
                          disabled={!isEditable}
                        >
                          {event.label || t("Untitled")}
                        </button>
                      </Popover.Target>
                      <Popover.Dropdown>
                        <Group gap={6} wrap="nowrap" mb="xs">
                          <BlockField
                            value={event.label}
                            ariaLabel={t("Event name")}
                            placeholder={t("Event name")}
                            className={classes.eventInput}
                            onChange={(label) =>
                              updateEvent(event.id, { label })
                            }
                          />
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            aria-label={t("Delete event")}
                            onClick={() => removeEvent(event.id)}
                          >
                            <IconTrash size={14} />
                          </ActionIcon>
                        </Group>
                        <Group gap={6} justify="center">
                          {BLOCK_COLOR_PALETTE.map((entry) => (
                            <ColorSwatch
                              key={entry.id}
                              color={resolveBlockColor(entry.hex)}
                              size={18}
                              style={{ cursor: "pointer" }}
                              aria-label={t(entry.id)}
                              onClick={() =>
                                updateEvent(event.id, { color: entry.hex })
                              }
                            />
                          ))}
                        </Group>
                      </Popover.Dropdown>
                    </Popover>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </NodeViewWrapper>
  );
}
