"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { translateFaToEn } from "@/lib/translate/fa-to-en";

/**
 * An English text field filled from a Persian one as the admin types, until
 * they type in it themselves (then it is theirs). "Translate again" refills
 * it. Works offline: the glossary translator runs in the browser.
 */
export function AutoEnglishInput({
  sourceId,
  id,
  name,
  defaultValue,
  maxLength,
  placeholder,
  inputClassName,
}: {
  /** id of the Persian <input> (in the same form) to translate from. */
  sourceId: string;
  id: string;
  name: string;
  defaultValue?: string;
  maxLength: number;
  placeholder?: string;
  /** Extra classes for the text box (e.g. a shorter one in quick edit). */
  inputClassName?: string;
}) {
  const t = useTranslations("AdminCatalog");
  const [value, setValue] = useState(defaultValue ?? "");
  // A field that already has English text was written (or checked) by someone: don't overwrite it.
  const manual = useRef((defaultValue ?? "") !== "");
  const ref = useRef<HTMLInputElement>(null);
  // After a save the page re-renders with the stored value (state adjusted during render, not in an effect).
  const [shownDefault, setShownDefault] = useState(defaultValue);
  if (shownDefault !== defaultValue) {
    setShownDefault(defaultValue);
    setValue(defaultValue ?? "");
  }
  useEffect(() => {
    manual.current = (defaultValue ?? "") !== "";
  }, [defaultValue]);

  useEffect(() => {
    const form = ref.current?.form;
    const source = form?.querySelector<HTMLInputElement>(`#${CSS.escape(sourceId)}`) ?? document.getElementById(sourceId);
    if (!(source instanceof HTMLInputElement)) return;
    const onInput = () => {
      if (!manual.current) setValue(translateFaToEn(source.value).slice(0, maxLength));
    };
    source.addEventListener("input", onInput);
    // A form reset after saving puts the saved values back; follow them.
    const onReset = () => {
      manual.current = (defaultValue ?? "") !== "";
      setValue(defaultValue ?? "");
    };
    form?.addEventListener("reset", onReset);
    return () => {
      source.removeEventListener("input", onInput);
      form?.removeEventListener("reset", onReset);
    };
  }, [sourceId, maxLength, defaultValue]);

  return (
    <div className="flex gap-2">
      <Input
        ref={ref}
        id={id}
        name={name}
        value={value}
        maxLength={maxLength}
        dir="ltr"
        lang="en"
        placeholder={placeholder}
        className={inputClassName}
        onChange={(e) => {
          manual.current = true;
          setValue(e.target.value);
        }}
      />
      <button
        type="button"
        className="shrink-0 rounded-md border px-2 text-xs hover:bg-accent"
        title={t("translateAgain")}
        onClick={() => {
          const form = ref.current?.form;
          const source = form?.querySelector<HTMLInputElement>(`#${CSS.escape(sourceId)}`) ?? document.getElementById(sourceId);
          if (source instanceof HTMLInputElement) {
            manual.current = false;
            setValue(translateFaToEn(source.value).slice(0, maxLength));
          }
        }}
      >
        {t("translate")}
      </button>
    </div>
  );
}
