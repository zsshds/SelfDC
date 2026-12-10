import { useEffect, useRef, useState } from "react";
import { TextInput, Textarea } from "@mantine/core";

/**
 * Text edited inside a block's node view. The value is committed to the node
 * attributes as it is typed, while a local draft keeps the caret stable when
 * spacing is trimmed or when a collaborator's change arrives mid-edit.
 */
export function BlockField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
  multiline,
  className,
  size = "xs",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  multiline?: boolean;
  className?: string;
  size?: "xs" | "sm";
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
    size,
    variant: "unstyled" as const,
    className,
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
    return <Textarea {...shared} autosize minRows={1} maxRows={10} />;
  }

  return <TextInput {...shared} />;
}
