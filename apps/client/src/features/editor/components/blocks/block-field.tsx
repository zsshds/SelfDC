import { useEffect, useRef, useState } from "react";
import { TextInput, Textarea } from "@mantine/core";

/**
 * Text edited inside a block's node view. It renders as bare text: no box, no
 * background, no border, so a title looks like a title rather than like a form
 * field. The value is committed to the node attributes as it is typed, while a
 * local draft keeps the caret stable when spacing is trimmed or when a
 * collaborator's change arrives mid-edit.
 */
export function BlockField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
  multiline,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  multiline?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const handleChange = (next: string) => {
    setDraft(next);
    onChange(next);
  };

  const shared = {
    value: draft,
    "aria-label": ariaLabel,
    placeholder,
    disabled,
    variant: "unstyled" as const,
    className,
    styles: {
      input: {
        background: "transparent",
        border: "none",
        padding: 0,
        margin: 0,
        height: "auto",
        minHeight: 0,
        font: "inherit",
        color: "inherit",
        lineHeight: "inherit",
        letterSpacing: "inherit",
        caretColor: "currentColor",
      },
    },
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => handleChange(event.currentTarget.value),
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
    },
  };

  if (multiline) {
    return <Textarea {...shared} autosize minRows={1} maxRows={12} />;
  }

  return <TextInput {...shared} />;
}
