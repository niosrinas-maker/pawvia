import {
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

const BASE_FIELD_CLASS =
  "w-full rounded-[14px] border border-chocolate/15 bg-white px-4 py-3 text-sm text-chocolate placeholder:text-chocolate-soft/65 transition-colors focus:border-blush-deep focus:outline-none disabled:opacity-60 text-start";

interface FieldWrapperProps {
  label?: string;
  error?: string;
  hint?: string;
  id?: string;
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldWrapperProps {}

export function Input({ label, error, hint, id, className, ...props }: InputProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-sm font-semibold text-chocolate text-start">
          {label}
        </label>
      )}
      <input
        id={fieldId}
        aria-invalid={Boolean(error)}
        className={cn(BASE_FIELD_CLASS, error && "border-danger", className)}
        {...props}
      />
      {error ? (
        <p className="text-xs font-medium text-danger text-start">{error}</p>
      ) : hint ? (
        <p className="text-xs text-chocolate-soft text-start">{hint}</p>
      ) : null}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldWrapperProps {}

export function Select({ label, error, hint, id, className, children, ...props }: SelectProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-sm font-semibold text-chocolate text-start">
          {label}
        </label>
      )}
      <select
        id={fieldId}
        aria-invalid={Boolean(error)}
        className={cn(BASE_FIELD_CLASS, error && "border-danger", className)}
        {...props}
      >
        {children}
      </select>
      {error ? (
        <p className="text-xs font-medium text-danger text-start">{error}</p>
      ) : hint ? (
        <p className="text-xs text-chocolate-soft text-start">{hint}</p>
      ) : null}
    </div>
  );
}

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    FieldWrapperProps {}

export function Textarea({ label, error, hint, id, className, rows = 3, ...props }: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && (
        <label htmlFor={fieldId} className="text-sm font-semibold text-chocolate text-start">
          {label}
        </label>
      )}
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={Boolean(error)}
        className={cn(BASE_FIELD_CLASS, "resize-y", error && "border-danger", className)}
        {...props}
      />
      {error ? (
        <p className="text-xs font-medium text-danger text-start">{error}</p>
      ) : hint ? (
        <p className="text-xs text-chocolate-soft text-start">{hint}</p>
      ) : null}
    </div>
  );
}
